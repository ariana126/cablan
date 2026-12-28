// What the repository's own files say: large files, what is switched off, and the documents due a check.
import { readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { itemsOf, notChecked, textOf, Unusable } from './check-result.mjs';

const LARGE = 800;
const NEAR_LIMIT = 0.9;
const OTHERS_DUE = 5;
const ADRS_DUE = 3;
const SOURCES_LISTED = 200;

const GENERATED = /^frontend\/src\/app\/api\/|(^|\/)(node_modules|dist|coverage|generated)\//;
const SOURCE = /\.(ts|mjs|js|html|scss|sh)$/;
const TEST = /\.(int-)?(spec|test)\.\w+$|(^|\/)(testing|a11y)\//;
const CLAUDE_MD = /(^|\/)CLAUDE\.md$/;

const linesOf = (text) => text.split('\n');
const namesOf = (text) => [...new Set(linesOf(text).filter((name) => name.trim() !== ''))];

/** What `readRepo` gives each check: the files' names, and a file's text. */
function repository(root, output) {
  const names = namesOf(textOf(output, 'the list of files'))
    .filter((name) => !GENERATED.test(name))
    .sort();
  if (names.length === 0) throw new Unusable('the list of files is empty');
  const texts = new Map();
  const read = (name) => {
    if (!texts.has(name)) texts.set(name, readFileSync(join(root, name), 'utf8'));
    return texts.get(name);
  };
  return { names, read };
}

// --- file-size -------------------------------------------------------------------------------

function fileSize({ names, read }, previous) {
  const { items, add } = itemsOf('file-size');
  const before = previous?.checks?.['file-size']?.figures?.lines ?? {};
  const lines = {};
  for (const name of names.filter((each) => SOURCE.test(each))) {
    const count = linesOf(read(name).replace(/\n$/, '')).length;
    if (count > LARGE) lines[name] = count;
  }
  for (const [name, count] of Object.entries(lines).sort((a, b) => b[1] - a[1])) {
    const change = count - (before[name] ?? count);
    const grew = change ? `, ${Math.abs(change)} ${change > 0 ? 'more' : 'fewer'} than last time` : '';
    add(name, 'large', `${count} lines${TEST.test(name) ? ' of tests' : ''}${grew}`);
  }
  return { items, figures: { files: items.length, limit: LARGE, lines } };
}

// --- switched-off ----------------------------------------------------------------------------

const SKIPPED_TEST = /^\s*(await\s+)?((it|test|describe)(\.\w+)*\.(skip|todo|fixme)|x(it|test|describe))\b/;
const LEFT_OUT_TAG = /^\s*(?:@\S+\s+)*(@(?:wip|skip|ignore))\b/;
// Not behind a quote, where it is only text.
const SUPPRESSION =
  /(?<!['"`])(?:\/\/|\/\*|<!--)\s*((?:eslint|stylelint)-disable(?:-next-line|-line)?|@ts-(?:ignore|expect-error|nocheck)|prettier-ignore)\b\s*(.*)/;

const SCRIPT = /\.(ts|mjs|js)$/;
/** Whether a line of code is inside a string after `before`, as in a test that makes up code. */
const inString = (before) => ["'", '"', '`'].some((quote) => before.split(quote).length % 2 === 0);

/** The `if: false` lines of a workflow, each with its job and whether it is a step's. */
function switchedOffJobs(text) {
  const found = [];
  let job = null;
  let inJobs = false;
  linesOf(text).forEach((line, index) => {
    if (/^\S/.test(line)) inJobs = /^jobs:/.test(line);
    job = (inJobs && /^ {2}([\w-]+):\s*$/.exec(line)?.[1]) || job;
    const off = /^( *)(?:- )?if:\s*(?:\$\{\{\s*)?false\b/.exec(line);
    if (inJobs && off) found.push({ job, step: off[1].length > 4, line: index + 1 });
  });
  return found;
}

function switchedOff({ names, read }) {
  const { items, add } = itemsOf('switched-off');
  const figures = { jobs: 0, tests: 0, suppressions: 0, plannedTags: 0 };
  for (const name of names) {
    if (/^\.github\/workflows\/.*\.ya?ml$/.test(name)) {
      for (const { job, step, line } of switchedOffJobs(read(name))) {
        add(
          name,
          `${step ? 'step' : 'job'}:${job}`,
          step ? `step switched off in job ${job}, line ${line}` : `job switched off: ${job}, line ${line}`,
        );
        figures.jobs++;
      }
    }
    const isFeature = name.endsWith('.feature');
    if (!isFeature && !SOURCE.test(name)) continue;
    linesOf(read(name)).forEach((text, index) => {
      const at = `line ${index + 1}`;
      if (isFeature) {
        const tag = LEFT_OUT_TAG.exec(text)?.[1];
        if (tag) {
          add(name, `tag:${tag}`, `scenarios left out with ${tag}, ${at}`);
          figures.tests++;
        }
        if (/^\s*@.*@planned\b|^\s*@planned\b/.test(text)) figures.plannedTags++;
        return;
      }
      if (SKIPPED_TEST.test(text)) {
        add(name, `test:${text.trim()}`, `skipped test, ${at}`);
        figures.tests++;
      }
      const suppression = SUPPRESSION.exec(text);
      if (!suppression || (SCRIPT.test(name) && inString(text.slice(0, suppression.index)))) return;
      const [, kind, after] = suppression;
      // What follows a `--` or the end of the comment is the reason.
      const rules = kind.startsWith('@ts') ? '' : after.split(/\s*(?:--|\*\/)/)[0].trim();
      add(name, `${kind}:${rules}`, `${[kind, rules].filter(Boolean).join(' ')}, ${at}`);
      figures.suppressions++;
    });
  }
  return { items, figures };
}

// --- claude-md -------------------------------------------------------------------------------

/** The limits of "Keeping these files small" in the root CLAUDE.md, as check-claude-md-size.sh has them. */
const sizeLimit = (name) => [20_480, 25_600][name.split('/').length - 1] ?? 15_360;

/** Paths that exist only once something has been installed, generated or run. */
const NOT_COMMITTED = /^\.\.|(^|\/)(\.tmp|\.env|node_modules|dist|coverage|target|app\/api|\.claude\/worktrees)(\/|$)/;

/** The names in backticks that are written like a path of the repository. */
function pathsNamed(text) {
  const prose = text.replace(/^```[\s\S]*?^```/gm, '');
  const named = [...prose.matchAll(/`([^`\n]+)`/g)].map((match) => match[1].replace(/^\.\//, ''));
  return [...new Set(named)].filter(
    (name) =>
      /^[\w.][\w./-]*\/[\w./-]*$/.test(name) &&
      !NOT_COMMITTED.test(name) &&
      // Without either it is as likely a route or a pair of words.
      (/\/$/.test(name) || /\.[a-z]{2,5}$/.test(name)),
  );
}

function claudeMd({ names, read }) {
  const { items, add } = itemsOf('claude-md');
  const files = names.filter((name) => CLAUDE_MD.test(name));
  const sizes = {};
  // Every file and folder, by its whole path and by each shorter ending of it.
  const known = new Set();
  for (const name of names) {
    const parts = name.split('/');
    for (let from = 0; from < parts.length; from++) {
      for (let to = from + 1; to <= parts.length; to++) known.add(parts.slice(from, to).join('/'));
    }
  }
  for (const name of files) {
    const text = read(name);
    const size = Buffer.byteLength(text);
    const limit = sizeLimit(name);
    sizes[name] = size;
    if (size > limit) add(name, 'size', `${size} bytes, over its limit of ${limit}`);
    else if (size >= NEAR_LIMIT * limit)
      add(name, 'size', `${size} bytes, ${Math.round((100 * size) / limit)}% of its limit of ${limit}`);
    for (const path of pathsNamed(text)) {
      if (!known.has(path.replace(/\/$/, ''))) add(name, `missing:${path}`, `maybe a missing path: ${path}`);
    }
  }
  const missingPathsNote = 'candidates only: a name may be a package, a generated file or shortened';
  return { items, figures: { files: files.length, sizes, missingPathsNote } };
}

// --- docs-due --------------------------------------------------------------------------------

/** Each changed file with its added and removed lines, from the lines of `git log --numstat`. */
function linesChanged(text) {
  const changed = new Map();
  for (const line of linesOf(text).filter((each) => each.trim() !== '')) {
    const [, added, removed, name] = /^(\d+|-)\t(\d+|-)\t(.+)$/.exec(line);
    // A binary file has '-' for both.
    changed.set(name, (changed.get(name) ?? 0) + (Number(added) || 0) + (Number(removed) || 0));
  }
  return changed;
}

function docsDue({ names, read }, output, previous) {
  const changedLines = linesChanged(textOf(output, 'the changed files'));
  const changed = [...changedLines.keys()].filter((name) => !GENERATED.test(name));
  const files = names.filter((name) => CLAUDE_MD.test(name));
  const nearest = (name) => {
    for (let folder = posix.dirname(name); ; folder = posix.dirname(folder)) {
      const file = posix.join(folder, 'CLAUDE.md');
      if (files.includes(file)) return file;
      if (folder === '.') return null;
    }
  };
  // The rounds' names sort by date, and a document never checked comes before all.
  const checked = previous?.docsChecked ?? {};
  const longestAgo = (a, b) => (checked[a] ?? '').localeCompare(checked[b] ?? '') || a.localeCompare(b);

  // The first period is so long that nearly every folder changed in it, so that round only takes its turn.
  const touched = new Set(previous ? changed.map(nearest) : []);
  const adrs = names.filter(
    (name) => /^docs\/adrs\/\d{4}-.*\.md$/.test(name) && !/^[-*\s]*\**Status:?\**:?\s*Superseded/im.test(read(name)),
  );
  const present = new Set(names);
  const sources = changed
    .filter(
      (name) =>
        present.has(name) &&
        /^(backend|frontend)\/(src|prisma)\//.test(name) &&
        /\.(ts|html|prisma|sql)$/.test(name) &&
        !TEST.test(name),
    )
    .sort((a, b) => changedLines.get(b) - changedLines.get(a) || a.localeCompare(b));
  return {
    items: [],
    figures: {
      changedFolders: files.filter((name) => touched.has(name)),
      others: files
        .filter((name) => !touched.has(name))
        .sort(longestAgo)
        .slice(0, OTHERS_DUE),
      adrs: adrs.sort(longestAgo).slice(0, ADRS_DUE),
      changedFiles: changed.length,
      // What the performance check reads: those that changed most, and how many there are.
      changedSources: sources.slice(0, SOURCES_LISTED),
      changedSourcesTotal: sources.length,
    },
  };
}

/**
 * Four check results: `file-size`, `switched-off`, `claude-md` and `docs-due`. `files` and `changed` are
 * git-files.txt and git-changed.txt of run-host.sh, each its text or { reason }; `previous` is the facts of
 * the round before, or null. The documents due are `changedFolders`, `others` and `adrs` in the figures; in the
 * first round `changedFolders` is empty.
 */
export function readRepo({ root, files, changed, previous }) {
  let repo;
  const check = (read) => {
    try {
      repo ??= repository(root, files);
      return { status: 'ok', ...read(repo) };
    } catch (error) {
      return notChecked(error, "the repository's files couldn't be read");
    }
  };
  return {
    'file-size': check((from) => fileSize(from, previous)),
    'switched-off': check(switchedOff),
    'claude-md': check(claudeMd),
    'docs-due': check((from) => docsDue(from, changed, previous)),
  };
}
