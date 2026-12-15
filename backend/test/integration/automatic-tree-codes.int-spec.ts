import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { PrismaService } from '@framework/infrastructure';
import { treeCodeMigrationSql } from '@products/infrastructure/testing/tree-code-migration';

// The `automatic_tree_codes` migration (issue #148) against real Postgres, on
// the schema it ran on. Each case creates a scratch schema in one transaction,
// replays every earlier migration into it, seeds rows, runs the migration's
// own SQL, reads the result, and rolls everything back — so `n` counts only
// the case's rows and nothing of the test stack's database is touched.

const MIGRATIONS = path.join(process.cwd(), 'prisma', 'migrations');
const ROLLED_BACK = 'tree-code case rolled back';

function earlierMigrations(): string[] {
  const directories = readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted((a, b) => a.localeCompare(b));
  const last = directories.findIndex((name) =>
    name.endsWith('_automatic_tree_codes'),
  );
  return directories
    .slice(0, last)
    .map((name) =>
      readFileSync(path.join(MIGRATIONS, name, 'migration.sql'), 'utf8'),
    );
}

// Registered in this order: «شبکه» (tmp-5), «UTP» in it (04), «LEGRAND» in
// «UTP» (07), in use; «نگزنس» in «شبکه» (tmp-7, named by hand); «قدرت» at the
// root (tmp-1); «کابل NYY» at the root (02); «NYM» in «شبکه» (tmp-4). «شبکه»
// and «قدرت», and «نگزنس» and «NYM», each hold the code the other is given:
// siblings swapping codes, which the uniques refuse unless it goes through a
// placeholder.
const TREE = `
  INSERT INTO product_folder (id, parent_id, name, code, created_at, updated_at) VALUES
    ('f-network', NULL,        'شبکه', 'tmp-5', '2026-01-01T08:00:00Z', '2026-01-01T08:00:00Z'),
    ('f-utp',     'f-network', 'UTP',  '04',    '2026-01-02T08:00:00Z', '2026-01-02T08:00:00Z'),
    ('f-power',   NULL,        'قدرت', 'tmp-1', '2026-01-05T08:00:00Z', '2026-01-05T08:00:00Z');
  INSERT INTO product (id, folder_id, name, code, full_name, full_code, naming, created_at, updated_at) VALUES
    ('p-legrand', 'f-utp',     'LEGRAND',  '07',    'شبکه UTP LEGRAND', 'tmp-5/04/07', 'path',   '2026-01-03T08:00:00Z', '2026-01-03T08:00:00Z'),
    ('p-nexans',  'f-network', 'کابل نگزنس', 'tmp-7', 'کابل نگزنس',       'tmp-5/tmp-7',    'manual', '2026-01-04T08:00:00Z', '2026-01-04T08:00:00Z'),
    ('p-nyy',     NULL,        'کابل NYY', '02',    'کابل NYY',         '02',             'path',   '2026-01-06T08:00:00Z', '2026-01-06T08:00:00Z'),
    ('p-nym',     'f-network', 'NYM',      'tmp-4', 'شبکه NYM',         'tmp-5/tmp-4',    'path',   '2026-01-07T08:00:00Z', '2026-01-07T08:00:00Z');
  INSERT INTO manufacturing_instruction (id, mi_code, standard_length, product_id, product_name, product_code, updated_at)
    VALUES ('mi-1', 'MI-1', 305, 'p-legrand', 'شبکه UTP LEGRAND', 'tmp-5/04/07', '2026-01-07T08:00:00Z');
  INSERT INTO bom (id, manufacturing_instruction_id, mi_code, product_name, product_code, standard_length,
                   order_number, tracking_number, registered_by, updated_at)
    VALUES ('b-1', 'mi-1', 'MI-1', 'شبکه UTP LEGRAND', 'tmp-5/04/07', 305, 'SO-1', 'T-1', 'نیکروش', '2026-01-08T08:00:00Z');
  INSERT INTO bom_order (id, order_number, updated_at) VALUES ('o-1', 'SO-1', '2026-01-08T08:00:00Z');
  INSERT INTO bom_order_mi_code (id, order_id, manufacturing_instruction_id, mi_code, product_id, product_name, product_code, position)
    VALUES ('ol-1', 'o-1', 'mi-1', 'MI-1', 'p-legrand', 'شبکه UTP LEGRAND', 'tmp-5/04/07', 0);
`;

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

/** Runs the migration, then checks the deferred uniques as its commit would. */
async function migrate(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe(treeCodeMigrationSql());
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL DEFERRED');
}

describe('the automatic_tree_codes migration', () => {
  const prisma = new PrismaService();

  async function inScratchSchema(work: (tx: Tx) => Promise<void>) {
    const schema = `tree_codes_${randomBytes(6).toString('hex')}`;
    const run = prisma.$transaction(
      async (tx) => {
        await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
        await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
        for (const sql of earlierMigrations()) {
          await tx.$executeRawUnsafe(sql);
        }
        await work(tx);
        throw new Error(ROLLED_BACK);
      },
      { timeout: 120_000, maxWait: 10_000 },
    );
    await expect(run).rejects.toThrow(ROLLED_BACK);
  }

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('codes every folder and product tmp-<n>, n unique across the tree in registration order, whatever code it had', async () => {
    await inScratchSchema(async (tx) => {
      await tx.$executeRawUnsafe(TREE);

      await migrate(tx);

      expect(
        await tx.$queryRawUnsafe(
          'SELECT id, code FROM product_folder ORDER BY id',
        ),
      ).toEqual([
        { id: 'f-network', code: 'tmp-1' },
        { id: 'f-power', code: 'tmp-5' },
        { id: 'f-utp', code: 'tmp-2' },
      ]);
      expect(
        await tx.$queryRawUnsafe(
          'SELECT id, name, code, full_name, full_code FROM product ORDER BY id',
        ),
      ).toEqual([
        {
          id: 'p-legrand',
          name: 'LEGRAND',
          code: 'tmp-3',
          full_name: 'شبکه UTP LEGRAND',
          full_code: 'tmp-1/tmp-2/tmp-3',
        },
        {
          id: 'p-nexans',
          name: 'کابل نگزنس',
          code: 'tmp-4',
          full_name: 'کابل نگزنس',
          full_code: 'tmp-1/tmp-4',
        },
        {
          id: 'p-nym',
          name: 'NYM',
          code: 'tmp-7',
          full_name: 'شبکه NYM',
          full_code: 'tmp-1/tmp-7',
        },
        {
          id: 'p-nyy',
          name: 'کابل NYY',
          code: 'tmp-6',
          full_name: 'کابل NYY',
          full_code: 'tmp-6',
        },
      ]);
    });
  });

  it('carries the new full code into every snapshot of a product in use, names and updated_at untouched', async () => {
    await inScratchSchema(async (tx) => {
      await tx.$executeRawUnsafe(TREE);

      await migrate(tx);

      const snapshot = {
        product_name: 'شبکه UTP LEGRAND',
        product_code: 'tmp-1/tmp-2/tmp-3',
      };
      expect(
        await tx.$queryRawUnsafe(
          'SELECT product_name, product_code, updated_at FROM manufacturing_instruction',
        ),
      ).toEqual([
        { ...snapshot, updated_at: new Date('2026-01-07T08:00:00Z') },
      ]);
      expect(
        await tx.$queryRawUnsafe(
          'SELECT product_name, product_code, updated_at FROM bom',
        ),
      ).toEqual([
        { ...snapshot, updated_at: new Date('2026-01-08T08:00:00Z') },
      ]);
      expect(
        await tx.$queryRawUnsafe(
          'SELECT product_name, product_code FROM bom_order_mi_code',
        ),
      ).toEqual([snapshot]);
    });
  });

  it('runs on an empty tree', async () => {
    await inScratchSchema(async (tx) => {
      await migrate(tx);

      expect(await tx.$queryRawUnsafe('SELECT id FROM product')).toEqual([]);
    });
  });
});
