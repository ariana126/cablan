import { PrismaService } from '@framework/infrastructure';
import {
  StandardBomExportRecord,
  StandardBomFilterOptionsRecord,
  StandardBomReportCriteria,
  StandardBomReportFilters,
  StandardBomReportItemRecord,
  StandardBomReportRepository,
  StandardBomReportSearchResult,
} from '@manufacturing-instructions/application/service/standard-bom-report.repository';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { currentStandardBomIdsOf } from './current-standard-boms';

// The read-side counterpart to `PrismaStandardBomRepository`: queries the
// `standard_bom`/`standard_bom_component` tables directly for a projected,
// paginated, filtered shape instead of loading every StandardBom aggregate
// (with its full composition) and slicing it in memory — the same reason
// `PrismaBomReportRepository` earns its own port in `boms/`. See
// `src/modules/manufacturing-instructions/CLAUDE.md` and
// `src/modules/boms/CLAUDE.md`.
//
// Every method here bypasses `StandardBomMapper`/`StandardBom.fromPersistence()`
// entirely: the shapes returned are plain records for the application layer's
// read models to map, never the domain aggregate. A standard BOM's MI code,
// standard length and product are its MI's (ADR 0011), joined in.
// Components and materials in the order the standard BOM defines them (its
// `position` columns) — the order the per-BOM export columns rely on.
const ORDERED_COMPOSITION = {
  manufacturingInstruction: true,
  components: {
    orderBy: { position: 'asc' },
    include: { materials: { orderBy: { position: 'asc' } } },
  },
} as const;

// By MI code, then in registration order («به ترتیب ثبت») — its MI's current
// one last. The report and the export alike.
function byMiCodeInRegistrationOrder(
  direction: Prisma.SortOrder,
): Prisma.StandardBomOrderByWithRelationInput[] {
  return [
    { manufacturingInstruction: { miCode: direction } },
    { createdAt: direction },
    { registrationSequence: direction },
  ];
}

const BY_MI_CODE_IN_REGISTRATION_ORDER = byMiCodeInRegistrationOrder('asc');

@Injectable()
export class PrismaStandardBomReportRepository implements StandardBomReportRepository {
  constructor(private readonly prisma: PrismaService) {}

  async search(
    criteria: StandardBomReportCriteria,
  ): Promise<StandardBomReportSearchResult> {
    const where = toWhereInput(criteria.filters);
    const skip = (criteria.page - 1) * criteria.pageSize;
    const direction = criteria.sortDir === 'desc' ? 'desc' : 'asc';
    const orderBy: Prisma.StandardBomOrderByWithRelationInput[] =
      criteria.sortBy === 'productName'
        ? [
            // Descending is ascending reversed, ties included.
            { manufacturingInstruction: { productName: direction } },
            ...byMiCodeInRegistrationOrder(direction),
          ]
        : BY_MI_CODE_IN_REGISTRATION_ORDER;

    const [records, total] = await Promise.all([
      this.prisma.standardBom.findMany({
        where,
        orderBy,
        skip,
        take: criteria.pageSize,
        select: {
          id: true,
          active: true,
          createdAt: true,
          manufacturingInstructionId: true,
          manufacturingInstruction: {
            select: { miCode: true, productName: true },
          },
        },
      }),
      this.prisma.standardBom.count({ where }),
    ]);
    const current = await currentStandardBomIdsOf(this.prisma, [
      ...new Set(records.map((record) => record.manufacturingInstructionId)),
    ]);

    const items: StandardBomReportItemRecord[] = records.map((record) => ({
      id: record.id,
      miCode: record.manufacturingInstruction.miCode,
      productName: record.manufacturingInstruction.productName,
      active: record.active,
      manufacturingInstructionId: record.manufacturingInstructionId,
      registeredAt: record.createdAt,
      isCurrent: current.get(record.manufacturingInstructionId) === record.id,
    }));

    return { items, total };
  }

  async filterOptions(): Promise<StandardBomFilterOptionsRecord> {
    const [mis, components, actives] = await Promise.all([
      this.prisma.manufacturingInstruction.findMany({
        where: { standardBoms: { some: {} } },
        select: { miCode: true, productName: true },
        orderBy: { miCode: 'asc' },
      }),
      this.prisma.standardBomComponent.findMany({
        distinct: ['name'],
        select: { name: true },
      }),
      this.prisma.standardBom.findMany({
        distinct: ['active'],
        select: { active: true },
      }),
    ]);

    return {
      productNames: [...new Set(mis.map((mi) => mi.productName))],
      componentNames: components.map((record) => record.name),
      activeStatuses: actives
        .map((record) => record.active)
        .toSorted((a, b) => {
          if (a === b) return 0;
          return a ? 1 : -1;
        }),
      miCodes: mis.map((mi) => mi.miCode),
    };
  }

  // The export set ("خروجی اکسل آنالیز های استاندارد"): every standard BOM
  // matching `filters`, unpaginated, with its full composition included —
  // reusing the same `toWhereInput()` translation `search()` uses, so the
  // filtered set exported here is always the same set `search()` would page
  // through. Mirrors `PrismaBomReportRepository.exportRecords()` in `boms/`.
  async exportRecords(
    filters: StandardBomReportFilters,
  ): Promise<StandardBomExportRecord[]> {
    const records = await this.prisma.standardBom.findMany({
      where: toWhereInput(filters),
      orderBy: BY_MI_CODE_IN_REGISTRATION_ORDER,
      include: ORDERED_COMPOSITION,
    });
    const current = await currentStandardBomIdsOf(this.prisma, [
      ...new Set(records.map((record) => record.manufacturingInstructionId)),
    ]);

    return records.map((record) =>
      toExportRecord(
        record,
        current.get(record.manufacturingInstructionId) === record.id,
      ),
    );
  }
}

// The full row shape `standardBom.findMany` returns once its MI and
// `components`/`materials` are included — pulled out as its own type so
// `toExportRecord` below can be unit-tested without a real database.
type StandardBomWithComposition = Prisma.StandardBomGetPayload<{
  include: typeof ORDERED_COMPOSITION;
}>;

export function toExportRecord(
  record: StandardBomWithComposition,
  isCurrent: boolean,
): StandardBomExportRecord {
  return {
    miCode: record.manufacturingInstruction.miCode,
    standardLength: record.manufacturingInstruction.standardLength,
    isCurrent,
    active: record.active,
    productName: record.manufacturingInstruction.productName,
    description: record.description,
    components: record.components.map((component) => ({
      name: component.name,
      materials: component.materials.map((material) => ({
        name: material.name,
        weight: material.weight,
      })),
    })),
  };
}

// Exported so the translation can be unit-tested without a database.
export function toWhereInput(
  filters: StandardBomReportFilters,
): Prisma.StandardBomWhereInput {
  const where: Prisma.StandardBomWhereInput = {};
  const mi: Prisma.ManufacturingInstructionWhereInput = {};

  if (filters.activeStatuses !== undefined) {
    // Prisma doesn't support `in` on a non-nullable boolean, but
    // `activeStatuses` is a list with at most two elements (`[true]`,
    // `[false]`, or both). When both are selected, no filter is needed (all
    // rows match); when only one is selected, use equals. An empty list
    // means "match nothing".
    if (filters.activeStatuses.length === 0) {
      where.id = '__never__';
    } else if (filters.activeStatuses.length === 1) {
      where.active = filters.activeStatuses[0];
    }
  }
  if (filters.productNames !== undefined) {
    mi.productName = { in: filters.productNames };
  }
  if (filters.componentNames !== undefined) {
    where.components = { some: { name: { in: filters.componentNames } } };
  }
  if (filters.miCodes !== undefined) {
    mi.miCode = { in: filters.miCodes };
  }
  if (Object.keys(mi).length > 0) {
    where.manufacturingInstruction = mi;
  }

  return where;
}
