import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The SQL giving every existing folder and product a `tmp-<n>` code lives in
// one place: the `automatic_tree_codes` migration. The test stack re-runs it
// from there (its working directory is the project root, where
// `prisma/migrations` is), so the endpoint and a deploy can never drift.
const MIGRATION_SUFFIX = '_automatic_tree_codes';

export function treeCodeMigrationSql(
  migrationsDirectory = path.join(process.cwd(), 'prisma', 'migrations'),
): string {
  const directory = readdirSync(migrationsDirectory).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  );
  if (directory === undefined) {
    throw new Error('The automatic_tree_codes migration is missing');
  }
  return readFileSync(
    path.join(migrationsDirectory, directory, 'migration.sql'),
    'utf8',
  );
}
