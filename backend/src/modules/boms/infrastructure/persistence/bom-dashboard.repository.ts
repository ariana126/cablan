import {
  BomDashboardFilters,
  BomDashboardRepository,
  ProductDailyBomMaterialRecord,
  ProductDailyBomRecord,
  ProductDashboardSummaryRecord,
} from '@boms/application/service/bom-dashboard.repository';
import { Identity } from '@framework/domain';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { toApprovalStatus } from './approval-status.column';
import { toWhereInput } from './bom-report.repository';
import { toEditHistory } from './edit-history.column';

// The read-side counterpart to `PrismaBomReportRepository`/`PrismaBomRepository`,
// behind the daily-BOM dashboard queries (`ListDashboardProductsHandler` and
// `GetProductDailyBomsHandler`). Mirrors `PrismaBomReportRepository`'s
// shape and purpose: bypasses `BomMapper`/`Bom.fromPersistence()` and
// queries the underlying tables directly for a projected, filtered shape
// rather than loading the full `Bom` aggregate and slicing it in memory.
// The dashboard is the second genuinely projected/filtered read in this
// module, hence the second dedicated read-side port (see
// src/modules/boms/CLAUDE.md).
//
// Two query shapes here, both pushed into SQL:
//
// 1. `listDashboardProducts` does a `GROUP BY manufacturingInstructionId`
//    over `bom` (filtered by the date range and the approval filters), then
//    a second `prisma.manufacturingInstruction.findMany` to translate each
//    MI to its product (ADR 0011). A daily BOM does **not** store
//    `productId`: it stores the MI it is made by, and the MI owns its
//    product and that product's current full name and code. The two-step
//    query keeps the join in Postgres without raw SQL or a Prisma relation
//    crossing the module boundary at the schema level — `boms/` imports
//    nothing from `src/modules/manufacturing-instructions/`; the join goes
//    through `prisma.manufacturingInstruction` purely as a Prisma client
//    model. Every daily BOM is counted, pinned or waiting for a standard BOM.
//
// 2. `listProductDailyBoms` does a `prisma.bom.findMany` filtered by
//    `manufacturingInstructionId IN (product's MIs)` and the filters, with
//    `components.materials` included. The result is reshaped to the flat
//    per-material row shape the handler joins to each daily BOM's pinned
//    standard BOM (read separately through `StandardBomWeights` — see
//    `.dependency-cruiser.cjs`); an unpinned one has nothing to compare.
//    Repository order is implementation detail; the handler sorts.
//
// Filtering — the inclusive date range and the approval filters — is the
// report's own `toWhereInput` (see `toBomWhere` below): a filter absent from
// `BomDashboardFilters` means "unfiltered" and adds nothing to the `where`
// clause, so callers that pass none get the full history, not a `1970–9999`
// window. The order/tracking-number searches are ANDed on top of it. Both
// shapes apply it to `bom` itself, so the group-by's count and newest
// registration cover only the matching daily BOMs.
@Injectable()
export class PrismaBomDashboardRepository implements BomDashboardRepository {
  constructor(private readonly prisma: PrismaService) {}

  async listDashboardProducts(
    filters: BomDashboardFilters,
  ): Promise<ProductDashboardSummaryRecord[]> {
    const rows = await this.prisma.bom.groupBy({
      by: ['manufacturingInstructionId'],
      where: toBomWhere(filters),
      _count: { _all: true },
      _max: { createdAt: true },
    });

    if (rows.length === 0) {
      return [];
    }

    const mis = await this.prisma.manufacturingInstruction.findMany({
      where: { id: { in: rows.map((row) => row.manufacturingInstructionId) } },
      select: {
        id: true,
        productId: true,
        productName: true,
        productCode: true,
      },
    });
    const productByMiId = new Map(
      mis.map((mi) => [
        mi.id,
        {
          productId: mi.productId,
          productName: mi.productName,
          productCode: mi.productCode,
        },
      ]),
    );

    const grouped = new Map<string, ProductDashboardSummaryRecord>();
    for (const row of rows) {
      const product = productByMiId.get(row.manufacturingInstructionId);
      if (!product) {
        continue;
      }
      // A group always holds at least one BOM, so its newest creation time is never null.
      const lastRegisteredAt = row._max.createdAt as Date;
      const existing = grouped.get(product.productId);
      grouped.set(
        product.productId,
        existing === undefined
          ? { ...product, dailyBomCount: row._count._all, lastRegisteredAt }
          : {
              ...existing,
              dailyBomCount: existing.dailyBomCount + row._count._all,
              lastRegisteredAt: later(
                lastRegisteredAt,
                existing.lastRegisteredAt,
              ),
            },
      );
    }

    return [...grouped.values()].toSorted((a, b) =>
      a.productName.localeCompare(b.productName),
    );
  }

  async listProductDailyBoms(
    productId: Identity,
    filters: BomDashboardFilters,
  ): Promise<ProductDailyBomRecord[]> {
    const mis = await this.prisma.manufacturingInstruction.findMany({
      where: { productId: productId.asString() },
      select: { id: true },
    });

    if (mis.length === 0) {
      return [];
    }

    const boms = await this.prisma.bom.findMany({
      where: {
        manufacturingInstructionId: { in: mis.map(({ id }) => id) },
        ...toBomWhere(filters),
      },
      include: {
        components: {
          orderBy: { position: 'asc' },
          include: { materials: { orderBy: { position: 'asc' } } },
        },
      },
    });

    return boms.map((bom) => toProductDailyBomRecord(bom));
  }
}

// The dashboard's filters are a subset of the report's, with the same
// semantics, so they go through the report's own translation rather than a
// copy of it: the date range as `registeredAtFrom`/`registeredAtTo`, the
// approval filters as they are (absent = unfiltered, `[]` = match nothing,
// `''` among the reviewers = `reviewed_by IS NULL`), and the shift windows.
//
// The order/tracking-number searches are the dashboard's own and are ANDed on
// top: each trimmed text, when not blank, is a case-insensitive substring
// match (`ILIKE '%…%'` in Postgres).
function toBomWhere(filters: BomDashboardFilters): Prisma.BomWhereInput {
  const reportWhere = toWhereInput({
    registeredAtFrom: filters.from,
    registeredAtTo: filters.to,
    approvalStatuses: filters.approvalStatuses,
    reviewers: filters.reviewers,
    registeredInWindows: filters.registeredInWindows,
  });

  const searches: Prisma.BomWhereInput[] = [];
  const orderNumber = filters.orderNumber?.trim();
  if (orderNumber) {
    searches.push({ orderNumber: containing(orderNumber) });
  }
  const trackingNumber = filters.trackingNumber?.trim();
  if (trackingNumber) {
    searches.push({ trackingNumber: containing(trackingNumber) });
  }

  return searches.length === 0
    ? reportWhere
    : { AND: [reportWhere, ...searches] };
}

function containing(text: string): Prisma.StringFilter {
  return { contains: text, mode: 'insensitive' };
}

function toProductDailyBomRecord(bom: {
  id: string;
  orderNumber: string;
  trackingNumber: string;
  createdAt: Date;
  registeredBy: string;
  description: string | null;
  standardBomId: string | null;
  miCode: string;
  sampleLength: number | null;
  approvalStatus: string;
  reviewedBy: string | null;
  managementNote: string | null;
  editHistory: unknown;
  components: Array<{
    componentId: string;
    name: string;
    materials: Array<{
      materialId: string;
      name: string;
      // `null` for a line never weighed (issue #136).
      weight: number | null;
    }>;
  }>;
}): ProductDailyBomRecord {
  const materials: ProductDailyBomMaterialRecord[] = [];
  for (const component of bom.components) {
    for (const material of component.materials) {
      materials.push({
        componentId: component.componentId,
        componentName: component.name,
        materialId: material.materialId,
        materialName: material.name,
        actualWeight: material.weight,
      });
    }
  }

  return {
    id: bom.id,
    orderNumber: bom.orderNumber,
    trackingNumber: bom.trackingNumber,
    registeredAt: bom.createdAt,
    registeredBy: bom.registeredBy,
    description: bom.description,
    standardBomId: bom.standardBomId,
    miCode: bom.miCode,
    sampleLength: bom.sampleLength,
    approvalStatus: toApprovalStatus(bom.approvalStatus),
    reviewedBy: bom.reviewedBy,
    managementNote: bom.managementNote,
    editHistory: toEditHistory(bom.editHistory),
    materials,
  };
}

/** The later of two instants. */
function later(a: Date, b: Date): Date {
  return a.getTime() >= b.getTime() ? a : b;
}
