// What holds this machine's disk. It says what is large or unused and never what to do about it: an unused
// volume may hold data that someone wants. The result is published, so nothing is named that may be another
// project's: its volumes, folders and local branches are only counted.
import { itemsOf, notChecked, textOf, Unusable } from './check-result.mjs';

const GB = 1e9;
const LARGE = GB;
const GROWTH = GB / 10;
const LITTLE_FREE = 0.15;
const OLD_BRANCH_DAYS = 14;
const LONG_LIVED = /^(origin\/)?(main|staging|production|HEAD)$/;
const KNOWN_FOLDERS = ['~/.npm', '~/.cache', '~/.claude/projects'];
const ELSEWHERE = 'worktree folders elsewhere';
const ACTIVE = ['running', 'paused', 'restarting'];
const NOT_MEASURED = ' (not measured this time)';

const inGb = (bytes) => `${(bytes / GB).toFixed(1)} GB`;
const sum = (values) => values.reduce((total, value) => total + value, 0);
const rowsOf = (text) =>
  text
    .split('\n')
    .filter((line) => line.trim() !== '')
    .map((line) => line.split('\t'));

function parse(output, what) {
  try {
    return JSON.parse(textOf(output, what));
  } catch (error) {
    throw error instanceof Unusable ? error : new Unusable(`${what}: the output is not whole JSON`);
  }
}

/** A folder's place in the report: by name when it is a known one or inside this repository. */
function folderPlace(folder) {
  if (KNOWN_FOLDERS.includes(folder)) return `folder ${folder}`;
  const inside = /^repo:(.+)$/.exec(folder)?.[1];
  return inside && !inside.startsWith('/') && !inside.split('/').includes('..') ? `folder ${inside}` : ELSEWHERE;
}

/** Whether `place` belongs to `what`, a part that couldn't be measured. */
const covers = (what, place) => place.startsWith(what) || (what === 'folder ' && place === ELSEWHERE);

/**
 * The outputs of run-host.sh, each its text or { reason }: `free` (disk-free.txt), `folders`
 * (disk-folders.txt), `images`, `containers`, `buildCache`, `volumes`, `volumeSizes` (docker-*), `branches`
 * and `worktrees` (git-*). `today` is an ISO date and `previous` the last round's result of this check.
 * One part that can't be measured is named in `notMeasured`, and its items of last time stay.
 */
export function readDisk({ today, previous, ...outputs }) {
  const { items, add } = itemsOf('disk');
  const before = previous?.figures?.sizes ?? {};
  const figures = { sizes: {}, grew: {}, notMeasured: [] };
  const missing = (what, reason) => figures.notMeasured.push({ what, reason });
  let measured = 0;
  // `what` is how the places of the part's items begin.
  const part = (what, read) => {
    try {
      read();
      measured++;
    } catch (error) {
      missing(what, notChecked(error, 'its output has an unexpected shape').reason);
    }
  };
  /** Notes the size of `place`, and returns it in words. */
  const size = (place, bytes) => {
    if (!Number.isFinite(bytes)) throw new TypeError('expected a size');
    figures.sizes[place] = bytes;
    const growth = bytes - (before[place] ?? bytes);
    if (growth < GROWTH) return inGb(bytes);
    figures.grew[place] = growth;
    return `${inGb(bytes)}, ${inGb(growth)} more than last time`;
  };

  part('disk space', () => {
    const [, total, , available] = textOf(outputs.free, 'free space').trim().split('\n').at(-1).split(/\s+/);
    const [totalBytes, freeBytes] = [total * 1024, available * 1024];
    if (!(totalBytes > 0 && freeBytes >= 0)) throw new TypeError('expected sizes');
    Object.assign(figures, { totalBytes, freeBytes });
    if (freeBytes < LITTLE_FREE * totalBytes)
      add('disk space', 'little free', `${inGb(freeBytes)} free of ${inGb(totalBytes)}`);
  });

  part('folder ', () => {
    const byPlace = Map.groupBy(rowsOf(textOf(outputs.folders, 'folder sizes')), ([, folder]) => folderPlace(folder));
    for (const [place, rows] of byPlace) {
      // A total without one of its folders would read as a smaller one.
      if (rows.some(([kilobytes]) => kilobytes === 'unmeasured')) {
        missing(place, 'measuring it took too long or failed');
        continue;
      }
      const title = size(place, sum(rows.map(([kilobytes]) => kilobytes * 1024)));
      if (figures.sizes[place] >= LARGE) add(place, 'large', title);
    }
  });

  part('docker images', () => {
    const images = parse(outputs.images, 'Docker images');
    const unused = images.filter((image) => !image.containers);
    // Images share layers, so this is what only one of them holds.
    const title = size('docker images', sum(unused.map((image) => image.size - Math.max(image.shared, 0))));
    figures.images = { all: images.length, unused: unused.length };
    if (figures.sizes['docker images'] >= LARGE)
      add('docker images', 'unused', `${unused.length} that no container uses, ${title}`);
  });

  part('docker build cache', () => {
    const cache = parse(outputs.buildCache, "Docker's build cache").filter((entry) => !entry.shared);
    const title = size('docker build cache', sum(cache.map((entry) => entry.size)));
    if (figures.sizes['docker build cache'] >= LARGE) add('docker build cache', 'large', title);
  });

  part('docker volume', () => {
    const names = rowsOf(textOf(outputs.volumes, 'Docker volumes')).map(([name]) => name);
    const containers = parse(outputs.containers, 'Docker containers');
    const usedBy = (running) =>
      new Set(containers.filter((each) => ACTIVE.includes(each.state) === running).flatMap((each) => each.volumes));
    const [running, stopped] = [usedBy(true), usedBy(false)];
    let sizes = {};
    part('docker volume sizes', () => {
      sizes = parse(outputs.volumeSizes, 'Docker volume sizes');
    });
    const stateOf = (name) =>
      (running.has(name) && 'in use') || (stopped.has(name) && 'held by a stopped container') || 'unused';
    const sizeText = (place, of) => {
      const known = of.map((name) => sizes[name]);
      return known.every((bytes) => bytes >= 0) ? size(place, sum(known)) : 'size unknown';
    };

    figures.volumes = {};
    const groups = { 'docker volumes without a name': [], 'docker volumes of other projects': [] };
    for (const name of names) {
      const state = stateOf(name);
      if (/^cablan[-_]/.test(name)) {
        figures.volumes[name] = { state, bytes: sizes[name] ?? 'unknown' };
        const place = `docker volume ${name}`;
        const text = sizeText(place, [name]);
        if (state === 'unused') add(place, 'unused', `no container uses it, ${text}`);
      } else if (state === 'unused') {
        groups[/^[0-9a-f]{64}$/.test(name) ? 'docker volumes without a name' : 'docker volumes of other projects'].push(
          name,
        );
      }
    }
    for (const [place, unused] of Object.entries(groups)) {
      if (unused.length) add(place, 'unused', `${unused.length} that no container uses, ${sizeText(place, unused)}`);
    }
  });

  let checkedOut = new Set();
  part('worktrees', () => {
    const text = textOf(outputs.worktrees, 'worktrees');
    checkedOut = new Set([...text.matchAll(/^branch refs\/heads\/(.+)$/gm)].map((match) => match[1]));
    // The first one is the main checkout.
    figures.worktrees = text.match(/^worktree /gm).length - 1;
  });

  part('branch', () => {
    const oldest = new Date(Date.parse(today) - OLD_BRANCH_DAYS * 24 * 60 * 60_000).toISOString().slice(0, 10);
    let unnamed = 0;
    const branches = rowsOf(textOf(outputs.branches, 'branches'));
    const refs = new Set(branches.map(([, ref]) => ref));
    for (const [date, ref] of branches) {
      const local = /^refs\/heads\/(.+)$/.exec(ref)?.[1];
      const onOrigin = local ? refs.has(`refs/remotes/origin/${local}`) : ref.startsWith('refs/remotes/origin/');
      const branch = local ?? ref.replace('refs/remotes/', '');
      if (date > oldest || (LONG_LIVED.test(branch) && (local || onOrigin))) continue;
      if (!onOrigin) unnamed++;
      else {
        const inUse = checkedOut.has(local) ? ', checked out in a worktree' : '';
        add(`branch ${branch}`, 'old', `no commit since ${date}${inUse}`);
      }
    }
    if (unnamed) add('branches not on origin', 'old', `${unnamed} with no commit for ${OLD_BRANCH_DAYS} days`);
  });

  if (measured === 0) return { status: 'not-checked', reason: "nothing on the machine's disk could be measured" };
  const found = new Set(items.map((item) => item.id));
  for (const item of previous?.items ?? previous?.lastItems ?? []) {
    if (found.has(item.id) || !figures.notMeasured.some(({ what }) => covers(what, item.place))) continue;
    items.push({ ...item, title: item.title.replace(NOT_MEASURED, '') + NOT_MEASURED });
    if (item.place in before) figures.sizes[item.place] = before[item.place];
  }
  return { status: 'ok', items, figures };
}
