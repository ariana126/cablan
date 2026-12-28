// Where the maintenance rounds keep their files, from the repository root.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

export const FOLDER = 'docs/maintenance/';
export const FACTS = `${FOLDER}facts`;
export const REPORTS = `${FOLDER}reports`;
export const FINDINGS = `${FOLDER}findings.md`;

/** `read`, or `otherwise` when there is no such file or folder. Any other failure is thrown. */
function ifAny(read, otherwise) {
  try {
    return read();
  } catch (error) {
    if (error.code === 'ENOENT') return otherwise;
    throw error;
  }
}

export const textIfAny = (path) => ifAny(() => readFileSync(path, 'utf8'), undefined);

/** The names, without `extension`, of the files in `folder` that have it. */
export const namesIn = (folder, extension) =>
  ifAny(() => readdirSync(folder), [])
    .filter((name) => name.endsWith(extension))
    .map((name) => name.slice(0, -extension.length));

/** An output of run-host.sh or run-tools.sh in `folder`: its text, { reason } when it failed, or undefined. */
export function outputOf(folder, file) {
  const error = textIfAny(join(folder, file.replace(/\.\w+$/, '.error')));
  return error === undefined ? textIfAny(join(folder, file)) : { reason: error.trim() || 'its script gave no reason' };
}
