import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

// Issue #142's carry-over SQL — each standard BOM's brand moved to the end of
// its product's name — lives in exactly one place: the
// `brand_into_product_name` migration, one idempotent `DO` block. The test
// stack re-runs it from there (its working directory is the project root,
// where `prisma/migrations` is), so the endpoint and a deploy can never
// drift — the same arrangement as `product-tree-backfill.ts`.
const MIGRATION_SUFFIX = '_brand_into_product_name';

export function brandBackfillSql(
  migrationsDirectory = path.join(process.cwd(), 'prisma', 'migrations'),
): string {
  const directory = readdirSync(migrationsDirectory).find((name) =>
    name.endsWith(MIGRATION_SUFFIX),
  );
  if (directory === undefined) {
    throw new Error('The brand_into_product_name migration is missing');
  }
  return readFileSync(
    path.join(migrationsDirectory, directory, 'migration.sql'),
    'utf8',
  );
}
