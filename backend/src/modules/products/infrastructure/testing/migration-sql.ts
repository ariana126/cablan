import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// A data migration's SQL lives in one place: its own file. The test stack
// re-runs it from there (its working directory is the project root, where
// `prisma/migrations` is), so the endpoint and a deploy can never drift.
const MIGRATIONS = path.join(process.cwd(), 'prisma', 'migrations');

function migrationNames(): string[] {
  return readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted((a, b) => a.localeCompare(b));
}

function indexOf(name: string): number {
  const index = migrationNames().findIndex((each) => each.endsWith(`_${name}`));
  if (index === -1) {
    throw new Error(`The ${name} migration is missing`);
  }
  return index;
}

function sqlOf(directory: string): string {
  return readFileSync(
    path.join(MIGRATIONS, directory, 'migration.sql'),
    'utf8',
  );
}

/** The SQL of the migration called `name`, its timestamp left out. */
export function migrationSql(name: string): string {
  return sqlOf(migrationNames()[indexOf(name)]);
}

/** The SQL of every migration before it, oldest first: the schema it runs on. */
export function migrationsBefore(name: string): string[] {
  return migrationNames()
    .slice(0, indexOf(name))
    .map((directory) => sqlOf(directory));
}
