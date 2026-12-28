// What must hold before a maintenance round lands (design:
// docs/superpowers/specs/2026-12-28-maintenance-report-design.md). Pure; run-check.mjs reads the files.
import { basename } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { parseFindings } from './findings.mjs';
import { parseFacts } from './round.mjs';
import { FACTS, FINDINGS, FOLDER, REPORTS } from './round-files.mjs';

const PARTS = ['Needs you', 'Since last', 'Sessions', 'Explored', 'Suggested', 'Details'].map((part) => `## ${part}`);
const DETAILS = PARTS.at(-1);
const FIRST_PAGE_LINES = 60;
const NEEDS_YOU_ITEMS = 5;

// These patterns refuse what they can't tell from a secret: rewording a line is cheap, a published password isn't.
// The quotes may be escaped, as in JSON, or be backticks.
const QUOTE = '\\\\?["\'`]';
const PUNCTUATION = '[.,:;)|}\\]]';
// Only these whole shapes stand for a value, and only when nothing of it can follow them.
const PLACEHOLDER = '(?:\\[removed\\]|<[^<>]*>|\\$[A-Z_][A-Z0-9_]*|\\$\\{[A-Z_][A-Z0-9_]*\\}|\\*{3,}|…)';
const AFTER = `(?:${QUOTE}|${PUNCTUATION})*(?=\\s|$)`;
const PLAIN = `(?!${QUOTE}|${PLACEHOLDER}${AFTER})\\S{3,}`;
// In quotes it may have spaces, and a placeholder has to fill them.
const QUOTED = `${QUOTE}(?!${PLACEHOLDER}${QUOTE}${AFTER}|${QUOTE})(?:\\S{3,}|(?![\\s.,:;)])[^"'\`]{3,}${QUOTE})`;
const VALUE = `(?:${PLAIN}|${QUOTED})`;
// A plain value that is no word of a sentence: it has a digit, a symbol, or punctuation in the middle.
const NO_WORD = `(?=\\S*(?:\\d|[^\\w\\s.,:;!?()"'\`]|[^A-Za-z\\s]\\S*[A-Za-z0-9]))${PLAIN}`;

const NAMES = 'password|passwd|pwd|secret|token|api[_-]?key|private[_-]?key|access[_-]?key';
// Only the name ignores case: `$ecret` is no variable. Quotes or Markdown's bold may close it, before or after the sign.
const NAME = `(?i:${NAMES})(?:${QUOTE}|\\*\\*|__|\\])*`;
const COLON = '\\s*:(?:\\*\\*|__)?\\s*';
const EQUALS = '(?:\\s+=\\s*|=)';
const SECRETS = {
  'private key': [/-----BEGIN [A-Z0-9 ]*PRIVATE KEY/],
  'GitHub token': [/gh[pousr]_[A-Za-z0-9_]{20,}/, /github_pat_[A-Za-z0-9_]{20,}/],
  'Anthropic key': [/sk-ant-[A-Za-z0-9_-]{10,}/],
  'AWS key ID': [/(?<![A-Za-z0-9])A(KI|SI)A[A-Z0-9]{16}(?![A-Za-z0-9])/],
  'npm token': [/npm_[A-Za-z0-9]{30,}/],
  'URL with a password': [
    // Digits before a / are a port on the web. Elsewhere they are only taken for one when no @ follows.
    new RegExp(`(?<!(?i:https?))://[^\\s/:@]*:(?!${PLACEHOLDER}@(?![^\\s/]*@))\\S+@`),
    new RegExp(`://[^\\s/:@]*:(?!\\d{1,5}/)(?!${PLACEHOLDER}@(?![^\\s/]*@))\\S+@`),
  ],
  'password or secret with its value': [
    // An environment variable. A name in capitals is no prose, so any value counts.
    new RegExp(`(?:${NAMES.toUpperCase()})[A-Z0-9_]*(?:${QUOTE}|\\*\\*)*(?:${EQUALS}|${COLON})${VALUE}`),
    // Any other spelling. Without quotes "a token: it expires" is prose, but no sentence has " = ".
    new RegExp(`${NAME}(?:${EQUALS}${VALUE}|=\\s+${NO_WORD}|${COLON}(?:${QUOTED}|${NO_WORD}))`),
    // Nor is a compound name prose, or a pair on its own.
    new RegExp(`[A-Za-z0-9][_.-]${NAME}${COLON}${VALUE}`),
    new RegExp(`[a-z0-9](?:Password|Passwd|Pwd|Secret|Token|ApiKey|PrivateKey|AccessKey)(?:${QUOTE})?${COLON}${VALUE}`),
    new RegExp(`(?:^\\s*(?:(?:[-*+>|]|\\d+[.)])\\s+)*|${QUOTE})${NAME}${COLON}${PLAIN}(?:${QUOTE}|\\s*(?:$|[#|]))`),
  ],
};

// How many tokens something used, which the report writes. One token's value in an environment variable isn't that.
const TOKEN_COUNT = new RegExp(
  `(?:(?i:tokens)|(?<![A-Z0-9]_)(?i:token))(?:${QUOTE}|\\*\\*|__|\\])*(?:${EQUALS}|${COLON})` +
    `(?:\\d{1,3}(?:,\\d{3})+|\\d+)(?:\\.\\d+)?${AFTER}`,
  'g',
);

const linesOf = (text) => text.split(/\r?\n/).map((line) => line.trimEnd());

/**
 * The numbered items at the start of `lines`, up to the next heading, and the index of the first line that belongs
 * to none, or -1. As in Markdown, an item holds what is indented as far as its text, and plain lines right after it.
 */
function needsYou(lines) {
  const end = lines.findIndex((line) => /^##? /.test(line));
  const section = lines.slice(0, end < 0 ? undefined : end).map((line) => line.replaceAll('\t', '    '));
  if (/^Nothing\.?$/.test(section.join('\n').trim())) return { items: 0, stray: -1 };
  let items = 0;
  let stray = -1;
  let textAt = Infinity;
  section.forEach((line, index) => {
    if (!line || line.search(/\S/) >= textAt) return;
    const marker = /^ {0,3}\d+[.)] +/.exec(line)?.[0];
    const wrapped = textAt < Infinity && section[index - 1] && !/^ *([-*+>|#]|```)/.test(line);
    if (marker) {
      items++;
      textAt = marker.length;
    } else if (!wrapped) {
      textAt = Infinity;
      if (stray < 0) stray = index;
    }
  });
  return { items, stray };
}

function layoutProblems(path, text) {
  const lines = linesOf(text);
  const problems = [];
  const found = [];
  for (const part of PARTS) {
    const count = lines.filter((line) => line === part).length;
    if (count === 1) found.push(lines.indexOf(part));
    else problems.push(`${path}: the part "${part}" is ${count ? 'there twice or more' : 'missing'}`);
  }
  if (found.some((line, index) => line < found[index - 1])) {
    problems.push(`${path}: the parts are not in the order ${PARTS.join(', ')}`);
  }

  const firstPage = lines.indexOf(DETAILS);
  if (firstPage > FIRST_PAGE_LINES) {
    problems.push(`${path}: the first page has ${firstPage} lines above "${DETAILS}", more than ${FIRST_PAGE_LINES}`);
  }
  const start = lines.indexOf(PARTS[0]) + 1;
  if (start) {
    const { items, stray } = needsYou(lines.slice(start));
    if (items > NEEDS_YOU_ITEMS) {
      problems.push(`${path}: "${PARTS[0]}" has ${items} items, more than ${NEEDS_YOU_ITEMS}`);
    }
    if (stray >= 0) problems.push(`${path} line ${start + stray + 1} is not part of a numbered item of "${PARTS[0]}"`);
  }
  return problems;
}

function secretKinds(line) {
  const text = line.replace(TOKEN_COUNT, 'tokens');
  return Object.keys(SECRETS).filter((kind) => SECRETS[kind].some((pattern) => pattern.test(text)));
}

/** Where `text` holds something that looks like a secret, without what it is. */
function secretProblems(path, text) {
  return linesOf(text).flatMap((line, index) =>
    secretKinds(line).map(
      (kind) => `${path} line ${index + 1} looks like it holds a secret: ${kind}; reword it, or write [removed]`,
    ),
  );
}

/**
 * The lines that each commit of `log` adds, as { commit, path, number, line }. `log` is the output of `git log -p`
 * with a NUL and the hash before each commit. In a patch every line of a file starts with '+', '-' or a space, so
 * none can pass for the start of a file or a commit.
 */
function addedLines(log) {
  const added = [];
  let commit;
  let path;
  let number = 0;
  let inHunk = false;
  for (const line of log.split('\n')) {
    const hunk = /^@@ -\S+ \+(\d+)/.exec(line);
    if (line.startsWith('\0')) commit = line.slice(1, 11);
    if (line.startsWith('\0') || line.startsWith('diff --git ')) inHunk = false;
    else if (hunk) [inHunk, number] = [true, Number(hunk[1])];
    else if (!inHunk && line.startsWith('+++ ')) path = line.slice('+++ b/'.length).trimEnd();
    else if (inHunk && line.startsWith('+')) added.push({ commit, path, number: number++, line: line.slice(1) });
  }
  return added;
}

/**
 * The commits of `text`, each { commit, message, paths }: a NUL, the hash, the message, a line with \x01, and the
 * paths it touches. A message may hold any character but NUL, and git quotes a path with \x01, so the last one counts.
 */
function commitsOf(text) {
  return text
    .split('\0')
    .slice(1)
    .map((entry) => {
      const [head, end] = [entry.indexOf('\n'), entry.lastIndexOf('\x01')];
      const paths = entry.slice(end + 1).split('\n');
      return { commit: entry.slice(0, 10), message: entry.slice(head + 1, end), paths: paths.filter(Boolean) };
    });
}

/** What a push would publish of the commits besides the files' final text. */
function commitProblems(text, changedFiles) {
  const problems = commitsOf(text).flatMap(({ commit, message, paths }) => [
    ...linesOf(message).flatMap((line, index) =>
      secretKinds(line).map(
        (kind) =>
          `the message of commit ${commit}, line ${index + 1}, looks like it holds a secret: ${kind}; ` +
          'reword it and amend that commit',
      ),
    ),
    ...paths
      .filter((path) => !path.startsWith(FOLDER) && !changedFiles.includes(path))
      .map((path) => `commit ${commit} touches ${path}, outside ${FOLDER}, though the end result doesn't; drop it`),
  ]);
  return [...new Set(problems)];
}

/** The secrets that commits add, also those that a later one removes: a push publishes every commit. */
function historyProblems(log) {
  const problems = addedLines(log).flatMap(({ commit, path, number, line }) =>
    secretKinds(line).map(
      (kind) =>
        `commit ${commit} adds ${path} line ${number}, which looks like it holds a secret: ${kind}; ` +
        'reword it and amend or squash that commit, as a later one leaves it in the history',
    ),
  );
  return [...new Set(problems)];
}

/** The problem that `read` throws, if any. */
function problemOf(read, prefix = '') {
  try {
    read();
    return [];
  } catch (error) {
    return [`${prefix}${error.message}`];
  }
}

/** The findings that `after` lost since `before`, the text at the merge base, and the dismissed ones it changed. */
function findingsProblems(before, after) {
  let old;
  try {
    old = parseFindings(before);
  } catch (error) {
    return [`at the merge base, ${error.message}`];
  }
  const now = new Map(parseFindings(after).map((finding) => [finding.id, finding]));
  return old.flatMap((finding) => {
    const { id, status } = finding;
    if (!now.has(id)) return [`${FINDINGS}: the row ${id} is missing, and a round keeps every row`];
    if (status !== 'dismissed' || isDeepStrictEqual(finding, now.get(id))) return [];
    return [`${FINDINGS}: the row ${id} is dismissed but changed, and only the owner changes that; restore it`];
  });
}

/** The problems with which files the round changed, and with what git would commit of them. */
function fileProblems({ changedFiles, reports, staged, unstaged, committed, texts }) {
  const problems = [];
  const differs = new Set(unstaged);
  const inFolder = (path) => path.startsWith(FOLDER);
  for (const path of changedFiles) {
    const factsRound = path.startsWith(`${FACTS}/`) && basename(path, '.json');
    if (!inFolder(path)) problems.push(`${path} is outside ${FOLDER}, and a round changes nothing there`);
    else if (texts[path] === undefined) problems.push(`${path} is deleted, and a round deletes nothing`);
    else if (factsRound && !reports.includes(factsRound)) problems.push(`${path} has no report of the same name`);
  }
  for (const path of staged.filter((each) => inFolder(each) && differs.has(each))) {
    problems.push(`${path} is staged, but differs on disk, which is what was checked; stage it again`);
  }
  for (const path of committed.filter((each) => inFolder(each) && differs.has(each) && !staged.includes(each))) {
    problems.push(`${path} is committed, but differs on disk, which is what was checked; commit the change or undo it`);
  }
  return problems;
}

/**
 * Every problem that keeps the round from landing, none for a good one. `changedFiles` is all the round
 * changed, `staged` what differs between the last commit and the index, and `unstaged` what differs between
 * the index and the disk, with untracked files. `committed` is what the commits since the merge base changed,
 * `log` their patches under docs/maintenance/, as addedLines wants them, and `commits` their messages and all the
 * paths they touch, as commitsOf wants them. `reports` has the names of all reports, and `report` is the newest as
 * { round, text }, or null; `facts` is the text of the facts file with its name and `findings` that of findings.md,
 * each undefined when there is none; `findingsBefore` is that file's text at the merge base, empty when there was none;
 * `texts` has the text of each changed file under docs/maintenance/ by its
 * path, without the deleted ones.
 */
export function checkRound(input) {
  const { changedFiles, report, facts, findings, findingsBefore, texts, log, commits } = input;
  const problems = fileProblems(input);

  if (!report) problems.push(`there is no report in ${REPORTS}/`);
  else {
    const path = `${REPORTS}/${report.round}.md`;
    const factsPath = `${FACTS}/${report.round}.json`;
    if (!changedFiles.includes(path)) problems.push(`${path}, the newest report, is not from this round`);
    problems.push(...layoutProblems(path, report.text));
    if (facts !== undefined) problems.push(...problemOf(() => parseFacts(facts), `${factsPath}: `));
    else if (!changedFiles.includes(factsPath)) {
      problems.push(`${factsPath}, the facts of the newest report, is missing`);
    }
  }
  // A deleted findings.md is among the file problems.
  if (findings !== undefined) {
    const unreadable = problemOf(() => parseFindings(findings), FOLDER);
    problems.push(...(unreadable.length ? unreadable : findingsProblems(findingsBefore, findings)));
  }
  for (const [path, text] of Object.entries(texts)) problems.push(...secretProblems(path, text));
  problems.push(...historyProblems(log), ...commitProblems(commits, changedFiles));
  return problems;
}
