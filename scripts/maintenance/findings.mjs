// docs/maintenance/findings.md: what the agents found and what the owner dismissed (design:
// docs/superpowers/specs/2026-12-28-maintenance-report-design.md). People edit it by hand, and each
// round rewrites it whole, so parsing refuses any line that rewriting would lose.
const COLUMNS = ['ID', 'Check', 'Title', 'Place', 'First report', 'Status'];
const FIELDS = ['id', 'check', 'title', 'place', 'firstReport', 'status'];
const STATUSES = ['open', 'gone', 'dismissed'];
// An ID is also typed in a command and stands in a commit message, so nothing in it may need quoting.
const ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const PREAMBLE = [
  '# Maintenance findings',
  "To dismiss a finding, set its status to `dismissed`. Keep every line in the table; write `\\|` for a bar.",
];
// One cell and the bar that closes it; a backslash keeps the next character in the cell.
const CELL = /((?:\\.|[^\\|])*)\|/y;

const row = (cells) => `| ${cells.join(' | ')} |`;
const escapeCell = (text) => text.replace(/\s*\n\s*/g, ' ').replace(/[\\|]/g, '\\$&');

/** A table line's cells, or null when the line isn't a whole row. */
function cellsOf(line) {
  if (!line.startsWith('|')) return null;
  const cells = [];
  CELL.lastIndex = 1;
  let end = 1;
  for (let match; (match = CELL.exec(line)); end = CELL.lastIndex) {
    cells.push(match[1].trim().replace(/\\([\\|])/g, '$1'));
  }
  return end === line.length ? cells : null;
}

const isHeader = (cells) => cells?.join('|') === COLUMNS.join('|');
const isSeparator = (cells) => cells?.length === COLUMNS.length && cells.every((cell) => /^:?-+:?$/.test(cell));

export function renderFindings(findings) {
  const rows = [COLUMNS, COLUMNS.map(() => '---'), ...findings.map((f) => FIELDS.map((field) => escapeCell(f[field])))];
  return `${[...PREAMBLE, rows.map(row).join('\n')].join('\n\n')}\n`;
}

/** The findings of the file's text; none for an empty one. Throws rather than skip a line. */
export function parseFindings(text) {
  const lines = text.split('\n').map((line, index) => ({ text: line.trim(), number: index + 1 }));
  if (!text.trim()) return [];
  const content = lines.filter((line) => line.text && !PREAMBLE.includes(line.text));
  const refuse = (problem, line) => {
    throw new Error(`findings.md${line ? ` line ${line.number}` : ''}: ${problem}`);
  };

  const [header, separator, ...rows] = content;
  if (!header || !isHeader(cellsOf(header.text))) refuse(`expected the header ${row(COLUMNS)}`, header);
  if (!separator || !isSeparator(cellsOf(separator.text))) refuse('expected the line under the header', separator);

  const seen = new Set();
  return rows.map((line) => {
    const cells = cellsOf(line.text);
    if (cells?.length !== COLUMNS.length) refuse(`not a row of ${COLUMNS.length} cells`, line);
    const finding = Object.fromEntries(FIELDS.map((field, i) => [field, cells[i]]));
    finding.status = finding.status.toLowerCase();
    if (!STATUSES.includes(finding.status)) refuse(`the status must be one of ${STATUSES.join(', ')}`, line);
    if (!ID.test(finding.id)) refuse('the ID is empty, or has more than ASCII letters, digits, dots, _ and -', line);
    if (seen.has(finding.id)) refuse('the ID is used twice', line);
    seen.add(finding.id);
    return finding;
  });
}
