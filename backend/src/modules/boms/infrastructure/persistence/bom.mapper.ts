import { Bom } from '@boms/domain/bom.aggregate';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { BomReview } from '@boms/domain/value/bom-review.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { Identity } from '@framework/domain';

import { toApprovalStatus } from './approval-status.column';
import { toEditHistory, toEditHistoryColumn } from './edit-history.column';
import {
  toPendingReviewEdits,
  toPendingReviewEditsColumn,
} from './pending-review-changes.column';

// The persistence shape carries only what the domain owns, mirroring
// `StandardBomMapper`'s comment. `createdAt`/`updatedAt` are managed entirely
// by the database and are never written through this mapper (`updatedAt` is
// only read — see below). Nested `id`s (the
// `bom_component`/`bom_material` row ids) are deliberately absent: the
// domain never tracks them, only the `componentId`/`materialId` of the
// standalone master row each line was cloned from — see
// src/modules/boms/CLAUDE.md.
export interface BomMaterialRecord {
  materialId: string;
  name: string;
  /** `null` for a line never weighed (issue #136). */
  weight: number | null;
}

export interface BomComponentRecord {
  componentId: string;
  name: string;
  materials: BomMaterialRecord[];
}

export interface BomRecord {
  id: string;
  // The MI it is made by (ADR 0011), and its clone of the MI's code, its
  // product's full name and code and its standard length.
  manufacturingInstructionId: string;
  // The pin: the standard BOM it is compared against, `null` while its MI
  // has none (late pinning, `StandardBomPinPropagator`).
  standardBomId: string | null;
  // Write-only: whether an edit re-pointed it at another MI — the one save
  // that writes the pin outright (`toUpdateInput`). Any other save keeps the
  // pin storage has, which a late pin may have set since it was loaded.
  repointed?: boolean;
  miCode: string;
  productName: string;
  productCode: string | null;
  standardLength: number;
  // `bom.sample_length_cm` (issue #143); null for a daily BOM registered
  // before it was asked.
  sampleLength: number | null;
  orderNumber: string;
  trackingNumber: string;
  description: string | null;
  registeredBy: string;
  approvalStatus: string;
  reviewedBy: string | null;
  managementNote: string | null;
  // `bom.pending_review_changes` and `bom.edit_history` as Prisma reads
  // them — JSON, parsed by `toPendingReviewEdits()`/`toEditHistory()` on
  // the way in.
  pendingReviewChanges: unknown;
  editHistory: unknown;
  // The daily BOM this one re-samples (`bom.resampled_from_id`), or null.
  resampledFromId: string | null;
  // The row's last update, as Prisma manages it — read only, never written:
  // the instant `toPendingReviewEdits()` gives review changes stored before
  // issue #73, which carry none of their own. Absent on a record this
  // mapper writes.
  updatedAt?: Date;
  components: BomComponentRecord[];
}

export const BomMapper = {
  toDomain(record: BomRecord): Bom {
    return Bom.fromPersistence(
      Identity.fromString(record.id),
      MiClone.of({
        manufacturingInstructionId: Identity.fromString(
          record.manufacturingInstructionId,
        ),
        miCode: record.miCode,
        productName: record.productName,
        productCode: record.productCode,
        standardLength: record.standardLength,
      }),
      record.standardBomId === null
        ? null
        : Identity.fromString(record.standardBomId),
      OrderNumber.fromString(record.orderNumber),
      TrackingNumber.fromString(record.trackingNumber),
      record.description ?? undefined,
      record.registeredBy,
      record.sampleLength === null
        ? null
        : SampleLength.ofCentimetres(record.sampleLength),
      record.components.map((component) =>
        BomComponentLine.of(
          Identity.fromString(component.componentId),
          component.name,
          component.materials.map((material) =>
            BomMaterialLine.of(
              Identity.fromString(material.materialId),
              material.name,
              material.weight === null ? null : Weight.ofGrams(material.weight),
            ),
          ),
        ),
      ),
      BomReview.restore(
        toApprovalStatus(record.approvalStatus),
        record.reviewedBy,
        record.managementNote,
      ),
      toPendingReviewEdits(
        record.pendingReviewChanges,
        BomMapper.lastUpdateOf(record),
      ),
      toEditHistory(record.editHistory),
      record.resampledFromId === null
        ? null
        : Identity.fromString(record.resampledFromId),
    );
  },

  lastUpdateOf(record: BomRecord): Date {
    if (record.updatedAt === undefined) {
      throw new Error('A daily BOM read from storage carries its last update');
    }
    return record.updatedAt;
  },

  toPersistence(entity: Bom): BomRecord {
    return {
      id: entity.id.asString(),
      manufacturingInstructionId: entity
        .manufacturingInstructionId()
        .asString(),
      standardBomId: entity.standardBomId()?.asString() ?? null,
      repointed: entity.isRepointed(),
      miCode: entity.miCode(),
      productName: entity.productName(),
      productCode: entity.productCode(),
      standardLength: entity.standardLength(),
      orderNumber: entity.orderNumber().asString(),
      trackingNumber: entity.trackingNumber().asString(),
      description: entity.description() ?? null,
      registeredBy: entity.registeredBy(),
      sampleLength: entity.sampleLength()?.centimetres() ?? null,
      approvalStatus: entity.approvalStatus(),
      reviewedBy: entity.reviewedBy(),
      managementNote: entity.managementNote(),
      pendingReviewChanges: toPendingReviewEditsColumn(
        entity.pendingReviewEdits(),
      ),
      editHistory: toEditHistoryColumn(entity.editHistory()),
      resampledFromId: entity.resampledFromId()?.asString() ?? null,
      components: entity.components().map((component) => ({
        componentId: component.componentId().asString(),
        name: component.name(),
        materials: component.materials().map((material) => ({
          materialId: material.materialId().asString(),
          name: material.name(),
          weight: material.grams(),
        })),
      })),
    };
  },
};
