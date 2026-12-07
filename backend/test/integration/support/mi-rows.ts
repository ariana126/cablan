import { randomUUID } from 'node:crypto';

import { PrismaService } from '@framework/infrastructure';

/**
 * Rows written straight into the manufacturing-information tables (ADR 0011)
 * for the cases whose precondition is "an MI with a standard BOM and some
 * daily BOMs" rather than the registration itself. Plain Prisma, no
 * aggregate, no event, no audit entry; `removeMiRows` deletes them
 * dependents first.
 */

export interface MiLine {
  readonly componentId: string;
  readonly name: string;
  readonly materials: readonly { materialId: string; name: string }[];
}

export interface MiRow {
  readonly id: string;
  readonly miCode: string;
  readonly standardLength: number;
  readonly productId: string;
  readonly productName: string;
  readonly productCode: string | null;
  readonly components: readonly MiLine[];
}

/** One component «مغزی» of one material «مس», under fresh ids. */
export function oneLine(): MiLine[] {
  return [
    {
      componentId: randomUUID(),
      name: 'مغزی',
      materials: [{ materialId: randomUUID(), name: 'مس' }],
    },
  ];
}

export async function seedMi(
  prisma: PrismaService,
  given: Partial<MiRow> = {},
): Promise<MiRow> {
  const row = {
    miCode: given.miCode ?? `MI-${randomUUID()}`,
    standardLength: given.standardLength ?? 305,
    productId: given.productId ?? randomUUID(),
    productName: given.productName ?? `کابل ${randomUUID()}`,
    productCode: given.productCode ?? null,
    components: given.components ?? oneLine(),
  };
  const created = await prisma.manufacturingInstruction.create({
    data: {
      miCode: row.miCode,
      standardLength: row.standardLength,
      productId: row.productId,
      productName: row.productName,
      productCode: row.productCode,
      components: {
        create: row.components.map((component, position) => ({
          componentId: component.componentId,
          name: component.name,
          position,
          materials: {
            create: component.materials.map((material, at) => ({
              materialId: material.materialId,
              name: material.name,
              position: at,
            })),
          },
        })),
      },
    },
  });
  return { ...row, id: created.id };
}

/** A standard BOM weighing each of `mi`'s lines `grams`, registered at `createdAt`. */
export async function seedStandardBom(
  prisma: PrismaService,
  mi: MiRow,
  given: { grams?: number; active?: boolean; createdAt?: Date } = {},
): Promise<{ id: string }> {
  return prisma.standardBom.create({
    data: {
      manufacturingInstructionId: mi.id,
      active: given.active ?? true,
      ...(given.createdAt === undefined ? {} : { createdAt: given.createdAt }),
      components: {
        create: mi.components.map((component, position) => ({
          componentId: component.componentId,
          name: component.name,
          position,
          materials: {
            create: component.materials.map((material, at) => ({
              materialId: material.materialId,
              name: material.name,
              weight: given.grams ?? 10,
              position: at,
            })),
          },
        })),
      },
    },
    select: { id: true },
  });
}

/**
 * The columns a daily BOM made by `mi` takes from it, pinned to
 * `standardBomId` (`null`: waiting for a standard BOM) — to spread into a
 * `prisma.bom.create`'s `data`, beside the order, tracking number and
 * composition the case gives.
 */
export function madeBy(mi: MiRow, standardBomId: string | null) {
  return {
    manufacturingInstructionId: mi.id,
    standardBomId,
    miCode: mi.miCode,
    productName: mi.productName,
    productCode: mi.productCode,
    standardLength: mi.standardLength,
  };
}

/** Deletes the MIs and everything made by them: daily BOMs, order lines, standard BOMs. */
export async function removeMiRows(
  prisma: PrismaService,
  miIds: readonly string[],
): Promise<void> {
  if (miIds.length === 0) {
    return;
  }
  const where = { manufacturingInstructionId: { in: [...miIds] } };
  await prisma.bom.deleteMany({
    where: { resampledFromId: { not: null }, ...where },
  });
  await prisma.bom.deleteMany({ where });
  await prisma.orderMiCode.deleteMany({ where });
  await prisma.standardBom.deleteMany({ where });
  await prisma.manufacturingInstruction.deleteMany({
    where: { id: { in: [...miIds] } },
  });
}
