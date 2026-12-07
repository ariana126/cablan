import { randomBytes } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

import { PrismaService } from '@framework/infrastructure';

// The `manufacturing_instruction_carry_over` data migration (ADR 0011,
// design § Migration, Review Focus 4) against real Postgres. It runs on the
// schema as it stood before `manufacturing_instruction_cleanup` dropped the
// standard BOM's MI code, product and composition columns, which the test
// stack's database no longer has. So each case builds that schema itself:
// in one transaction it creates a scratch Postgres schema, replays every
// migration up to `manufacturing_instruction_schema` into it, seeds legacy
// rows, runs the carry-over's SQL (read from the migration file) and reads
// the result — then rolls the whole transaction back, scratch schema and
// all. Nothing is left behind and nothing else is touched.

const MIGRATIONS = path.join(process.cwd(), 'prisma', 'migrations');
const SCHEMA_MIGRATION = 'manufacturing_instruction_schema';
const CARRY_OVER_MIGRATION = 'manufacturing_instruction_carry_over';
const ROLLED_BACK = 'carry-over case rolled back';

function migrationDirectories(): string[] {
  return readdirSync(MIGRATIONS, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .toSorted((a, b) => a.localeCompare(b));
}

function sqlOf(directory: string): string {
  return readFileSync(
    path.join(MIGRATIONS, directory, 'migration.sql'),
    'utf8',
  );
}

/** Every migration up to and including the MI schema one, in order. */
function schemaBeforeCarryOver(): string[] {
  const directories = migrationDirectories();
  const last = directories.findIndex((name) =>
    name.endsWith(`_${SCHEMA_MIGRATION}`),
  );
  if (last === -1) {
    throw new Error(`The ${SCHEMA_MIGRATION} migration is missing`);
  }
  return directories.slice(0, last + 1).map((directory) => sqlOf(directory));
}

function carryOverSql(): string {
  const directory = migrationDirectories().find((name) =>
    name.endsWith(`_${CARRY_OVER_MIGRATION}`),
  );
  if (directory === undefined) {
    throw new Error(`The ${CARRY_OVER_MIGRATION} migration is missing`);
  }
  return sqlOf(directory);
}

type Tx = Parameters<Parameters<PrismaService['$transaction']>[0]>[0];

interface Scratch {
  run(sql: string): Promise<void>;
  rows<Row>(sql: string): Promise<Row[]>;
  /** Runs the carry-over; its refusal's message, or `null` when it ran. */
  carryOver(): Promise<string | null>;
}

// A daily BOM and an order line whose standard BOM was deleted (before
// issue #94), carrying `miCode` as typed.
function orphansOf(miCode: string): string {
  return `
    INSERT INTO bom_order (id, order_number, updated_at)
    VALUES ('o-orphan', 'SO-2', '2026-01-05T08:00:00Z');
    INSERT INTO bom_order_mi_code (id, order_id, standard_bom_id, mi_code, product_id, product_name, position)
    VALUES ('ol-orphan', 'o-orphan', 'sb-deleted', '${miCode}', 'p-1', 'کابل NYY', 0);
    INSERT INTO bom (id, standard_bom_id, standard_bom_mi_code, product_name,
                     standard_length, order_number, tracking_number, registered_by,
                     created_at, updated_at)
    VALUES ('b-orphan', 'sb-deleted', '${miCode}', 'کابل NYY', 305, 'SO-2', 'T-2',
            'نیکروش', '2026-02-01T08:00:00Z', '2026-02-06T08:00:00Z');
  `;
}

describe('the manufacturing_instruction_carry_over migration', () => {
  const prisma = new PrismaService();
  const schemaSql = schemaBeforeCarryOver();
  const carryOver = carryOverSql();

  async function inScratchSchema<T>(work: (scratch: Scratch) => Promise<T>) {
    let result: { value: T } | undefined;
    const schema = `carry_over_${randomBytes(6).toString('hex')}`;
    await prisma
      .$transaction(
        async (tx: Tx) => {
          await tx.$executeRawUnsafe(`CREATE SCHEMA "${schema}"`);
          await tx.$executeRawUnsafe(`SET LOCAL search_path TO "${schema}"`);
          for (const sql of schemaSql) {
            await tx.$executeRawUnsafe(sql);
          }
          const scratch: Scratch = {
            run: async (sql) => {
              await tx.$executeRawUnsafe(sql);
            },
            rows: (sql) => tx.$queryRawUnsafe(sql),
            carryOver: async () => {
              // A refusal aborts what it ran in; the savepoint keeps the
              // case's transaction usable to read what was (not) written.
              await tx.$executeRawUnsafe('SAVEPOINT carry_over');
              try {
                await tx.$executeRawUnsafe(carryOver);
                await tx.$executeRawUnsafe('RELEASE SAVEPOINT carry_over');
                return null;
              } catch (error) {
                await tx.$executeRawUnsafe('ROLLBACK TO SAVEPOINT carry_over');
                return error instanceof Error ? error.message : String(error);
              }
            },
          };
          result = { value: await work(scratch) };
          throw new Error(ROLLED_BACK);
        },
        { timeout: 120_000, maxWait: 10_000 },
      )
      .catch((error: unknown) => {
        if (!(error instanceof Error) || error.message !== ROLLED_BACK) {
          throw error;
        }
      });
    if (result === undefined) {
      throw new Error('The carry-over case never ran');
    }
    return result.value;
  }

  // «کابل NYY» (P-1): standard BOM sb-1, MI code ۱۰۰۱ typed in Persian
  // digits, 305 long, مغزی (مس 100, قلع 5) and روکش (PVC 50), each of them
  // registered; an order SO-1 assigning it; an approved daily BOM b-1 of it.
  const LEGACY = `
    INSERT INTO product (id, name, updated_at)
    VALUES ('p-1', 'کابل NYY', '2026-01-01T08:00:00Z');
    INSERT INTO component (id, name, updated_at)
    VALUES ('c-core', 'مغزی', '2026-01-01T08:00:00Z'),
           ('c-sheath', 'روکش', '2026-01-01T08:00:00Z');
    INSERT INTO material (id, name, code, updated_at)
    VALUES ('m-cu', 'مس', 'CU', '2026-01-01T08:00:00Z'),
           ('m-sn', 'قلع', 'SN', '2026-01-01T08:00:00Z'),
           ('m-pvc', 'PVC', 'PVC', '2026-01-01T08:00:00Z');
    INSERT INTO standard_bom (id, mi_code, standard_length, active, description,
                              product_id, product_name, product_code,
                              created_at, updated_at)
    VALUES ('sb-1', '۱۰۰۱', 305, true, 'شرح', 'p-1', 'کابل NYY', 'P-1',
            '2026-01-01T08:00:00Z', '2026-01-02T08:00:00Z');
    INSERT INTO standard_bom_component (id, standard_bom_id, component_id, name, position)
    VALUES ('sbc-1', 'sb-1', 'c-core', 'مغزی', 0),
           ('sbc-2', 'sb-1', 'c-sheath', 'روکش', 1);
    INSERT INTO standard_bom_material (id, standard_bom_component_id, material_id, name, weight, position)
    VALUES ('sbm-1', 'sbc-1', 'm-cu', 'مس', 100, 0),
           ('sbm-2', 'sbc-1', 'm-sn', 'قلع', 5, 1),
           ('sbm-3', 'sbc-2', 'm-pvc', 'PVC', 50, 0);
    INSERT INTO bom_order (id, order_number, updated_at)
    VALUES ('o-1', 'SO-1', '2026-01-05T08:00:00Z');
    INSERT INTO bom_order_mi_code (id, order_id, standard_bom_id, mi_code, product_id, product_name, product_code, position)
    VALUES ('ol-1', 'o-1', 'sb-1', '1001', 'p-1', 'کابل NYY', 'P-1', 0);
    INSERT INTO bom (id, standard_bom_id, standard_bom_mi_code, product_name, product_code,
                     standard_length, order_number, tracking_number, registered_by,
                     approval_status, reviewed_by, created_at, updated_at)
    VALUES ('b-1', 'sb-1', '۱۰۰۱', 'کابل NYY', 'P-1', 305, 'SO-1', 'T-1', 'نیکروش',
            'approved', 'رضایی', '2026-02-01T08:00:00Z', '2026-02-05T08:00:00Z');
  `;

  afterAll(async () => {
    await prisma.$disconnect();
  });

  it('gives each standard BOM an MI of its own — English-digit code, length, product and recipe — keeping its weights and flag', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      const refusal = await scratch.carryOver();
      return {
        refusal,
        mis: await scratch.rows<Record<string, unknown>>(`
          SELECT mi_code, standard_length, product_id, product_name, product_code
          FROM manufacturing_instruction`),
        recipe: await scratch.rows<{ line: string }>(`
          SELECT c.position || ':' || c.component_id || ':' || c.name || '('
                 || string_agg(m.material_id || ':' || m.name, ',' ORDER BY m.position)
                 || ')' AS line
          FROM manufacturing_instruction_component c
          JOIN manufacturing_instruction_material m
            ON m.manufacturing_instruction_component_id = c.id
          GROUP BY c.id, c.position, c.component_id, c.name
          ORDER BY c.position`),
        standardBom: await scratch.rows<Record<string, unknown>>(`
          SELECT sb.active, sb.description, sb.updated_at,
                 sb.manufacturing_instruction_id = mi.id AS points_at_its_mi
          FROM standard_bom sb, manufacturing_instruction mi`),
        weights: await scratch.rows<{ weight: number }>(`
          SELECT weight FROM standard_bom_material ORDER BY id`),
      };
    });

    expect(carried.refusal).toBeNull();
    expect(carried.mis).toEqual([
      {
        mi_code: '1001',
        standard_length: 305,
        product_id: 'p-1',
        product_name: 'کابل NYY',
        product_code: 'P-1',
      },
    ]);
    expect(carried.recipe.map(({ line }) => line)).toEqual([
      '0:c-core:مغزی(m-cu:مس,m-sn:قلع)',
      '1:c-sheath:روکش(m-pvc:PVC)',
    ]);
    expect(carried.standardBom).toEqual([
      {
        active: true,
        description: 'شرح',
        updated_at: new Date('2026-01-02T08:00:00Z'),
        points_at_its_mi: true,
      },
    ]);
    expect(carried.weights.map(({ weight }) => weight)).toEqual([100, 5, 50]);
  });

  it('gives each daily BOM and order line the MI of its standard BOM, the daily BOM keeping its pin, review and updated_at', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      await scratch.carryOver();
      return {
        bom: await scratch.rows<Record<string, unknown>>(`
          SELECT b.standard_bom_id, b.approval_status, b.reviewed_by, b.updated_at,
                 b.manufacturing_instruction_id = mi.id AS made_by_its_mi
          FROM bom b, manufacturing_instruction mi`),
        orderLine: await scratch.rows<Record<string, unknown>>(`
          SELECT l.manufacturing_instruction_id = mi.id AS assigns_its_mi
          FROM bom_order_mi_code l, manufacturing_instruction mi`),
      };
    });

    expect(carried.bom).toEqual([
      {
        standard_bom_id: 'sb-1',
        approval_status: 'approved',
        reviewed_by: 'رضایی',
        updated_at: new Date('2026-02-05T08:00:00Z'),
        made_by_its_mi: true,
      },
    ]);
    expect(carried.orderLine).toEqual([{ assigns_its_mi: true }]);
  });

  it('attaches a daily BOM and an order line whose standard BOM is gone by their MI code, compared in English digits, pinning the daily BOM', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      await scratch.run(orphansOf('1001'));
      const refusal = await scratch.carryOver();
      return {
        refusal,
        orphan: await scratch.rows<Record<string, unknown>>(`
          SELECT b.standard_bom_id, b.updated_at,
                 b.manufacturing_instruction_id = mi.id AS made_by_the_mi
          FROM bom b, manufacturing_instruction mi
          WHERE b.id = 'b-orphan'`),
        orderLine: await scratch.rows<Record<string, unknown>>(`
          SELECT l.manufacturing_instruction_id = mi.id AS assigns_the_mi
          FROM bom_order_mi_code l, manufacturing_instruction mi
          WHERE l.id = 'ol-orphan'`),
      };
    });

    expect(carried.refusal).toBeNull();
    expect(carried.orphan).toEqual([
      {
        standard_bom_id: 'sb-1',
        updated_at: new Date('2026-02-06T08:00:00Z'),
        made_by_the_mi: true,
      },
    ]);
    expect(carried.orderLine).toEqual([{ assigns_the_mi: true }]);
  });

  it('stops, naming them, at daily BOMs whose MI code no standard BOM carries — writing nothing', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      await scratch.run(orphansOf('9999'));
      const refusal = await scratch.carryOver();
      return {
        refusal,
        mis: await scratch.rows<{ count: bigint }>(
          'SELECT count(*) FROM manufacturing_instruction',
        ),
      };
    });

    expect(carried.refusal).toContain(
      'Daily BOMs whose MI code no standard BOM carries',
    );
    expect(carried.refusal).toContain(
      'daily BOM b-orphan (order SO-2, MI code 9999)',
    );
    expect(carried.mis).toEqual([{ count: 0n }]);
  });

  it('stops, naming them, at two MI codes equal only in English digits — writing nothing', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      await scratch.run(`
        INSERT INTO standard_bom (id, mi_code, standard_length, active, product_id, product_name, updated_at)
        VALUES ('sb-2', '1001', 500, false, 'p-1', 'کابل NYY', '2026-01-03T08:00:00Z')`);
      const refusal = await scratch.carryOver();
      return {
        refusal,
        mis: await scratch.rows<{ count: bigint }>(
          'SELECT count(*) FROM manufacturing_instruction',
        ),
      };
    });

    expect(carried.refusal).toContain(
      'MI codes equal after digit normalisation',
    );
    expect(carried.refusal).toContain('۱۰۰۱ (standard BOM sb-1)');
    expect(carried.refusal).toContain('1001 (standard BOM sb-2)');
    expect(carried.mis).toEqual([{ count: 0n }]);
  });

  // Review: the cleanup's unique (order_id, manufacturing_instruction_id)
  // would otherwise fail on it, unnamed.
  it('stops, naming them, at orders that would assign one MI twice — writing nothing', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      // A second line of SO-1 whose standard BOM is gone, its MI code
      // sb-1's in Persian digits.
      await scratch.run(`
        INSERT INTO bom_order_mi_code (id, order_id, standard_bom_id, mi_code, product_id, product_name, position)
        VALUES ('ol-twice', 'o-1', 'sb-deleted', '۱۰۰۱', 'p-1', 'کابل NYY', 1)`);
      const refusal = await scratch.carryOver();
      return {
        refusal,
        mis: await scratch.rows<{ count: bigint }>(
          'SELECT count(*) FROM manufacturing_instruction',
        ),
      };
    });

    expect(carried.refusal).toContain('Orders that would assign one MI twice');
    expect(carried.refusal).toContain('order SO-1 (MI codes 1001, ۱۰۰۱)');
    expect(carried.mis).toEqual([{ count: 0n }]);
  });

  // Review: from before issue #94, a standard BOM may name a product,
  // component or material since deleted; its MI would name nothing.
  it('stops, naming them, at standard BOMs whose product, component or material is gone — writing nothing', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      await scratch.run(`
        DELETE FROM product WHERE id = 'p-1';
        DELETE FROM component WHERE id = 'c-sheath';
        DELETE FROM material WHERE id = 'm-sn'`);
      const refusal = await scratch.carryOver();
      return {
        refusal,
        mis: await scratch.rows<{ count: bigint }>(
          'SELECT count(*) FROM manufacturing_instruction',
        ),
      };
    });

    expect(carried.refusal).toContain(
      'Standard BOMs whose product, component or material is gone',
    );
    expect(carried.refusal).toContain(
      'standard BOM sb-1 (MI code ۱۰۰۱): component c-sheath, material m-sn, product p-1',
    );
    expect(carried.mis).toEqual([{ count: 0n }]);
  });

  it('changes nothing the second time', async () => {
    const carried = await inScratchSchema(async (scratch) => {
      await scratch.run(LEGACY);
      await scratch.carryOver();
      const snapshot = () =>
        scratch.rows<Record<string, unknown>>(`
          SELECT (SELECT json_agg(mi ORDER BY mi.id) FROM manufacturing_instruction mi) AS mis,
                 (SELECT json_agg(c ORDER BY c.id) FROM manufacturing_instruction_component c) AS components,
                 (SELECT json_agg(b.manufacturing_instruction_id) FROM bom b) AS boms,
                 (SELECT json_agg(sb.manufacturing_instruction_id) FROM standard_bom sb) AS standard_boms`);
      const first = await snapshot();
      const refusal = await scratch.carryOver();
      return { refusal, first, second: await snapshot() };
    });

    expect(carried.refusal).toBeNull();
    expect(carried.second).toEqual(carried.first);
  });
});
