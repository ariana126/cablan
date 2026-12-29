// What a maintenance round's facts say against the round before (design:
// docs/superpowers/specs/2026-12-28-maintenance-report-design.md). Pure: facts are
// { schema: 1, round, date, checks }, and a check's result is { status: 'ok', items, figures } or
// { status: 'not-checked', reason, lastItems? }, where lastItems are those of its last 'ok' round.
import { createHash } from 'node:crypto';
import { posix } from 'node:path';

/**
 * An item's ID, the same every round: its check, its file or package, and a hash that also covers the
 * rule. It matches ID in findings.mjs. Never pass a line number in `place` or `rule`, or moved code reads as a new item.
 */
export function itemId(check, place, rule) {
  const name = posix
    .basename(place)
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 24);
  const hash = createHash('sha256').update(JSON.stringify([check, place, rule])).digest('hex');
  return [check, name, hash.slice(0, 8)].filter(Boolean).join('-');
}

/** The items of a check's last 'ok' round, or undefined when it never had one. */
const lastGoodItems = (result) => (result?.status === 'ok' ? result.items : result?.lastItems);

/** All items of the facts, with the last good ones of a check that wasn't checked. */
export const itemsIn = (facts) => Object.values(facts.checks).flatMap((result) => lastGoodItems(result) ?? []);

/** `current`, with each check it couldn't run keeping the items of its last good round. */
export function carryForward(previous, current) {
  const checks = Object.entries(current.checks).map(([name, result]) => {
    const lastItems = lastGoodItems(previous?.checks[name]);
    return [name, result.status === 'ok' || !lastItems ? result : { ...result, lastItems }];
  });
  return { ...current, checks: Object.fromEntries(checks) };
}

/**
 * The items of `current` by what became of them since `previous` (null in the first round), dismissed
 * ones left out. `baselines` names the checks that ran with no good round to compare with.
 */
export function compareRounds(previous, current, dismissedIds) {
  const comparison = { baseline: !previous, new: [], gone: [], open: [], notChecked: [], baselines: [] };
  const dismissed = new Set(dismissedIds);
  const byId = (items) => new Map(items.filter((item) => !dismissed.has(item.id)).map((item) => [item.id, item]));

  for (const [name, result] of Object.entries(carryForward(previous, current).checks)) {
    if (result.status !== 'ok') {
      comparison.notChecked.push(...byId(result.lastItems ?? []).values());
      continue;
    }
    const before = lastGoodItems(previous?.checks[name]);
    if (!before) {
      comparison.baselines.push(name);
      continue;
    }
    const was = byId(before);
    const is = byId(result.items);
    for (const [id, item] of is) comparison[was.has(id) ? 'open' : 'new'].push(item);
    comparison.gone.push(...[...was.values()].filter((item) => !is.has(item.id)));
  }
  return comparison;
}

/** The name of a round's files: its date, numbered from 2 when that day already has a round. */
export function roundName(date, existingNames) {
  let name = date;
  for (let number = 2; existingNames.includes(name); number++) name = `${date}-${number}`;
  return name;
}
