// Which board cards a deploy moves (design: docs/superpowers/specs/2026-12-19-deploys-update-board-design.md).
// Pure: board-advance.mjs reads the board and the commit messages, and moves what this chooses.

/** Every `#<n>` in the commit messages, as a whole number: `#15` never counts as issue 1. */
export function issueNumbers(messages) {
  // Not run into a word (`a#12b`), except after `owner/repo` (`ariana126/cablan#152`).
  return new Set([...messages.matchAll(/(?:(?<!\w)|(?<=\/[\w.-]+))#(\d+)(?!\w)/g)].map((m) => Number(m[1])));
}

/**
 * Of the board's items, those in `from` that are issues of `repo`: `move` when a deployed commit names
 * them and no commit still waiting to be deployed (`pending`) does, `waiting` when one does — newer
 * work on the issue, a later phase say, isn't in this deploy yet — and `unmatched` when no deployed
 * commit names them. Drafts, pull requests and other repositories' issues are never chosen.
 */
export function chooseMoves(items, { from, repo, issues, pending = new Set() }) {
  const candidates = items.filter((item) => item.status === from && item.repo === repo && item.number !== null);
  const named = candidates.filter((item) => issues.has(item.number));
  return {
    move: named.filter((item) => !pending.has(item.number)),
    waiting: named.filter((item) => pending.has(item.number)),
    unmatched: candidates.filter((item) => !issues.has(item.number)),
  };
}

/**
 * Splits the script's input: the deployed commit's history, a NUL, then the commits not yet deployed
 * (`make board-advance` writes both; a commit message never holds a NUL). No NUL: nothing pending.
 */
export function splitHistory(input) {
  const at = input.indexOf('\0');
  return at === -1 ? { deployed: input, pending: '' } : { deployed: input.slice(0, at), pending: input.slice(at + 1) };
}

/** The Status option id of the column named `name`; throws when the board has no such column. */
export function resolveOption(options, name) {
  const option = options.find((o) => o.name === name);
  if (!option) throw new Error(`No Status column named "${name}" on the board`);
  return option.id;
}
