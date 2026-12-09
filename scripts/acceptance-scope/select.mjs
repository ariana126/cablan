// Decides which acceptance-test areas a change must run: the "floor" of a scoped CI run.
// Design: docs/superpowers/specs/2026-12-09-scoped-acceptance-ci-design.md
//
// Each changed file takes the areas of the first rule in areas.json whose glob matches it. `all`
// means the full suite; a file no rule matches means the full suite too, so a stale map costs time,
// never coverage — which is how shared code (backend framework, frontend core and ui, the suite's
// common and support code, configuration) reaches the full suite. The agent may add areas to the
// floor; it never removes one.
import { readFileSync } from 'node:fs';
import { matchesGlob } from 'node:path';

// A migration is derived from a schema change, so it takes no areas of its own — unless no schema
// file changed beside it, which nothing in the map can explain.
const MIGRATIONS = 'backend/prisma/migrations/**';
const SCHEMAS = 'backend/prisma/schema/*.prisma';

export function loadMap(path) {
  return JSON.parse(readFileSync(path, 'utf8'));
}

function areasOf(file, map) {
  const rule = map.rules.find((candidate) => candidate.paths.some((glob) => matchesGlob(file, glob)));
  if (!rule) return 'all';
  // `by-folder`: the area is the folder the file sits in, e.g. acceptance-tests/specs/<area>/….
  if (rule.areas === 'by-folder') return [file.split('/')[2]];
  return rule.areas;
}

export function selectFloor(files, map) {
  const reasons = {};
  const add = (area, file) => (reasons[area] ??= []).push(file);
  const schemaChanged = files.some((file) => matchesGlob(file, SCHEMAS));

  for (const file of files) {
    const areas = matchesGlob(file, MIGRATIONS) && !schemaChanged ? 'all' : areasOf(file, map);
    if (areas === 'all') add('all', file);
    else for (const area of areas) add(area, file);
  }

  const floor = reasons.all ? 'all' : Object.keys(reasons).sort();
  return { floor, reasons };
}

export function checkSelection(floor, selected, map) {
  const unknown = selected === 'all' ? [] : selected.filter((area) => !map.areas.includes(area));
  let missing;
  if (selected === 'all') missing = [];
  else if (floor === 'all') missing = ['all'];
  else missing = floor.filter((area) => !selected.includes(area));
  return { ok: missing.length === 0 && unknown.length === 0, missing, unknown };
}
