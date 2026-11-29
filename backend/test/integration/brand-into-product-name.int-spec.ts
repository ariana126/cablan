import { randomUUID } from 'node:crypto';

import { PrismaModule, PrismaService } from '@framework/infrastructure';
import { ConfigModule } from '@nestjs/config';
import { Test, TestingModule } from '@nestjs/testing';
import { brandBackfillSql } from '@products/infrastructure/testing/brand-backfill';

// The `brand_into_product_name` data migration (issue #142): it seeds
// products with standard BOMs stored before the carry-over — each with a
// `legacy_brand` — re-runs the migration's SQL (one idempotent `DO` block,
// read from the migration file as the test stack's endpoint reads it) and
// checks what it made of them: the brand at the end of the product's name,
// a product split per brand with TMP-B<n> codes and a copy of the
// composition, a star where the rules settle nothing, and every snapshot of
// the standard BOMs rewritten. Each case deletes its own rows.

/** An instant `minute` past the hour, for registration order. */
function at(minute: number): Date {
  return new Date(`2020-01-01T00:${String(minute).padStart(2, '0')}:00.000Z`);
}

describe('the brand carry-over into product names', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let folderIds: string[] = [];
  let namePrefixes: string[] = [];
  let standardBomIds: string[] = [];
  let bomIds: string[] = [];
  let orderIds: string[] = [];

  /** A unique product name; every product named after it is cleaned up. */
  function freshName(): string {
    const name = `کابل ${randomUUID()}`;
    namePrefixes.push(name);
    return name;
  }

  async function folder(name: string): Promise<{ id: string; code: string }> {
    const code = `F-${randomUUID()}`;
    const row = await prisma.productFolder.create({ data: { name, code } });
    folderIds.push(row.id);
    return { id: row.id, code };
  }

  /** A product in the tree, with one component of one material. */
  async function product(
    name: string,
    placement: { folder?: { id: string; code: string }; minute?: number } = {},
  ) {
    const code = `P-${randomUUID()}`;
    const row = await prisma.product.create({
      data: {
        name,
        code,
        folderId: placement.folder?.id ?? null,
        fullName:
          placement.folder === undefined
            ? name
            : `${await folderFullName(placement.folder.id)} ${name}`,
        fullCode:
          placement.folder === undefined
            ? code
            : `${placement.folder.code}/${code}`,
        createdAt: at(placement.minute ?? 0),
        components: {
          create: [
            {
              componentId: 'component-core',
              name: 'مغزی',
              position: 0,
              materials: {
                create: [
                  { materialId: 'material-copper', name: 'مسی', position: 0 },
                  { materialId: 'material-tin', name: 'قلع', position: 1 },
                ],
              },
            },
            {
              componentId: 'component-sheath',
              name: 'روکش',
              position: 1,
              materials: {
                create: [
                  { materialId: 'material-pvc', name: 'PVC', position: 0 },
                ],
              },
            },
          ],
        },
      },
    });
    return row;
  }

  async function folderFullName(folderId: string): Promise<string> {
    const row = await prisma.productFolder.findUniqueOrThrow({
      where: { id: folderId },
    });
    return row.name;
  }

  /** A standard BOM as stored before the carry-over, `minute` past the hour. */
  async function legacyStandardBom(
    productRow: {
      id: string;
      fullName: string | null;
      fullCode: string | null;
    },
    brand: string | null,
    minute: number,
  ) {
    const row = await prisma.manufacturingInstruction.create({
      data: {
        miCode: `MI-${randomUUID()}`,
        legacyBrand: brand,
        standardLength: 305,
        active: true,
        productId: productRow.id,
        productName: productRow.fullName ?? '',
        productCode: productRow.fullCode,
        createdAt: at(minute),
      },
    });
    standardBomIds.push(row.id);
    return row;
  }

  async function dailyBom(standardBom: {
    id: string;
    miCode: string;
    productName: string;
    productCode: string | null;
  }) {
    const row = await prisma.bom.create({
      data: {
        standardBomId: standardBom.id,
        standardBomMiCode: standardBom.miCode,
        productName: standardBom.productName,
        productCode: standardBom.productCode,
        standardLength: 305,
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        approvalStatus: 'approved',
        reviewedBy: 'مصطفی',
        managementNote: 'بدون ویرایش',
      },
    });
    bomIds.push(row.id);
    return row;
  }

  async function orderOf(
    ...standardBoms: {
      id: string;
      miCode: string;
      productId: string;
      productName: string;
      productCode: string | null;
    }[]
  ) {
    const row = await prisma.order.create({
      data: {
        orderNumber: `ORD-${randomUUID()}`,
        miCodes: {
          create: standardBoms.map((standardBom, position) => ({
            standardBomId: standardBom.id,
            miCode: standardBom.miCode,
            productId: standardBom.productId,
            productName: standardBom.productName,
            productCode: standardBom.productCode,
            position,
          })),
        },
      },
    });
    orderIds.push(row.id);
    return row;
  }

  async function backfill(): Promise<void> {
    await prisma.$executeRawUnsafe(brandBackfillSql());
  }

  async function highestTmpB(): Promise<number> {
    const rows = await prisma.product.findMany({
      where: { code: { startsWith: 'TMP-B' } },
      select: { code: true },
    });
    return Math.max(
      0,
      ...rows
        .map(({ code }) => /^TMP-B(\d+)$/.exec(code ?? '')?.[1])
        .filter((digits): digits is string => digits !== undefined)
        .map(Number),
    );
  }

  async function productNamed(name: string) {
    return prisma.product.findFirstOrThrow({
      where: { name },
      include: {
        components: {
          orderBy: { position: 'asc' },
          include: { materials: { orderBy: { position: 'asc' } } },
        },
      },
    });
  }

  async function standardBomRow(id: string) {
    return prisma.manufacturingInstruction.findUniqueOrThrow({
      where: { id },
      select: {
        productId: true,
        productName: true,
        productCode: true,
        legacyBrand: true,
      },
    });
  }

  async function productNameOf(standardBomId: string): Promise<string> {
    const row = await standardBomRow(standardBomId);
    return row.productName;
  }

  async function codeOf(productName: string): Promise<string | null> {
    const row = await productNamed(productName);
    return row.code;
  }

  function compositionOf(row: Awaited<ReturnType<typeof productNamed>>) {
    return row.components.map((component) => ({
      componentId: component.componentId,
      name: component.name,
      position: component.position,
      materials: component.materials.map((material) => ({
        materialId: material.materialId,
        name: material.name,
        position: material.position,
      })),
    }));
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        PrismaModule,
      ],
    }).compile();
    prisma = moduleRef.get(PrismaService);
    // Legacy-branded standard BOMs other suites left behind would be carried
    // over here too; settle them first, so each case counts from a quiet
    // database.
    await backfill();
  });

  afterEach(async () => {
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.manufacturingInstruction.deleteMany({
      where: { id: { in: standardBomIds } },
    });
    for (const prefix of namePrefixes) {
      await prisma.product.deleteMany({
        where: { name: { startsWith: prefix } },
      });
    }
    // Deepest first: a folder is never deleted while another sits below it.
    for (const id of folderIds.toReversed()) {
      await prisma.productFolder.delete({ where: { id } });
    }
    folderIds = [];
    namePrefixes = [];
    standardBomIds = [];
    bomIds = [];
    orderIds = [];
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  it("puts a single brand at the end of the product's name, keeping its id, code and folder", async () => {
    const name = freshName();
    const net = await folder(`شبکه ${randomUUID()}`);
    const p = await product(name, { folder: net });
    const first = await legacyStandardBom(p, 'legrand', 1);
    // Trimmed before grouping: « legrand » is «legrand».
    const second = await legacyStandardBom(p, ' legrand ', 2);

    await backfill();

    const renamed = await prisma.product.findUniqueOrThrow({
      where: { id: p.id },
    });
    expect(renamed).toMatchObject({
      name: `${name} legrand`,
      code: p.code,
      folderId: net.id,
      fullName: `${await folderFullName(net.id)} ${name} legrand`,
      fullCode: p.fullCode,
    });
    for (const standardBom of [first, second]) {
      expect(await standardBomRow(standardBom.id)).toEqual({
        productId: p.id,
        productName: renamed.fullName,
        productCode: renamed.fullCode,
        legacyBrand: null,
      });
    }
  });

  it('splits a product with two brands into one product per brand, each with a TMP-B code and the same composition', async () => {
    const name = freshName();
    const net = await folder(`شبکه ${randomUUID()}`);
    const p = await product(name, { folder: net });
    const legrand = await legacyStandardBom(p, 'legrand', 1);
    const lanmark = await legacyStandardBom(p, 'lanmark', 2);
    const before = await highestTmpB();

    await backfill();

    const netName = await folderFullName(net.id);
    const first = await productNamed(`${name} legrand`);
    const second = await productNamed(`${name} lanmark`);
    expect(first).toMatchObject({
      id: p.id,
      code: `TMP-B${before + 1}`,
      folderId: net.id,
      fullName: `${netName} ${name} legrand`,
      fullCode: `${net.code}/TMP-B${before + 1}`,
    });
    expect(second).toMatchObject({
      code: `TMP-B${before + 2}`,
      folderId: net.id,
      fullName: `${netName} ${name} lanmark`,
      fullCode: `${net.code}/TMP-B${before + 2}`,
    });
    expect(second.id).not.toBe(p.id);
    expect(compositionOf(second)).toEqual(compositionOf(first));
    expect(compositionOf(first)).toEqual([
      {
        componentId: 'component-core',
        name: 'مغزی',
        position: 0,
        materials: [
          { materialId: 'material-copper', name: 'مسی', position: 0 },
          { materialId: 'material-tin', name: 'قلع', position: 1 },
        ],
      },
      {
        componentId: 'component-sheath',
        name: 'روکش',
        position: 1,
        materials: [{ materialId: 'material-pvc', name: 'PVC', position: 0 }],
      },
    ]);
    expect(await standardBomRow(legrand.id)).toEqual({
      productId: p.id,
      productName: first.fullName,
      productCode: first.fullCode,
      legacyBrand: null,
    });
    expect(await standardBomRow(lanmark.id)).toEqual({
      productId: second.id,
      productName: second.fullName,
      productCode: second.fullCode,
      legacyBrand: null,
    });
    expect(await prisma.product.count({ where: { name } })).toBe(0);
  });

  it('numbers TMP-B codes in product registration order, then brand order', async () => {
    const earlier = freshName();
    const later = freshName();
    const second = await product(later, { minute: 2 });
    const first = await product(earlier, { minute: 1 });
    await legacyStandardBom(second, 'b', 3);
    await legacyStandardBom(second, 'a', 4);
    await legacyStandardBom(first, 'b', 6);
    await legacyStandardBom(first, 'a', 5);
    const before = await highestTmpB();

    await backfill();

    expect(
      await Promise.all(
        [`${earlier} a`, `${earlier} b`, `${later} b`, `${later} a`].map(
          (productName) => codeOf(productName),
        ),
      ),
    ).toEqual([1, 2, 3, 4].map((n) => `TMP-B${before + n}`));
  });

  // JavaScript's trim(), which the old `Brand` and `TreeNodeName` apply,
  // strips every Unicode whitespace — a no-break space a Persian keyboard
  // types included — so the carry-over trims the same way.
  it("trims brands and the product's name as JavaScript does, so a brand padded with no-break spaces joins the plain one", async () => {
    const name = freshName();
    const p = await product(`${name}\u00A0`);
    const plain = await legacyStandardBom(p, 'legrand', 1);
    const padded = await legacyStandardBom(p, '\u00A0legrand\u3000\u2009', 2);

    await backfill();

    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: p.id } }),
    ).toMatchObject({
      name: `${name} legrand`,
      code: p.code,
      fullName: `${name} legrand`,
    });
    expect(await productNameOf(plain.id)).toBe(`${name} legrand`);
    expect(await productNameOf(padded.id)).toBe(`${name} legrand`);
  });

  it('takes a brand of nothing but white space for no brand, leaving the product as it is', async () => {
    const name = freshName();
    const p = await product(name);
    const blank = await legacyStandardBom(p, '\u00A0 \u3000', 1);

    await backfill();

    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: p.id } }),
    ).toEqual(p);
    expect(await standardBomRow(blank.id)).toEqual({
      productId: p.id,
      productName: p.fullName,
      productCode: p.fullCode,
      legacyBrand: null,
    });
  });

  it('stars both brands that differ only in case', async () => {
    const name = freshName();
    const p = await product(name);
    const lower = await legacyStandardBom(p, 'legrand', 1);
    const upper = await legacyStandardBom(p, 'LEGRAND', 2);

    await backfill();

    expect(await productNameOf(lower.id)).toBe(`${name} legrand *`);
    expect(await productNameOf(upper.id)).toBe(`${name} LEGRAND *`);
  });

  it('stars a new name another product or folder under the same parent holds, again until it is free, leaving that record unchanged', async () => {
    const name = freshName();
    const taken = await product(`${name} پارس`);
    const alsoTaken = await product(`${name} پارس *`);
    const p = await product(name);
    const pars = await legacyStandardBom(p, 'پارس', 1);
    // A folder at the root holds «X سوم آلفا»; a folder elsewhere holds
    // «X دوم آلفا», which counts for nothing at the root.
    await folder(`${name} سوم آلفا`);
    const elsewhere = await folder(`${name} پوشه`);
    const nested = await prisma.productFolder.create({
      data: {
        name: `${name} دوم آلفا`,
        code: `F-${randomUUID()}`,
        parentId: elsewhere.id,
      },
    });
    folderIds.push(nested.id);
    const q = await product(`${name} دوم`);
    const alpha = await legacyStandardBom(q, 'آلفا', 2);
    const r = await product(`${name} سوم`);
    const clashing = await legacyStandardBom(r, 'آلفا', 3);

    await backfill();

    expect(await productNameOf(pars.id)).toBe(`${name} پارس * *`);
    expect(await productNameOf(alpha.id)).toBe(`${name} دوم آلفا`);
    expect(await productNameOf(clashing.id)).toBe(`${name} سوم آلفا *`);
    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: taken.id } }),
    ).toEqual(taken);
    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: alsoTaken.id } }),
    ).toEqual(alsoTaken);
  });

  it("rewrites the daily BOMs' and orders' snapshots of each standard BOM, touching nothing else of them", async () => {
    const name = freshName();
    const p = await product(name);
    const legrand = await legacyStandardBom(p, 'legrand', 1);
    const lanmark = await legacyStandardBom(p, 'lanmark', 2);
    const onLegrand = await dailyBom(legrand);
    const onLanmark = await dailyBom(lanmark);
    const order = await orderOf(legrand, lanmark);

    await backfill();

    const first = await productNamed(`${name} legrand`);
    const second = await productNamed(`${name} lanmark`);
    expect(
      await prisma.bom.findUniqueOrThrow({ where: { id: onLegrand.id } }),
    ).toEqual({
      ...onLegrand,
      productName: first.fullName,
      productCode: first.fullCode,
    });
    expect(
      await prisma.bom.findUniqueOrThrow({ where: { id: onLanmark.id } }),
    ).toEqual({
      ...onLanmark,
      productName: second.fullName,
      productCode: second.fullCode,
    });
    expect(
      await prisma.orderMiCode.findMany({
        where: { orderId: order.id },
        orderBy: { position: 'asc' },
        select: {
          standardBomId: true,
          miCode: true,
          productId: true,
          productName: true,
          productCode: true,
        },
      }),
    ).toEqual([
      {
        standardBomId: legrand.id,
        miCode: legrand.miCode,
        productId: first.id,
        productName: first.fullName,
        productCode: first.fullCode,
      },
      {
        standardBomId: lanmark.id,
        miCode: lanmark.miCode,
        productId: second.id,
        productName: second.fullName,
        productCode: second.fullCode,
      },
    ]);
  });

  it('leaves a product without legacy-branded standard BOMs unchanged', async () => {
    const name = freshName();
    const bare = await product(name);
    const current = await product(`${name} جاری`);
    const standardBom = await legacyStandardBom(current, null, 1);

    await backfill();

    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: bare.id } }),
    ).toEqual(bare);
    expect(
      await prisma.product.findUniqueOrThrow({ where: { id: current.id } }),
    ).toEqual(current);
    expect(await standardBomRow(standardBom.id)).toEqual({
      productId: current.id,
      productName: current.fullName,
      productCode: current.fullCode,
      legacyBrand: null,
    });
  });

  it('changes nothing the second time', async () => {
    const name = freshName();
    const p = await product(name);
    await legacyStandardBom(p, 'legrand', 1);
    await legacyStandardBom(p, 'lanmark', 2);
    await backfill();
    const once = await prisma.product.findMany({
      where: { name: { startsWith: name } },
      orderBy: { id: 'asc' },
    });

    await backfill();

    expect(
      await prisma.product.findMany({
        where: { name: { startsWith: name } },
        orderBy: { id: 'asc' },
      }),
    ).toEqual(once);
    expect(once).toHaveLength(2);
  });
});
