// What the tools of run-tools.sh found, as check results: { status: 'ok', items, figures } or
// { status: 'not-checked', reason }. Results are committed to a public repository, so neither a title
// nor a reason ever quotes source code or a tool's error text.
import { createHash } from 'node:crypto';
import { itemsOf, notChecked, parseJson, Unusable } from './check-result.mjs';

const SEVERITIES = ['critical', 'high', 'moderate', 'low', 'info'];

const KNIP_KINDS = {
  files: 'unused file',
  dependencies: 'unused dependency',
  devDependencies: 'unused development dependency',
  optionalPeerDependencies: 'missing optional peer dependency',
  unlisted: 'dependency missing from package.json',
  binaries: 'command missing from package.json',
  unresolved: 'import that leads nowhere',
  exports: 'unused export',
  types: 'unused exported type',
  enumMembers: 'unused enum member',
  namespaceMembers: 'unused namespace member',
  duplicates: 'one export under several names',
};

/** `read` applied to a tool's JSON. Whatever it can't make sense of is 'not-checked', never 'ok'. */
function checkOutput(text, read) {
  try {
    return { status: 'ok', ...read(parseJson(text)) };
  } catch (error) {
    return notChecked(error, "the tool's output has an unexpected shape");
  }
}

/** `text` as a hash that survives reformatting. */
const codeHash = (text) => createHash('sha256').update(text.replace(/\s+/g, '')).digest('hex').slice(0, 16);

const required = (value, type = 'string') => {
  if (typeof value !== type) throw new TypeError(`expected a ${type}`);
  return value;
};

// --- npm audit -------------------------------------------------------------------------------

/**
 * `text` is { all, production }: npm's reports with and without the development packages. One item is
 * one package to update. Its ID covers its worst severity and its advisories, so a package that gets worse or gets
 * another problem is new again, also when it was dismissed.
 */
export function parseAudit(project, text) {
  return checkOutput(text, ({ all, production }) => {
    const inProduction = advisoriesByPackage(production);
    const { items, add } = itemsOf(`security-audit-${project}`);
    const noneFound = () => Object.fromEntries(SEVERITIES.map((severity) => [severity, 0]));
    const figures = { production: noneFound(), development: noneFound() };

    for (const [name, { advisories, fix }] of advisoriesByPackage(all)) {
      const shipped = new Set(inProduction.get(name)?.advisories.map(advisoryId));
      const groups = {
        production: advisories.filter((advisory) => shipped.has(advisoryId(advisory))),
        development: advisories.filter((advisory) => !shipped.has(advisoryId(advisory))),
      };
      for (const [group, found] of Object.entries(groups)) {
        const [worst, ...others] = found;
        if (!worst) continue;
        figures[group][worst.severity]++;
        const more = others.length ? ` and ${others.length} more` : '';
        const title = `${group}, ${worst.severity}: ${name}: ${withoutName(worst.title, name)} (${advisoryId(worst)})${more}; ${fix}`;
        add(name, `${group}:${worst.severity}:${found.map(advisoryId).sort().join(',')}`, title);
      }
    }
    return { items, figures };
  });
}

/** The packages that have a problem themselves, not those that only depend on one; worst first. */
function advisoriesByPackage(report) {
  if (report?.error) throw new Unusable('npm audit reported an error instead of a result');
  if (report?.auditReportVersion !== 2) throw new Unusable('npm audit gave no report in the known format');
  const packages = new Map();
  for (const [name, { via, fixAvailable }] of Object.entries(report.vulnerabilities)) {
    // An advisory is repeated for each range of versions it covers.
    const byId = new Map(via.filter((each) => typeof each === 'object').map((each) => [advisoryId(each), each]));
    if (!byId.size) continue;
    const advisories = [...byId]
      .sort(([idA, a], [idB, b]) => rank(a) - rank(b) || idA.localeCompare(idB))
      .map(([, advisory]) => advisory);
    packages.set(name, { advisories, fix: describeFix(fixAvailable) });
  }
  return packages;
}

/** GitHub's ID of an advisory, or else npm's number for it. */
const advisoryId = ({ url, source }) => /GHSA-[\w-]+/.exec(url)?.[0] ?? `npm ${required(source, 'number')}`;

/** Many advisories' titles start with the package's name, which the item's title already has. */
const withoutName = (title, name) =>
  title.toLowerCase().startsWith(`${name.toLowerCase()}: `) ? title.slice(name.length + 2) : title;

function rank({ severity }) {
  const index = SEVERITIES.indexOf(severity);
  if (index < 0) throw new TypeError('unknown severity');
  return index;
}

function describeFix(fix) {
  if (!fix) return 'no fix yet';
  if (fix === true) return 'npm audit fix solves it';
  return `the fix is ${fix.name} ${fix.version}${fix.isSemVerMajor ? ', a breaking change' : ''}`;
}

// --- Semgrep ---------------------------------------------------------------------------------

/**
 * `text` is Semgrep's JSON with a `codeHash` on each result, which run-tools.sh adds in place of the
 * matched code. The rule's message is left out, since it may quote that code; its type of problem isn't.
 */
export function parseSemgrep(text) {
  return checkOutput(text, ({ results, errors, paths }) => {
    if (errors.some((error) => error.level === 'error')) throw new Unusable('Semgrep reported an error');
    if (!paths.scanned.length) throw new Unusable('Semgrep read no file');
    const { items, add } = itemsOf('security-code');
    for (const { check_id: rule, path, start, codeHash: hash, extra } of results) {
      const types = extra.metadata?.vulnerability_class?.join(', ');
      const title = `${extra.severity.toLowerCase()}: ${rule.split('.').pop()}${types ? ` (${types})` : ''}, line ${start.line}`;
      add(required(path), `${rule}:${required(hash)}`, title);
    }
    const filesPartlyRead = new Set(errors.map((error) => error.path)).size;
    return { items, figures: { findings: items.length, filesScanned: paths.scanned.length, filesPartlyRead } };
  });
}

// --- Knip ------------------------------------------------------------------------------------

export function parseKnip(project, text) {
  return checkOutput(text, ({ issues }) => {
    const { items, add } = itemsOf(`dead-code-${project}`);
    const figures = {};
    for (const { file, owners, ...kinds } of issues) {
      for (const [kind, found] of Object.entries(kinds)) {
        for (const each of found) {
          // Some kinds, such as duplicates, list groups of things instead of things.
          const group = Array.isArray(each) ? each : [each];
          const symbol = group.map(symbolOf).sort().join(', ');
          const { line } = group[0];
          const what = KNIP_KINDS[kind] ?? kind;
          const title = kind === 'files' ? what : `${what}: ${symbol}${line ? `, line ${line}` : ''}`;
          add(`${project}/${required(file)}`, `${kind}:${symbol}`, title);
          figures[kind] = (figures[kind] ?? 0) + 1;
        }
      }
    }
    return { items, figures };
  });
}

const symbolOf = ({ name, namespace }) => (namespace ? `${namespace}.${required(name)}` : required(name));

// --- jscpd -----------------------------------------------------------------------------------

/**
 * `text` is { thresholds: { lines, tokens }, report }: the smallest block that counted, and jscpd's JSON.
 * One item is one copied block in a pair of files.
 */
export function parseJscpd(text) {
  return checkOutput(text, ({ thresholds, report: { duplicates, statistics } }) => {
    const { total } = statistics;
    if (!total.sources) throw new Unusable('jscpd read no file');
    const { items, add } = itemsOf('duplication');
    for (const { firstFile, secondFile, fragment, lines } of duplicates) {
      const [one, other] = [firstFile, secondFile].sort(
        (a, b) => required(a.name).localeCompare(required(b.name)) || a.start - b.start,
      );
      const title = `${lines} copied lines: line ${one.start}, and ${other.name} line ${other.start}`;
      add(one.name, `${other.name}:${codeHash(fragment)}`, title);
    }
    const percentage = Number(required(total.percentage, 'number').toFixed(2));
    const minLines = required(thresholds.lines, 'number');
    const minTokens = required(thresholds.tokens, 'number');
    const figures = { blocks: items.length, lines: total.duplicatedLines, percentage, minLines, minTokens };
    return { items, figures };
  });
}
