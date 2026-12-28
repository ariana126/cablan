// A feature's figures from Claude Code's transcripts (design: docs/superpowers/specs/2026-12-27-run-records-design.md).
// Only timestamps, models, agent types, branch names and token counts leave this module: no conversation text.
// The maintenance report's sessions.mjs reuses the parts that read the files.
// The transcript format is internal to Claude Code, so whatever can't be read becomes 'unknown'.
import { open, readdir, readFile } from 'node:fs/promises';
import { join, sep } from 'node:path';

export const LONGEST_WAIT = 10 * 60_000;

/** Token field of a record → the field of `message.usage` it comes from. */
export const TOKENS = {
  input_tokens: 'input_tokens',
  output_tokens: 'output_tokens',
  cache_read_tokens: 'cache_read_input_tokens',
  cache_write_tokens: 'cache_creation_input_tokens',
};

/** The project's own folder and its worktrees', never a sibling project's whose name begins the same. */
export async function projectFolders(transcriptsDir, projectPrefix) {
  const entries = await readdir(transcriptsDir, { withFileTypes: true });
  return entries
    .filter((e) => e.isDirectory())
    .filter((e) => e.name === projectPrefix || e.name.startsWith(`${projectPrefix}--claude-worktrees-`))
    .map((e) => join(transcriptsDir, e.name));
}

/** A folder's transcripts: `<session>.jsonl` is a main session, those under `<session>/subagents/` sub-agents. */
export async function transcriptFiles(folder) {
  const files = [];
  for (const entry of await readdir(folder, { recursive: true, withFileTypes: true })) {
    if (!entry.isFile() || !entry.name.endsWith('.jsonl')) continue;
    const path = join(entry.parentPath, entry.name);
    const parts = path.slice(folder.length + 1).split(sep);
    const session = parts[0].replace(/\.jsonl$/, '');
    if (parts.length === 1) files.push({ path, session, main: true });
    else if (parts[1] === 'subagents') files.push({ path, session, main: false });
  }
  return files;
}

/** The file's rows, one line at a time; a line that isn't JSON (the last one of a file in use) is skipped. */
export async function* rows(path) {
  const file = await open(path);
  try {
    for await (const line of file.readLines()) {
      let row;
      try {
        row = JSON.parse(line);
      } catch {
        continue;
      }
      if (row) yield row;
    }
  } finally {
    await file.close();
  }
}

async function metaType(path) {
  try {
    return JSON.parse(await readFile(path.replace(/\.jsonl$/, '.meta.json'), 'utf8')).agentType;
  } catch {
    return undefined;
  }
}

export const readableUsage = (usage) => Object.values(TOKENS).every((field) => Number.isFinite(usage?.[field]));

/** Of two usages of one message, either of which may be missing, the one with the most output tokens. */
export const mostOutput = (a, b) => (b && !(a?.output_tokens >= b.output_tokens) ? b : a);

/**
 * One transcript's rows on `branches`: its agent type, their times in order and their models.
 * Their messages go into `messages`, which is shared by all files so that each is counted once.
 * `elsewhere` holds the API messages on other branches, as message id → branch.
 */
async function readTranscript({ path, main }, branches, messages) {
  const times = [];
  const models = new Set();
  // Message id → its usage, or undefined while no row of it has a readable one.
  const used = new Map();
  const elsewhere = new Map();
  let attribution;
  for await (const row of rows(path)) {
    attribution ??= row.attributionAgent;
    const time = Date.parse(row.timestamp);
    // A <synthetic> message is Claude Code's own, not the API's: it is activity, but has no tokens to read.
    const fromApi = row.type === 'assistant' && row.message?.model !== '<synthetic>';
    if (!branches.has(row.gitBranch)) {
      if (fromApi && row.gitBranch && row.message?.id) elsewhere.set(row.message.id, row.gitBranch);
      continue;
    }
    if (Number.isNaN(time)) continue;
    times.push(time);
    if (!fromApi) continue;
    const { id, model, usage } = row.message ?? {};
    if (model) models.add(model);
    // Without an id a row can't be matched to its message: it counts as an unreadable one of its own.
    const key = id || Symbol();
    used.set(key, mostOutput(used.get(key), id && readableUsage(usage) ? usage : undefined));
  }
  if (times.length === 0) return { times, elsewhere };
  const type = main ? 'main' : ((await metaType(path)) ?? attribution ?? 'unknown');
  for (const [id, usage] of used) {
    const known = messages.get(id);
    if (!known) messages.set(id, { type, usage });
    else known.usage = mostOutput(known.usage, usage);
  }
  return { type, times: times.sort((a, b) => a - b), models, elsewhere };
}

/**
 * Agents often work on a session's first branch, which is easy to leave out of BRANCH: says how many
 * messages each other branch has in the sessions that are counted. `counted` are the ids counted.
 */
function branchesLeftOut(sessions, counted) {
  const left = new Map();
  for (const { used, elsewhere } of sessions.values()) {
    if (!used) continue;
    for (const [id, branch] of elsewhere) {
      if (!counted.has(id)) left.set(branch, (left.get(branch) ?? new Set()).add(id));
    }
  }
  return [...left]
    .sort(([a], [b]) => a.localeCompare(b, 'en'))
    .map(
      ([branch, ids]) =>
        `not counted: ${ids.size} message${ids.size === 1 ? '' : 's'} on ${branch}, in the same sessions; ` +
        'add it to BRANCH if this feature was built there',
    );
}

function activeTime(times) {
  let total = 0;
  for (let i = 1; i < times.length; i++) {
    const gap = times[i] - times[i - 1];
    if (gap <= LONGEST_WAIT) total += gap;
  }
  return total;
}

function byType(transcripts, messages, warnings) {
  const types = [...new Set(transcripts.map((t) => t.type))].sort(
    (a, b) => (b === 'main') - (a === 'main') || a.localeCompare(b, 'en'),
  );
  return Object.fromEntries(
    types.map((type) => {
      const own = transcripts.filter((t) => t.type === type);
      const all = [...messages.values()].filter((m) => m.type === type);
      const usages = all.flatMap((m) => m.usage ?? []);
      const skipped = all.length - usages.length;
      const unreadable = skipped > 0 && usages.length === 0;
      if (unreadable) warnings.push(`no token counts of ${type} in a known shape in the transcripts`);
      else if (skipped > 0) warnings.push(`left out of the tokens: ${skipped} messages of ${type} with counts in an unknown shape`);
      const tokens = Object.entries(TOKENS).map(([name, field]) => [
        name,
        unreadable ? 'unknown' : usages.reduce((sum, usage) => sum + usage[field], 0),
      ]);
      return [
        type,
        {
          dispatches: own.length,
          models: [...new Set(own.flatMap((t) => [...t.models]))].sort(),
          active_minutes: Math.round(own.reduce((sum, t) => sum + activeTime(t.times), 0) / 60_000),
          ...Object.fromEntries(tokens),
        },
      ];
    }),
  );
}

/**
 * The figures of the work written on `branches`, from the transcripts of the project whose folder
 * under `transcriptsDir` is `projectPrefix`. Never throws for what it can't read: that is 'unknown'
 * or left out, and said in `warnings`.
 */
export async function readFigures({ transcriptsDir, projectPrefix, branches }) {
  const wanted = new Set(branches);
  const warnings = [];
  const transcripts = [];
  const messages = new Map();
  // Session id → whether it has rows on `branches`, and its messages on other branches.
  const sessions = new Map();
  const attempt = async (read) => {
    try {
      return await read();
    } catch (error) {
      warnings.push(`couldn't read transcripts: ${error.message}`);
      return null;
    }
  };

  for (const folder of (await attempt(() => projectFolders(transcriptsDir, projectPrefix))) ?? []) {
    for (const file of (await attempt(() => transcriptFiles(folder))) ?? []) {
      const transcript = await attempt(() => readTranscript(file, wanted, messages));
      if (!transcript) continue;
      const session = sessions.get(file.session) ?? { used: false, elsewhere: [] };
      sessions.set(file.session, session);
      session.elsewhere.push(...transcript.elsewhere);
      if (transcript.times.length === 0) continue;
      session.used = true;
      transcripts.push(transcript);
    }
  }

  if (transcripts.length === 0) {
    if (warnings.length === 0) {
      warnings.push(`no transcript rows of ${projectPrefix} on ${branches.join(', ')} in ${transcriptsDir}`);
    }
    return { started: 'unknown', ended: 'unknown', agents: 'unknown', warnings };
  }

  // Not Math.min(...times): a long run has more rows than a call takes arguments.
  const started = transcripts.reduce((min, t) => Math.min(min, t.times[0]), Infinity);
  const ended = transcripts.reduce((max, t) => Math.max(max, t.times.at(-1)), -Infinity);
  return {
    started: new Date(started).toISOString(),
    ended: new Date(ended).toISOString(),
    agents: byType(transcripts, messages, warnings),
    warnings: [...warnings, ...branchesLeftOut(sessions, messages)],
  };
}
