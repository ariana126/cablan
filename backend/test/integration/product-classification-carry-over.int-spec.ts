import { PrismaService } from '@framework/infrastructure';
import { migrationSql } from '@products/infrastructure/testing/migration-sql';

import {
  onSchemaBefore,
  onSharedSchemaBefore,
  Tx,
} from './support/scratch-schema';

// The `product_classification_carry_over` migration (issue #149, design rule
// 9) against real Postgres, on the schema it ran on.

const MIGRATION = 'product_classification_carry_over';

// Registered in this order: «LEGRAND» in «شبکه › UTP», in use; a product of
// «UTP» with no closing phrase, so named as its folder; «کابل ویژه», named by
// hand; one already marked, at the root and coded what the first is given.
const TREE = `
  INSERT INTO product_folder (id, parent_id, name, code, updated_at) VALUES
    ('f-network', NULL,        'شبکه', 'tmp-1', now()),
    ('f-utp',     'f-network', 'UTP',  'tmp-2', now());
  INSERT INTO product (id, folder_id, name, code, full_name, full_code, naming, created_at, updated_at) VALUES
    ('p-legrand', 'f-utp',     'LEGRAND',   '07',    'شبکه UTP LEGRAND', 'tmp-1/tmp-2/07', 'path',   '2026-01-03T08:00:00Z', '2026-01-03T08:00:00Z'),
    ('p-phrase',  'f-utp',     '',          '08',    'شبکه UTP',         'tmp-1/tmp-2/08', 'path',   '2026-01-04T08:00:00Z', '2026-01-04T08:00:00Z'),
    ('p-special', 'f-network', 'کابل ویژه', '09',    'کابل ویژه',        'tmp-1/09',       'manual', '2026-01-05T08:00:00Z', '2026-01-05T08:00:00Z'),
    ('p-starred', NULL,        'شبکه UTP *', 'TMP-1', 'شبکه UTP *',      'TMP-1',          'manual', '2026-01-06T08:00:00Z', '2026-01-06T08:00:00Z');
  INSERT INTO manufacturing_instruction (id, mi_code, standard_length, product_id, product_name, product_code, updated_at)
    VALUES ('mi-1', 'MI-1', 305, 'p-legrand', 'شبکه UTP LEGRAND', 'tmp-1/tmp-2/07', '2026-01-07T08:00:00Z');
  INSERT INTO bom (id, manufacturing_instruction_id, mi_code, product_name, product_code, standard_length,
                   order_number, tracking_number, registered_by, updated_at)
    VALUES ('b-1', 'mi-1', 'MI-1', 'شبکه UTP LEGRAND', 'tmp-1/tmp-2/07', 305, 'SO-1', 'T-1', 'نیکروش', '2026-01-08T08:00:00Z');
  INSERT INTO bom_order (id, order_number, updated_at) VALUES ('o-1', 'SO-1', '2026-01-08T08:00:00Z');
  INSERT INTO bom_order_mi_code (id, order_id, manufacturing_instruction_id, mi_code, product_id, product_name, product_code, position)
    VALUES ('ol-1', 'o-1', 'mi-1', 'MI-1', 'p-legrand', 'شبکه UTP LEGRAND', 'tmp-1/tmp-2/07', 0);
`;

/** Long enough for a migration to reach the lock it is meant to wait on. */
const SETTLE_MS = 500;

const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, SETTLE_MS);
  });

/** What an old instance's registration writes last, its folder read before. */
const registeredByPath = (id: string, name: string) => `
  INSERT INTO product (id, folder_id, name, code, full_name, full_code, naming, updated_at)
    VALUES ('${id}', 'f-utp', '${name}', '${id}', 'شبکه UTP ${name}', 'tmp-1/tmp-2/${id}', 'path', now())`;

/**
 * Runs the migration, then checks the deferred uniques as its commit would,
 * and the naming as the migration after it does.
 */
async function migrate(tx: Tx): Promise<void> {
  await tx.$executeRawUnsafe(migrationSql(MIGRATION));
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
  await tx.$executeRawUnsafe(migrationSql('product_naming_validated'));
  await tx.$executeRawUnsafe('SET CONSTRAINTS ALL DEFERRED');
}

const products = (tx: Tx) =>
  tx.$queryRawUnsafe<Record<string, unknown>[]>(
    'SELECT id, name, full_name, code, full_code FROM product ORDER BY id',
  );

/** A product at the root: its name its full name, its code its full code. */
const carried = (id: string, name: string, code: string) => ({
  id,
  name,
  full_name: name,
  code,
  full_code: code,
});

describe('the product_classification_carry_over migration', () => {
  const prisma = new PrismaService();

  // The old tree's rows are from before the schema migration.
  const onOldTree = (seed: string, work: (tx: Tx) => Promise<void>) =>
    onSchemaBefore(prisma, 'product_classification', async (tx) => {
      await tx.$executeRawUnsafe(seed);
      await tx.$executeRawUnsafe('SET CONSTRAINTS ALL IMMEDIATE');
      await tx.$executeRawUnsafe('SET CONSTRAINTS ALL DEFERRED');
      await tx.$executeRawUnsafe(migrationSql('product_classification'));
      await work(tx);
    });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('puts every product at the root, marked and coded TMP-<n> in registration order, and leaves no folder', async () => {
    await onOldTree(TREE, async (tx) => {
      await migrate(tx);

      expect(await products(tx)).toEqual([
        carried('p-legrand', 'شبکه UTP LEGRAND *', 'TMP-1'),
        carried('p-phrase', 'شبکه UTP *', 'TMP-2'),
        carried('p-special', 'کابل ویژه *', 'TMP-3'),
        carried('p-starred', 'شبکه UTP * *', 'TMP-4'),
      ]);
      expect(
        await tx.$queryRawUnsafe(
          'SELECT DISTINCT folder_id, family_id, naming FROM product',
        ),
      ).toEqual([{ folder_id: null, family_id: null, naming: 'manual' }]);
      expect(await tx.$queryRawUnsafe('SELECT id FROM product_folder')).toEqual(
        [],
      );
    });
  });

  it('carries the new name and code into every snapshot, leaving updated_at and the audit log alone', async () => {
    await onOldTree(TREE, async (tx) => {
      await migrate(tx);

      const snapshot = {
        product_name: 'شبکه UTP LEGRAND *',
        product_code: 'TMP-1',
      };
      for (const [table, updatedAt] of [
        ['manufacturing_instruction', '2026-01-07T08:00:00Z'],
        ['bom', '2026-01-08T08:00:00Z'],
      ]) {
        expect(
          await tx.$queryRawUnsafe(
            `SELECT product_name, product_code, updated_at FROM ${table}`,
          ),
        ).toEqual([{ ...snapshot, updated_at: new Date(updatedAt) }]);
      }
      expect(
        await tx.$queryRawUnsafe(
          'SELECT product_name, product_code FROM bom_order_mi_code',
        ),
      ).toEqual([snapshot]);
      expect(
        await tx.$queryRawUnsafe(
          `SELECT updated_at FROM product WHERE id = 'p-legrand'`,
        ),
      ).toEqual([{ updated_at: new Date('2026-01-03T08:00:00Z') }]);
      expect(
        await tx.$queryRawUnsafe('SELECT id FROM audit_log_entry'),
      ).toEqual([]);
    });
  });

  it('tells products stored before the tree apart, whose names may be alike or another’s full name', async () => {
    await onOldTree(
      `INSERT INTO product (id, name, code, full_name, full_code, naming, created_at, updated_at) VALUES
         ('p-1', 'کابل NYY', NULL, NULL,       NULL, 'path', '2026-01-01T08:00:00Z', now()),
         ('p-2', 'کابل NYY', NULL, NULL,       NULL, 'path', '2026-01-02T08:00:00Z', now()),
         ('p-3', 'کابل NYY', '01', 'کابل NYY', '01', 'path', '2026-01-03T08:00:00Z', now());`,
      async (tx) => {
        await migrate(tx);

        const read = await products(tx);
        expect(read.map((each) => each.full_name)).toEqual([
          'کابل NYY (TMP-1) *',
          'کابل NYY (TMP-2) *',
          'کابل NYY *',
        ]);
      },
    );
  });

  it('runs on an empty tree', async () => {
    await onOldTree('SELECT 1', async (tx) => {
      await migrate(tx);

      expect(await products(tx)).toEqual([]);
    });
  });

  // A failed migration blocks every later boot, so neither may be the victim
  // of a deadlock with a write the old instance has under way.
  describe('while the old instance still serves', () => {
    it('the schema migration waits for a registration that has read its folder', async () => {
      await onSharedSchemaBefore(
        prisma,
        'product_classification',
        async (inSchema) => {
          await inSchema((tx) => tx.$executeRawUnsafe(TREE));
          let migration: Promise<unknown> = Promise.resolve();

          await inSchema(async (tx) => {
            await tx.$executeRaw`SELECT pg_advisory_xact_lock_shared(2026112801, 0)`;
            await tx.$queryRaw`SELECT id FROM product_folder`;
            migration = inSchema((other) =>
              other.$executeRawUnsafe(migrationSql('product_classification')),
            );
            await settle();
            await tx.$executeRawUnsafe(registeredByPath('p-late', 'NEXANS'));
          });

          await expect(migration).resolves.toBeDefined();
        },
      );
    });

    it('the carry-over waits for an MI edit that then takes its product’s snapshot', async () => {
      await onSharedSchemaBefore(prisma, MIGRATION, async (inSchema) => {
        await inSchema((tx) => tx.$executeRawUnsafe(TREE));
        let migration: Promise<unknown> = Promise.resolve();

        await inSchema(async (tx) => {
          await tx.$queryRaw`SELECT id FROM manufacturing_instruction FOR UPDATE`;
          migration = inSchema((other) =>
            other.$executeRawUnsafe(migrationSql(MIGRATION)),
          );
          await settle();
          await tx.$queryRaw`SELECT id FROM product FOR SHARE`;
        });

        await expect(migration).resolves.toBeDefined();
      });
    });

    it('a product is still named by path until the carry-over, and no longer after it', async () => {
      await onSharedSchemaBefore(prisma, MIGRATION, async (inSchema) => {
        await inSchema((tx) => tx.$executeRawUnsafe(TREE));

        await inSchema((tx) =>
          tx.$executeRawUnsafe(registeredByPath('p-late', 'NEXANS')),
        );
        await inSchema((tx) => tx.$executeRawUnsafe(migrationSql(MIGRATION)));

        const [late] = await inSchema(
          (tx) =>
            tx.$queryRaw<
              unknown[]
            >`SELECT name, naming, code FROM product WHERE id = 'p-late'`,
        );
        expect(late).toEqual({
          name: 'شبکه UTP NEXANS *',
          naming: 'manual',
          code: 'TMP-5',
        });
        await expect(
          inSchema((tx) =>
            tx.$executeRawUnsafe(
              `INSERT INTO product (id, name, naming, updated_at) VALUES ('p-after', 'x', 'path', now())`,
            ),
          ),
        ).rejects.toThrow('product_naming_check');
      });
    });
  });
});
