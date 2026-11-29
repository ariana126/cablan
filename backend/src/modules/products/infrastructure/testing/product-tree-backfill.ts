import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// The product tree's carry-over SQL lives in exactly one place: the
// `product_tree_backfill` migration, one idempotent `DO` block. The test stack
// re-runs it from there (its working directory is the project root, where
// `prisma/migrations` is), so the endpoint and a deploy can never drift —
// the same arrangement as `boms`' `order-backfill.ts`.
const MIGRATION_SUFFIX = '_product_tree_backfill';

export function productTreeBackfillSql(
  migrationsDirectory = path.join(process.cwd(), 'prisma', 'migrations'),
): string {
  const directory = readdirSync(migrationsDirectory).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  );
  if (directory === undefined) {
    throw new Error('The product_tree_backfill migration is missing');
  }
  return readFileSync(
    path.join(migrationsDirectory, directory, 'migration.sql'),
    'utf8',
  );
}
