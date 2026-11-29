import { randomUUID } from 'node:crypto';

import { PrismaModule, PrismaService } from '@framework/infrastructure';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { productTreeBackfillSql } from '@products/infrastructure/testing/product-tree-backfill';

import { productRowAtRoot } from './support/product-tree-rows';

// The `product_tree_backfill` data migration (R16): it seeds products stored
// before the product tree — no code, no full name, duplicate names allowed —
// re-runs the migration's SQL (one idempotent `DO` block, read from the
// migration file as the test stack's endpoint reads it) and checks what it
// gave them: the root, TMP-<n> codes in registration order continuing after
// the highest taken, " (k)" on a duplicate name skipping a suffix already
// held, and their standard and daily BOMs' snapshots. Each case deletes its
// own rows.

describe('the product tree backfill', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let productIds: string[] = [];
  let standardBomIds: string[] = [];
  let bomIds: string[] = [];

  /** A product stored before the tree, registered at `minute` past the hour. */
  async function legacy(name: string, minute: number): Promise<string> {
    const row = await prisma.product.create({
      data: {
        name,
        createdAt: new Date(
          `2020-01-01T00:${String(minute).padStart(2, '0')}:00.000Z`,
        ),
      },
    });
    productIds.push(row.id);
    return row.id;
  }

  async function backfill(): Promise<void> {
    await prisma.$executeRawUnsafe(productTreeBackfillSql());
  }

  async function highestTmp(): Promise<number> {
    const rows = await prisma.product.findMany({
      where: { code: { startsWith: 'TMP-' } },
      select: { code: true },
    });
    return Math.max(
      0,
      ...rows
        .map(({ code }) => /^TMP-(\d+)$/.exec(code ?? '')?.[1])
        .filter((digits): digits is string => digits !== undefined)
        .map(Number),
    );
  }

  async function rowsOf(...ids: string[]) {
    const rows = await prisma.product.findMany({
      where: { id: { in: ids } },
      select: {
        id: true,
        name: true,
        code: true,
        folderId: true,
        fullName: true,
        fullCode: true,
      },
    });
    return ids.map((id) => rows.find((row) => row.id === id));
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
      ],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    // Products other suites left without a code would take TMP numbers here
    // too; carry them over first, so each case counts from a settled tree.
    await backfill();
  });

  afterEach(async () => {
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await prisma.manufacturingInstruction.deleteMany({
      where: { id: { in: standardBomIds } },
    });
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    productIds = [];
    standardBomIds = [];
    bomIds = [];
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  // Review Focus 5.
  it('turns «X», «X», «X (2)» into «X», «X (3)», «X (2)» at the root, coded TMP-n in registration order', async () => {
    const x = `کابل ${randomUUID()}`;
    const before = await highestTmp();
    const first = await legacy(x, 1);
    const second = await legacy(x, 2);
    const third = await legacy(`${x} (2)`, 3);

    await backfill();

    expect(await rowsOf(first, second, third)).toEqual([
      {
        id: first,
        name: x,
        code: `TMP-${before + 1}`,
        folderId: null,
        fullName: x,
        fullCode: `TMP-${before + 1}`,
      },
      {
        id: second,
        name: `${x} (3)`,
        code: `TMP-${before + 2}`,
        folderId: null,
        fullName: `${x} (3)`,
        fullCode: `TMP-${before + 2}`,
      },
      {
        id: third,
        name: `${x} (2)`,
        code: `TMP-${before + 3}`,
        folderId: null,
        fullName: `${x} (2)`,
        fullCode: `TMP-${before + 3}`,
      },
    ]);
  });

  it('suffixes a name a product already in the tree holds', async () => {
    const y = `کابل ${randomUUID()}`;
    const carried = await prisma.product.create({
      data: productRowAtRoot(y),
    });
    productIds.push(carried.id);
    const waiting = await legacy(y, 4);

    await backfill();

    const [row] = await rowsOf(waiting);
    expect(row).toMatchObject({ name: `${y} (2)` });
  });

  // A product's name is trimmed now (`ProductName`), so the carry-over
  // compares, suffixes and stores names trimmed: «X» and «X » are one name.
  it('trims names before comparing and suffixing, and stores them trimmed', async () => {
    const x = `کابل ${randomUUID()}`;
    const plain = await legacy(x, 8);
    const padded = await legacy(` ${x}  `, 9);

    await backfill();

    expect(await rowsOf(plain, padded)).toEqual([
      expect.objectContaining({ name: x, fullName: x }),
      expect.objectContaining({ name: `${x} (2)`, fullName: `${x} (2)` }),
    ]);
  });

  it('changes nothing the second time', async () => {
    const z = `کابل ${randomUUID()}`;
    const one = await legacy(z, 5);
    const two = await legacy(z, 6);
    await backfill();
    const once = await rowsOf(one, two);

    await backfill();

    expect(await rowsOf(one, two)).toEqual(once);
  });

  it("gives a legacy product's standard and daily BOMs its name and new code", async () => {
    const name = `کابل NYY ${randomUUID()}`;
    const before = await highestTmp();
    const productId = await legacy(name, 7);
    const standardBom = await prisma.manufacturingInstruction.create({
      data: {
        miCode: `MI-${randomUUID()}`,
        brand: 'Legrand',
        standardLength: 305,
        active: true,
        productId,
        productName: name,
      },
    });
    standardBomIds.push(standardBom.id);
    const bom = await prisma.bom.create({
      data: {
        standardBomId: standardBom.id,
        standardBomMiCode: standardBom.miCode,
        brand: 'Legrand',
        productName: name,
        standardLength: 305,
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
      },
    });
    bomIds.push(bom.id);

    await backfill();

    const code = `TMP-${before + 1}`;
    expect(
      await prisma.manufacturingInstruction.findUniqueOrThrow({
        where: { id: standardBom.id },
        select: { productName: true, productCode: true },
      }),
    ).toEqual({ productName: name, productCode: code });
    expect(
      await prisma.bom.findUniqueOrThrow({
        where: { id: bom.id },
        select: { productName: true, productCode: true, updatedAt: true },
      }),
    ).toEqual({
      productName: name,
      productCode: code,
      updatedAt: bom.updatedAt,
    });
  });
});
