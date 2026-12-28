// How the sessions of a period went, from Claude Code's transcripts, whatever branch they were on.
// The result is committed to a public repository. Only figures, times, session IDs and the first word of a
// failed command leave this module: no conversation text, argument or path.
import { stat } from 'node:fs/promises';
import {
  LONGEST_WAIT,
  mostOutput,
  projectFolders,
  readableUsage,
  rows,
  TOKENS,
  transcriptFiles,
} from '../run-records/transcripts.mjs';
import { notChecked, Unusable } from './check-result.mjs';

const WAITS_SHOWN = 3;

/** The names of the token figures here → the fields of `message.usage`. */
const TOKEN_FIGURES = {
  inputTokens: TOKENS.input_tokens,
  outputTokens: TOKENS.output_tokens,
  cacheReadTokens: TOKENS.cache_read_tokens,
  cacheWriteTokens: TOKENS.cache_write_tokens,
};

const minutes = (milliseconds) => Math.round(milliseconds / 60_000);

/** The refusals of a hook, the permission system or the user: the command never ran. */
const REFUSED = /^(<tool_use_error>)?(PreToolUse:|Permission to use|The user doesn't want)/;

// A word of a command may be part of a value, so only these are ever published.
const KNOWN_COMMANDS = new Set(
  `awk basename bash bfs cat cd chmod cmp cp curl cut date df diff dirname docker du echo env export file find for gh git
  grep head id if ip jq kill ln ls make mkdir mktemp mv node npm npx openssl pgrep pkill printf prisma ps psql pwd python
  python3 readlink realpath rg rm rmdir rsync sed seq set sh shellcheck sleep sort source sqlite3 ss ssh stat tail tar tee
  test time timeout touch tr tsc ugrep uniq unzip until wc wget which while xargs yq`.split(/\s+/),
);

/**
 * The first word of a command, past comments, `cd <folder>` and assignments, or 'other' when that
 * isn't a known program.
 */
export function commandName(command) {
  let rest = String(command ?? '').trimStart();
  const passedOver =
    /^(#[^\n]*(\n|$)|cd\s+("[^"\\]*"|'[^']*'|[^\s;&|"'\\]+)\s*(&&|;|\n)|\w+=("[^"$`\\]*"|'[^']*'|[^\s"'$`\\;&|()]*)\s+)\s*/;
  for (let match = passedOver.exec(rest); match; match = passedOver.exec(rest)) rest = rest.slice(match[0].length);
  const [word] = rest.split(/[\s;&|]/, 1);
  return KNOWN_COMMANDS.has(word) ? word : 'other';
}

/** Adds the rows of one transcript to its `session`. `messages` and `results` are shared by all files. */
async function readTranscript({ path, main }, session, { since, messages, results }) {
  // Tool use ID → command.
  const commands = new Map();
  let used = false;
  for await (const row of rows(path)) {
    const content = Array.isArray(row.message?.content) ? row.message.content : [];
    if (row.type === 'assistant') {
      for (const part of content) if (part?.name === 'Bash') commands.set(part.id, commandName(part.input?.command));
    }
    const time = Date.parse(row.timestamp);
    if (!(time >= since)) continue;
    used = true;
    session.times.push(time);
    if (row.type === 'assistant' && row.message?.model !== '<synthetic>') {
      const { id, usage } = row.message ?? {};
      const key = id || Symbol();
      const known = messages.get(key) ?? { session };
      known.usage = mostOutput(known.usage, id && readableUsage(usage) ? usage : undefined);
      messages.set(key, known);
    }
    if (row.type !== 'user') continue;
    for (const part of content) {
      const command = commands.get(part?.tool_use_id);
      if (!part?.is_error || !command || results.has(part.tool_use_id)) continue;
      results.add(part.tool_use_id);
      const text = Array.isArray(part.content) ? part.content[0]?.text : part.content;
      if (REFUSED.test(text)) session.refused++;
      else session.failed.set(command, (session.failed.get(command) ?? 0) + 1);
    }
  }
  if (used && !main) session.subagents++;
}

/** The time that anything in the session was happening, and the longest gaps between. */
function timeline(times) {
  times.sort((a, b) => a - b);
  let active = 0;
  const waits = [];
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    if (gap <= LONGEST_WAIT) active += gap;
    else waits.push(gap);
  }
  return { active, waits: waits.sort((a, b) => b - a).slice(0, WAITS_SHOWN) };
}

/** Commands by how often they failed, the most first. */
const byCount = (counts) => Object.fromEntries([...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])));

const sum = (values) => values.reduce((total, value) => total + value, 0);

/** The four token figures; 'unknown' when there are messages and none has readable counts. */
function tokenFigures(messages) {
  const usages = messages.flatMap((message) => message.usage ?? []);
  const unknown = messages.length > 0 && usages.length === 0;
  return Object.fromEntries(
    Object.entries(TOKEN_FIGURES).map(([name, field]) => [
      name,
      unknown ? 'unknown' : sum(usages.map((usage) => usage[field])),
    ]),
  );
}

function sessionFigures([id, { times, subagents, failed, refused }], messages) {
  const { active, waits } = timeline(times);
  return {
    id,
    started: new Date(times[0]).toISOString(),
    activeMinutes: minutes(active),
    longestWaits: waits.map(minutes),
    subagents,
    ...tokenFigures(messages),
    failedCommands: byCount(failed),
    refusedCommands: refused,
  };
}

/**
 * Every session with activity since `since` (an ISO date) in the project's transcript folders: the one named
 * `projectPrefix` under `transcriptsDir`, and those of its worktrees. Times are in minutes; a wait is a gap
 * of over ten minutes in which neither the session nor a sub-agent of it did anything.
 */
export async function readSessions({ transcriptsDir, projectPrefix, since }) {
  try {
    const shared = { since: Date.parse(since), messages: new Map(), results: new Set() };
    if (Number.isNaN(shared.since)) throw new Unusable("the period's start is not a date");
    const folders = await projectFolders(transcriptsDir, projectPrefix).catch(() => {
      throw new Unusable("Claude's transcripts can't be read");
    });
    if (folders.length === 0) throw new Unusable('there are no transcripts of this project');

    const sessions = new Map();
    let filesRead = 0;
    let filesUnreadable = 0;
    for (const folder of folders) {
      for (const file of await transcriptFiles(folder)) {
        try {
          // A file last written before the period has nothing of it.
          if ((await stat(file.path)).mtimeMs < shared.since) continue;
          const session = sessions.get(file.session) ?? { times: [], subagents: 0, failed: new Map(), refused: 0 };
          sessions.set(file.session, session);
          await readTranscript(file, session, shared);
          filesRead++;
        } catch {
          filesUnreadable++;
        }
      }
    }
    const inPeriod = [...sessions].filter(([, session]) => session.times.length > 0);
    if (inPeriod.length === 0 && filesRead + filesUnreadable > 0) {
      throw new Unusable('the transcripts have nothing in a known shape in the period');
    }

    const messages = [...shared.messages.values()];
    const bySession = Map.groupBy(messages, (message) => message.session);
    const figures = inPeriod
      .map((entry) => sessionFigures(entry, bySession.get(entry[1]) ?? []))
      .sort((a, b) => b.activeMinutes - a.activeMinutes || a.id.localeCompare(b.id));
    const failed = new Map();
    for (const [, session] of inPeriod) {
      for (const [command, count] of session.failed) failed.set(command, (failed.get(command) ?? 0) + count);
    }
    const totals = {
      sessions: figures.length,
      activeMinutes: sum(figures.map((session) => session.activeMinutes)),
      ...tokenFigures(messages),
      failedCommands: byCount(failed),
      refusedCommands: sum(figures.map((session) => session.refusedCommands)),
      unreadableMessages: messages.filter((message) => !message.usage).length,
      filesUnreadable,
    };
    return { status: 'ok', items: [], figures: { totals, sessions: figures } };
  } catch (error) {
    return notChecked(error, "the transcripts couldn't be read");
  }
}
