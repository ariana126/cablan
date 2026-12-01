import { AggregateRoot, Identity, toAsciiDigits } from '@framework/domain';

import {
  BomComponentSnapshot,
  BomCompositionReplacement,
  BomSnapshot,
} from './events/bom.snapshot';
import { BomApproved } from './events/bom-approved.event';
import { BomDeleted } from './events/bom-deleted.event';
import { BomEdited, BomFieldChange } from './events/bom-edited.event';
import { BomRegistered } from './events/bom-registered.event';
import { BomRejected } from './events/bom-rejected.event';
import { BomReturnedToPending } from './events/bom-returned-to-pending.event';
import { BomAlreadyReviewed } from './exceptions/bom-already-reviewed.exception';
import { BomNotResamplable } from './exceptions/bom-not-resamplable.exception';
import { MaterialWeightRequired } from './exceptions/material-weight-required.exception';
import { RejectionReasonRequired } from './exceptions/rejection-reason-required.exception';
import { resamplingRefusal } from './service/resampling.policy';
import { ApprovalStatus } from './value/approval-status';
import { BomComponentLine } from './value/bom-component-line.vo';
import {
  BomEditChange,
  changeLineOf,
  EditedField,
  LineWeight,
  MaterialEditChange,
  UNMEASURED,
} from './value/bom-edit-change';
import { BomEditContext } from './value/bom-edit-context.vo';
import { BomEditRecord } from './value/bom-edit-record.vo';
import { BomMaterialLine } from './value/bom-material-line.vo';
import { BomReview } from './value/bom-review.vo';
import { OrderNumber } from './value/order-number.vo';
import { PendingReviewEdits } from './value/pending-review-edits.vo';
import { SampleLength } from './value/sample-length.vo';
import { SampleLengthCorrection } from './value/sample-length-correction';
import { BomRepointing, StandardBomClone } from './value/standard-bom-clone';
import { TrackingNumber } from './value/tracking-number.vo';

// A change line `edit()` records for one of its own scalar fields — every
// one of which an edit's record describes, so the field is an `EditedField`,
// checked by the compiler rather than cast.
type EditedFieldChange = BomFieldChange & { readonly field: EditedField };

// One material line of a composition, as `materialChangesBetween()` pairs
// them: what a change names it by, and its weight.
interface MaterialLineEntry {
  readonly line: Omit<MaterialEditChange, 'previousWeight' | 'newWeight'>;
  readonly weight: LineWeight;
}

export class Bom extends AggregateRoot {
  private constructor(
    id: Identity,
    private _standardBomId: Identity,
    // Cloned from the referenced standard BOM at registration, exactly like
    // `_standardBomId` itself. Lets a report show "کد MI"/"نام
    // محصول"/"متراژ استاندارد" without a live join back into
    // `manufacturing-instructions` on every read. The five change together
    // only when an edit re-points the daily BOM at another MI code of the
    // same product on its order (issue #101, see `edit()`).
    private _standardBomMiCode: string,
    private _productName: string,
    // The product's full code, copied from the standard BOM with its full
    // name (the product tree) — `null` only before the tree's carry-over.
    private _productCode: string | null,
    private _standardLength: number,
    private _orderNumber: OrderNumber,
    private _trackingNumber: TrackingNumber,
    private _description: string | undefined,
    // The acting user's display name at registration, resolved by
    // `BomController.register()` through `DisplayNameProvider` — a clone, not a
    // reference to the user record, so a later rename never rewrites who a
    // report says registered this BOM. Immutable afterwards; no scenario
    // edits it.
    private readonly _registeredBy: string,
    // The length of the sample the per-metre weights were computed from
    // (issue #143); null for a daily BOM registered before it was asked.
    // An edit may correct it, rescaling the measured weights — see `edit()`.
    private _sampleLength: SampleLength | null,
    private _components: BomComponentLine[],
    // Every BOM is registered pending; see `approve()`/`reject()` and
    // `edit()`, which sends a reviewed BOM back to pending.
    private _review: BomReview,
    // The review edits of the current review — what `approve()` records as
    // the management note. See `edit()`.
    private _pendingReviewEdits: PendingReviewEdits,
    // The edit details («جزئیات ویرایش»): one record per effective
    // correction, oldest first, never discarded. See `edit()`.
    private _editHistory: readonly BomEditRecord[],
    // The daily BOM this one re-samples, or null for an ordinary
    // registration — set by `resample()`, immutable afterwards. It is what
    // makes a re-sampled daily BOM a referenced record (issue #94).
    private readonly _resampledFromId: Identity | null,
  ) {
    super(id);
  }

  /**
   * Registers a daily BOM from a sample (issue #143): `sample`'s weights are
   * the sample's, weighed on `sampleLength`, and the daily BOM keeps each
   * line's weight per metre — refused as `MaterialWeightTooSmall` when one
   * rounds to nothing.
   */
  public static register(
    standardBomId: Identity,
    standardBomMiCode: string,
    productName: string,
    productCode: string | null,
    standardLength: number,
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    description: string | undefined,
    registeredBy: string,
    sampleLength: SampleLength,
    sample: BomComponentLine[],
  ): Bom {
    return Bom.registeredAs(
      standardBomId,
      standardBomMiCode,
      productName,
      productCode,
      standardLength,
      orderNumber,
      trackingNumber,
      description,
      registeredBy,
      sampleLength,
      Bom.perMetreOf(sample, sampleLength),
      null,
    );
  }

  /**
   * Registers a daily BOM as before issue #143 — with no sample length, its
   * `components`' weights kept as given. Only the test stack's legacy door
   * registers one so.
   */
  public static registerUnsampled(
    standardBomId: Identity,
    standardBomMiCode: string,
    productName: string,
    productCode: string | null,
    standardLength: number,
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    description: string | undefined,
    registeredBy: string,
    components: BomComponentLine[],
  ): Bom {
    return Bom.registeredAs(
      standardBomId,
      standardBomMiCode,
      productName,
      productCode,
      standardLength,
      orderNumber,
      trackingNumber,
      description,
      registeredBy,
      null,
      components,
      null,
    );
  }

  private static registeredAs(
    standardBomId: Identity,
    standardBomMiCode: string,
    productName: string,
    productCode: string | null,
    standardLength: number,
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    description: string | undefined,
    registeredBy: string,
    sampleLength: SampleLength | null,
    components: BomComponentLine[],
    resampledFromId: Identity | null,
  ): Bom {
    Bom.assertHasAtLeastOneComponent(components);
    // A daily BOM is registered — or re-sampled — with every line weighed.
    Bom.assertMeasured(components, new Set());
    const bom = new Bom(
      Identity.new(),
      standardBomId,
      standardBomMiCode,
      productName,
      productCode,
      standardLength,
      orderNumber,
      trackingNumber,
      Bom.normalisedDescription(description),
      registeredBy,
      sampleLength,
      components,
      BomReview.pending(),
      PendingReviewEdits.none(),
      [],
      resampledFromId,
    );
    bom.recordThat(new BomRegistered(bom.id.asString(), bom.snapshot()));
    return bom;
  }

  /**
   * Rehydrates a `Bom` from storage — for `PrismaBomRepository`'s
   * `toDomain()` only. Unlike `register()`, this records no event: loading
   * an existing row is not a new business fact.
   */
  public static fromPersistence(
    id: Identity,
    standardBomId: Identity,
    standardBomMiCode: string,
    productName: string,
    productCode: string | null,
    standardLength: number,
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    description: string | undefined,
    registeredBy: string,
    sampleLength: SampleLength | null,
    components: BomComponentLine[],
    review: BomReview,
    pendingReviewEdits: PendingReviewEdits,
    editHistory: readonly BomEditRecord[],
    resampledFromId: Identity | null,
  ): Bom {
    // Approving or rejecting ends a review and discards its notes, so only a
    // pending BOM can hold any — the same consistency check
    // `BomReview.restore()` makes of the review itself.
    if (!review.isPending() && !pendingReviewEdits.isEmpty()) {
      throw new Error(
        'A reviewed daily BOM cannot hold pending review changes',
      );
    }
    return new Bom(
      id,
      standardBomId,
      standardBomMiCode,
      productName,
      productCode,
      standardLength,
      orderNumber,
      trackingNumber,
      description,
      registeredBy,
      sampleLength,
      components,
      review,
      pendingReviewEdits,
      [...editHistory],
      resampledFromId,
    );
  }

  /**
   * Updates the daily BOM's own scalar fields, and its composition when
   * `components` is given. The referenced standard BOM stays as it is; only
   * `editRepointed()` changes it. `registeredBy` never changes.
   *
   * `components`, when given, replaces the component composition wholesale
   * (there is no partial, line-by-line edit) — in the same call, so one
   * edit records at most one `BomEdited` event however many parts of the
   * BOM it touches. An edit is effective exactly when it has a change line
   * to show: one that changes nothing — including a composition that differs
   * only in re-cloned names or line order, which is adopted quietly — records
   * no event at all, needs no reason and leaves the review as it was.
   *
   * An edit that does change something must say why (`context`'s reason):
   * without one it is refused as `EditReasonRequired` before anything is
   * touched. It then sends an approved or rejected BOM back to pending:
   * after `BomEdited` (which carries only the edit's own changes) it records
   * a separate `BomReturnedToPending`, naming the BOM by its tracking number
   * after the edit.
   *
   * The edit is described as one record — who, when, why, and a line per
   * change (material lines in the new composition's order, removed lines
   * last, then the scalar fields in `EDITED_FIELDS` order). A review edit (a reviewer, from
   * the dashboard) is appended to the pending review edits approving will
   * note; a correction (every other edit) to the edit details. Neither ever
   * enters the other, and a correction leaves the pending review edits
   * alone.
   *
   * `sampleLength` corrects the sample's length (issue #143); left out, or
   * the same, it is kept. A correction comes first among the change lines.
   * Without `components` it rescales every measured per-metre weight in
   * proportion (`rescaledWeight`), each moved weight then read as a material
   * line; with `components` those are the final per-metre weights, rescaled
   * no further. A daily BOM registered without a length is simply given
   * one: there is nothing to rescale from.
   */
  public edit(
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    typedDescription: string | undefined,
    components: BomComponentLine[] | undefined,
    context: BomEditContext,
    sampleLength?: SampleLength,
  ): void {
    this.applyEdit(
      orderNumber,
      trackingNumber,
      typedDescription,
      components,
      context,
      null,
      sampleLength,
    );
  }

  /**
   * `edit()`, re-pointing the daily BOM at another standard BOM (issue
   * #101) with the composition cloned from it: `standardBomId` and the
   * cloned `standardBomMiCode`, `productName` and `standardLength`
   * all move to it, read as one `standardBomMiCode` line after the order
   * number — a real change, with its reason, edit record and return to
   * pending. The same standard BOM given again re-points nothing. Whether the
   * new MI code is on the order and of the same product is the `Order`'s
   * rule (`assertPermitsRepointing`), checked by the caller.
   */
  public editRepointed(
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    typedDescription: string | undefined,
    repointing: BomRepointing,
    context: BomEditContext,
    sampleLength?: SampleLength,
  ): void {
    this.applyEdit(
      orderNumber,
      trackingNumber,
      typedDescription,
      repointing.components,
      context,
      repointing.standardBom.standardBomId.equals(this._standardBomId)
        ? null
        : repointing.standardBom,
      sampleLength,
    );
  }

  private applyEdit(
    orderNumber: OrderNumber,
    trackingNumber: TrackingNumber,
    typedDescription: string | undefined,
    typedComponents: BomComponentLine[] | undefined,
    context: BomEditContext,
    repointedTo: StandardBomClone | null,
    typedSampleLength: SampleLength | undefined,
  ): void {
    const lengthCorrection = SampleLengthCorrection.of(
      this._sampleLength,
      typedSampleLength,
    );
    // The length alone corrected: the measured weights follow it.
    const components =
      typedComponents === undefined && lengthCorrection.rescales()
        ? lengthCorrection.rescaled(this._components)
        : typedComponents;
    if (components !== undefined) {
      Bom.assertHasAtLeastOneComponent(components);
      // Only a line stored unmeasured may stay so (issue #136).
      Bom.assertMeasured(components, Bom.unmeasuredLinesOf(this._components));
    }
    const description = Bom.normalisedDescription(typedDescription);
    const fieldChanges: EditedFieldChange[] = [];
    Bom.recordFieldChange(
      fieldChanges,
      'orderNumber',
      this._orderNumber.asString(),
      orderNumber.asString(),
    );
    if (repointedTo !== null) {
      fieldChanges.push({
        field: 'standardBomMiCode',
        previousValue: this._standardBomMiCode,
        newValue: repointedTo.miCode,
      });
    }
    Bom.recordFieldChange(
      fieldChanges,
      'trackingNumber',
      this._trackingNumber.asString(),
      trackingNumber.asString(),
    );
    Bom.recordFieldChange(
      fieldChanges,
      'description',
      this._description ?? '',
      description ?? '',
    );
    const replacedComponents =
      components !== undefined &&
      !Bom.sameComposition(this._components, components)
        ? components
        : null;
    // The edit's changes in the one order the edit details, the management
    // note and `BomEdited` all read them in: the sample length (before the
    // weights it moved), then the composition lines, then the other scalar
    // fields.
    const editChanges: BomEditChange[] = [
      ...lengthCorrection.changes(),
      ...(replacedComponents === null
        ? []
        : Bom.materialChangesBetween(this._components, replacedComponents)),
      ...Bom.editChangesOf(fieldChanges),
    ];
    const changeLines = editChanges.map((change) => changeLineOf(change));

    // The change lines are the one test of an effective edit. A composition
    // that differs only in what was re-cloned — names renamed upstream, or
    // the line order — has none: it is adopted quietly, and is no edit.
    if (changeLines.length === 0) {
      if (replacedComponents !== null) {
        this._components = replacedComponents;
      }
      return;
    }
    // Before anything is touched: a refused edit changes nothing.
    const record = context.recordOf(changeLines);

    let replacedComposition: BomCompositionReplacement | null = null;
    if (replacedComponents !== null) {
      replacedComposition = {
        previous: Bom.compositionSnapshotOf(this._components),
        current: Bom.compositionSnapshotOf(replacedComponents),
      };
      this._components = replacedComponents;
    }
    this._orderNumber = orderNumber;
    this._trackingNumber = trackingNumber;
    this._description = description;
    this._sampleLength = lengthCorrection.lengthAfter();
    if (repointedTo !== null) {
      this.repointAt(repointedTo);
    }

    this.recordThat(
      new BomEdited(
        this.id.asString(),
        orderNumber.asString(),
        trackingNumber.asString(),
        description,
        Bom.fieldChangesOf(editChanges),
        replacedComposition,
      ),
    );
    // A review vouches for the BOM as it stood; any real change sends it
    // back to pending, recorded as its own event after the edit.
    if (!this._review.isPending()) {
      this.returnToPending();
    }
    // After the return to pending, which ends the previous review: a review
    // edit of a reviewed BOM is the first of the next review.
    if (context.isReviewEdit()) {
      this._pendingReviewEdits = this._pendingReviewEdits.withEdit(record);
    } else {
      this._editHistory = [...this._editHistory, record];
    }
  }

  /**
   * Approves a pending daily BOM as `reviewerName` (a display name, resolved
   * by the caller like `registeredBy`). The review edits of this review
   * become the management note — no edits, no note — and are then
   * discarded. An approved or rejected BOM cannot be approved: it must be
   * edited back to pending first.
   */
  public approve(reviewerName: string): void {
    this.assertPending();
    const approval = BomReview.approvedBy(
      reviewerName,
      this._pendingReviewEdits.asManagementNote(),
    );
    const reviewChanges = this.moveTo(approval);
    this.recordThat(
      new BomApproved(
        this.id.asString(),
        reviewerName,
        approval.managementNote(),
        this._trackingNumber.asString(),
        reviewChanges,
      ),
    );
  }

  /**
   * Rejects a pending daily BOM as `reviewerName`, with `reason` (trimmed) as
   * its management note; the review edits of this review are discarded, not
   * noted. A missing, empty or whitespace-only reason is
   * refused, as is rejecting a BOM that is not pending.
   */
  public reject(reviewerName: string, reason: string): void {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw RejectionReasonRequired.create();
    }
    this.assertPending();
    const reviewChanges = this.moveTo(
      BomReview.rejectedBy(reviewerName, trimmedReason),
    );
    this.recordThat(
      new BomRejected(
        this.id.asString(),
        reviewerName,
        trimmedReason,
        this._trackingNumber.asString(),
        reviewChanges,
      ),
    );
  }

  /**
   * Re-samples («نمونه گیری مجدد») this daily BOM: registers a new, ordinary
   * one — pending, `BomRegistered` — for the same work order, with this one's
   * order number, tracking number and MI code, and the new sample's
   * composition (cloned from that MI code's standard BOM by the caller),
   * description and registrant. Only the latest daily BOM of its tracking
   * number can be re-sampled, once rejected (`resamplingRefusal`);
   * `isLatestOfTrackingNumber` is the repository's answer, since "latest"
   * depends on the other BOMs. This BOM itself is not changed and records
   * nothing; the new one keeps its id as `resampledFromId()`, which is what
   * then locks this one against edit and delete (issue #94).
   */
  public resample(
    isLatestOfTrackingNumber: boolean,
    standardBomId: Identity,
    productName: string,
    productCode: string | null,
    standardLength: number,
    sampleLength: SampleLength,
    sample: BomComponentLine[],
    description: string | undefined,
    registeredBy: string,
  ): Bom {
    const refusal = resamplingRefusal(
      this.approvalStatus(),
      isLatestOfTrackingNumber,
    );
    if (refusal !== null) {
      throw BomNotResamplable.because(
        refusal,
        this.id.asString(),
        this.approvalStatus(),
      );
    }
    return Bom.registeredAs(
      standardBomId,
      this._standardBomMiCode,
      productName,
      productCode,
      standardLength,
      this._orderNumber,
      this._trackingNumber,
      description,
      registeredBy,
      sampleLength,
      Bom.perMetreOf(sample, sampleLength),
      this.id,
    );
  }

  public delete(): void {
    this.recordThat(new BomDeleted(this.id.asString(), this.snapshot()));
  }

  public standardBomId(): Identity {
    return this._standardBomId;
  }

  /** The daily BOM this one re-samples; null for an ordinary registration. */
  public resampledFromId(): Identity | null {
    return this._resampledFromId;
  }

  public standardBomMiCode(): string {
    return this._standardBomMiCode;
  }

  public productName(): string {
    return this._productName;
  }

  /** The product's full code, copied with its full name. */
  public productCode(): string | null {
    return this._productCode;
  }

  public standardLength(): number {
    return this._standardLength;
  }

  public orderNumber(): OrderNumber {
    return this._orderNumber;
  }

  public trackingNumber(): TrackingNumber {
    return this._trackingNumber;
  }

  public description(): string | undefined {
    return this._description;
  }

  public registeredBy(): string {
    return this._registeredBy;
  }

  /** The sample's length; null for a daily BOM registered before it was asked. */
  public sampleLength(): SampleLength | null {
    return this._sampleLength;
  }

  public components(): BomComponentLine[] {
    return this._components;
  }

  public approvalStatus(): ApprovalStatus {
    return this._review.status();
  }

  public reviewedBy(): string | null {
    return this._review.reviewedBy();
  }

  public managementNote(): string | null {
    return this._review.managementNote();
  }

  public pendingReviewEdits(): PendingReviewEdits {
    return this._pendingReviewEdits;
  }

  public editHistory(): readonly BomEditRecord[] {
    return this._editHistory;
  }

  private repointAt(standardBom: StandardBomClone): void {
    this._standardBomId = standardBom.standardBomId;
    this._standardBomMiCode = standardBom.miCode;
    this._productName = standardBom.productName;
    this._productCode = standardBom.productCode;
    this._standardLength = standardBom.standardLength;
  }

  private returnToPending(): void {
    const reviewChanges = this.moveTo(BomReview.pending());
    this.recordThat(
      new BomReturnedToPending(
        this.id.asString(),
        this._trackingNumber.asString(),
        reviewChanges,
      ),
    );
  }

  private assertPending(): void {
    if (!this._review.isPending()) {
      throw BomAlreadyReviewed.withStatus(
        this.id.asString(),
        this._review.status(),
      );
    }
  }

  /**
   * Moves to the `next` review, discarding the pending review changes (a
   * review ends with every move), and returns the change lines describing
   * the move: the status, the reviewer, then the management note when it
   * differs. A change line carries strings only, so "no reviewer"/"no note"
   * is `''` — the same sentinel `description` uses when absent.
   */
  private moveTo(next: BomReview): BomFieldChange[] {
    const previous = this._review;
    const reviewChanges: BomFieldChange[] = [
      {
        field: 'approvalStatus',
        previousValue: previous.status(),
        newValue: next.status(),
      },
      {
        field: 'reviewedBy',
        previousValue: previous.reviewedBy() ?? '',
        newValue: next.reviewedBy() ?? '',
      },
    ];
    Bom.recordFieldChange(
      reviewChanges,
      'managementNote',
      previous.managementNote() ?? '',
      next.managementNote() ?? '',
    );
    this._review = next;
    this._pendingReviewEdits = PendingReviewEdits.none();
    return reviewChanges;
  }

  private snapshot(): BomSnapshot {
    return {
      standardBomId: this._standardBomId.asString(),
      standardBomMiCode: this._standardBomMiCode,
      productName: this._productName,
      standardLength: this._standardLength,
      orderNumber: this._orderNumber.asString(),
      trackingNumber: this._trackingNumber.asString(),
      description: this._description,
      registeredBy: this._registeredBy,
      sampleLength: this._sampleLength?.centimetres() ?? null,
      components: Bom.compositionSnapshotOf(this._components),
    };
  }

  /** `sample`'s lines weighed on `sampleLength`, per metre. */
  private static perMetreOf(
    sample: BomComponentLine[],
    sampleLength: SampleLength,
  ): BomComponentLine[] {
    return sample.map((component) => component.perMetre(sampleLength));
  }

  private static compositionSnapshotOf(
    components: BomComponentLine[],
  ): BomComponentSnapshot[] {
    return components.map((component) => ({
      name: component.name(),
      materials: component.materials().map((material) => ({
        name: material.name(),
        weightInGrams: material.grams(),
      })),
    }));
  }

  // An edit's own field lines as edit changes.
  private static editChangesOf(changes: EditedFieldChange[]): BomEditChange[] {
    return changes.map((change) => ({
      kind: 'field',
      field: change.field,
      previousValue: change.previousValue,
      newValue: change.newValue,
    }));
  }

  // The field changes among an edit's changes, in order, as `BomEdited`
  // carries them.
  private static fieldChangesOf(changes: BomEditChange[]): BomFieldChange[] {
    return changes.flatMap((change) =>
      change.kind === 'field'
        ? [
            {
              field: change.field,
              previousValue: change.previousValue,
              newValue: change.newValue,
            },
          ]
        : [],
    );
  }

  /**
   * Each material line whose weight differs between two compositions — in
   * `next`'s order, then the lines `next` no longer has — with `null` on the
   * side a line is missing from. Lines are paired by their cloned component
   * and material ids.
   */
  private static materialChangesBetween(
    previous: BomComponentLine[],
    next: BomComponentLine[],
  ): MaterialEditChange[] {
    const previousLines = Bom.materialLinesOf(previous);
    const nextLines = Bom.materialLinesOf(next);
    const changes: MaterialEditChange[] = [];
    for (const [key, { line, weight }] of nextLines) {
      const previousWeight = previousLines.get(key)?.weight ?? null;
      if (previousWeight !== weight) {
        changes.push({ ...line, previousWeight, newWeight: weight });
      }
    }
    for (const [key, { line, weight }] of previousLines) {
      if (!nextLines.has(key)) {
        changes.push({ ...line, previousWeight: weight, newWeight: null });
      }
    }
    return changes;
  }

  private static materialLinesOf(
    components: BomComponentLine[],
  ): Map<string, MaterialLineEntry> {
    const lines = new Map<string, MaterialLineEntry>();
    for (const component of components) {
      const componentId = component.componentId().asString();
      for (const material of component.materials()) {
        const materialId = material.materialId().asString();
        lines.set(`${componentId}:${materialId}`, {
          line: {
            kind: 'material',
            componentId,
            componentName: component.name(),
            materialId,
            materialName: material.name(),
          },
          weight: material.grams() ?? UNMEASURED,
        });
      }
    }
    return lines;
  }

  /** The `(component, material)` keys of the unmeasured lines of `components`. */
  private static unmeasuredLinesOf(
    components: BomComponentLine[],
  ): Set<string> {
    const keys = new Set<string>();
    for (const component of components) {
      for (const material of component.materials()) {
        if (material.weight() === null) {
          keys.add(Bom.lineKeyOf(component, material));
        }
      }
    }
    return keys;
  }

  /**
   * Refuses, as `MaterialWeightRequired`, the first unmeasured line of
   * `components` that is not one of the `mayStayUnmeasured` keys.
   */
  private static assertMeasured(
    components: BomComponentLine[],
    mayStayUnmeasured: ReadonlySet<string>,
  ): void {
    for (const component of components) {
      for (const material of component.materials()) {
        if (
          material.weight() === null &&
          !mayStayUnmeasured.has(Bom.lineKeyOf(component, material))
        ) {
          throw MaterialWeightRequired.forLine(
            component.componentId().asString(),
            component.name(),
            material.materialId().asString(),
            material.name(),
          );
        }
      }
    }
  }

  private static lineKeyOf(
    component: BomComponentLine,
    material: BomMaterialLine,
  ): string {
    return `${component.componentId().asString()}:${material.materialId().asString()}`;
  }

  /**
   * The description as stored: digits typed on a Persian keyboard become
   * English ones, like the order and tracking numbers' own value objects.
   * Free text with no invariant of its own, so it has no value object.
   */
  private static normalisedDescription(
    description: string | undefined,
  ): string | undefined {
    return description === undefined ? undefined : toAsciiDigits(description);
  }

  private static assertHasAtLeastOneComponent(
    components: BomComponentLine[],
  ): void {
    if (components.length === 0) {
      throw new Error('A BOM must have at least one component');
    }
  }

  private static sameComposition(
    current: BomComponentLine[],
    next: BomComponentLine[],
  ): boolean {
    return (
      current.length === next.length &&
      current.every((line, index) => line.equals(next[index]))
    );
  }

  /**
   * Appends a `BomFieldChange` only when `previousValue` and `newValue`
   * actually differ — a field resent unchanged (the common case, since
   * `EditBomHandler` always passes every field's *resolved* value, changed
   * or not) never appears in `BomEdited.changes`.
   */
  private static recordFieldChange<Field extends string>(
    changes: (BomFieldChange & { readonly field: Field })[],
    field: Field,
    previousValue: string,
    newValue: string,
  ): void {
    if (previousValue !== newValue) {
      changes.push({ field, previousValue, newValue });
    }
  }
}
