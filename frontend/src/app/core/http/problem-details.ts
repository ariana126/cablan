import { HttpErrorResponse } from '@angular/common/http';

/**
 * The problem types the API emits, as they appear in a response's `type` member. The backend builds
 * these from a `TYPE_BASE_URL` constant of its own; this is the client's copy of the same vocabulary.
 *
 * They are URIs, not URLs — nothing dereferences them. They are identifiers, and comparing against
 * them is how the client tells one failure from another.
 */
export const PROBLEM = {
  validationError: 'https://my-api-doc.dev/problems/validation-error',
  userAlreadyExists: 'https://my-api-doc.dev/problems/user-already-exists',
  invalidCredentials: 'https://my-api-doc.dev/problems/invalid-credentials',
  entityNotFound: 'https://my-api-doc.dev/problems/entity-not-found',
  /** `POST /api/users` — the chosen username is already taken by another account. */
  usernameAlreadyExists: 'https://my-api-doc.dev/problems/username-already-exists',
  /** `PATCH /api/users/{id}` — a System Admin targeted their own id with a `role` field present. */
  cannotChangeOwnRole: 'https://my-api-doc.dev/problems/cannot-change-own-role',
  /** `POST /api/password-resets` — nobody is registered with that address. */
  userNotFound: 'https://my-api-doc.dev/problems/user-not-found',
  /** `PUT /api/password-resets/{token}/password` — the link matches no reset on record. */
  passwordResetNotFound: 'https://my-api-doc.dev/problems/password-reset-not-found',
  /** The reset's window has closed. */
  passwordResetExpired: 'https://my-api-doc.dev/problems/password-reset-expired',
  /**
   * The reset was already spent on a password change.
   *
   * This one shares its 410 with `passwordResetExpired`, and OpenAPI can only carry one example
   * per status, so `api/openapi.json` documents the expired case alone. The type is real and the
   * API emits it; this constant is the client's own vocabulary, not a projection of the spec.
   */
  passwordResetAlreadyUsed: 'https://my-api-doc.dev/problems/password-reset-already-used',
  /** `POST /api/materials`, `PATCH /api/materials/{id}` — the chosen name is already in use. */
  materialNameAlreadyExists: 'https://my-api-doc.dev/problems/material-name-already-exists',
  /** `POST /api/materials`, `PATCH /api/materials/{id}` — the chosen code is already in use. */
  materialCodeAlreadyExists: 'https://my-api-doc.dev/problems/material-code-already-exists',
  /** `POST /api/components`, `PATCH /api/components/{id}` — the chosen name is already in use. */
  componentNameAlreadyExists: 'https://my-api-doc.dev/problems/component-name-already-exists',
  /** `POST`/`PATCH /api/manufacturing-instructions` — another MI has the code (Persian and Latin
   * digits are one code; `miCode`). */
  miCodeAlreadyExists: 'https://my-api-doc.dev/problems/mi-code-already-exists',
  /** `POST`/`PATCH /api/manufacturing-instructions` — the `productId` names no product. */
  manufacturingInstructionProductNotFound:
    'https://my-api-doc.dev/problems/manufacturing-instruction-product-not-found',
  /** `POST`/`PATCH /api/manufacturing-instructions` — no component. */
  manufacturingInstructionMustHaveAtLeastOneComponent:
    'https://my-api-doc.dev/problems/manufacturing-instruction-must-have-at-least-one-component',
  /** `POST`/`PATCH /api/manufacturing-instructions` — a component without a material. */
  manufacturingInstructionComponentMustHaveAtLeastOneMaterial:
    'https://my-api-doc.dev/problems/manufacturing-instruction-component-must-have-at-least-one-material',
  /** `POST`/`PATCH /api/manufacturing-instructions` — a `componentId` names no registered
   * component (deleted meanwhile; `componentId`). */
  manufacturingInstructionComponentNotFound:
    'https://my-api-doc.dev/problems/manufacturing-instruction-component-not-found',
  /** The same, for a material (`materialId`). */
  manufacturingInstructionMaterialNotFound:
    'https://my-api-doc.dev/problems/manufacturing-instruction-material-not-found',
  /** `PATCH /api/manufacturing-instructions/{id}` — a `replaces…Id` names no line of the MI's
   * current composition (`entryId`). */
  manufacturingInstructionCompositionEntryNotFound:
    'https://my-api-doc.dev/problems/manufacturing-instruction-composition-entry-not-found',
  /** `POST`/`PATCH /api/manufacturing-instructions` — a component would be in the MI twice, or a
   * material twice in one component (`componentName`, and `materialName` for a material). */
  miCompositionDuplicateEntry: 'https://my-api-doc.dev/problems/mi-composition-duplicate-entry',
  /** `PATCH /api/manufacturing-instructions/{id}` (issue #136) — one current line is kept or
   * replaced by more than one entry (`entryId`). */
  miCompositionEntryClaimedTwice:
    'https://my-api-doc.dev/problems/mi-composition-entry-claimed-twice',
  /** `POST /api/standard-boms` — the `manufacturingInstructionId` names no MI. */
  standardBomManufacturingInstructionNotFound:
    'https://my-api-doc.dev/problems/standard-bom-manufacturing-instruction-not-found',
  /** `PATCH /api/standard-boms/{id}` — another MI than its own; a standard BOM's MI never changes. */
  standardBomManufacturingInstructionImmutable:
    'https://my-api-doc.dev/problems/standard-bom-manufacturing-instruction-immutable',
  /** `POST`/`PATCH /api/standard-boms` — a line of the MI has no weight (`missing`:
   * `componentName`, `materialName`). */
  standardBomWeightMissing: 'https://my-api-doc.dev/problems/standard-bom-weight-missing',
  /** `POST`/`PATCH /api/standard-boms` — one line weighed twice. */
  standardBomWeightRepeated: 'https://my-api-doc.dev/problems/standard-bom-weight-repeated',
  /** `POST`/`PATCH /api/standard-boms` — a weight names a line that is not the MI's (its MI
   * changed meanwhile). */
  standardBomLineNotInMi: 'https://my-api-doc.dev/problems/standard-bom-line-not-in-mi',
  /** `POST /api/boms`, `PATCH /api/boms/{id}` — the submitted daily BOM has no components. */
  bomMustHaveAtLeastOneComponent:
    'https://my-api-doc.dev/problems/bom-must-have-at-least-one-component',
  /** `POST /api/boms`, `PATCH /api/boms/{id}` — one of the submitted components has no materials. */
  bomComponentMustHaveAtLeastOneMaterial:
    'https://my-api-doc.dev/problems/bom-component-must-have-at-least-one-material',
  /** `POST /api/boms`, `PATCH /api/boms/{id}` — the request's own `miCode` does not resolve to an existing standard BOM. */
  bomStandardBomNotFound: 'https://my-api-doc.dev/problems/bom-standard-bom-not-found',
  /** `POST /api/boms`, `PATCH /api/boms/{id}` — a chosen `(componentId, materialId)` pair isn't part of the referenced standard BOM's current composition. */
  bomCompositionEntryNotFound: 'https://my-api-doc.dev/problems/bom-composition-entry-not-found',
  /** `POST /api/boms/{id}/rejection` — the reason is missing, empty or only whitespace. */
  rejectionReasonRequired: 'https://my-api-doc.dev/problems/rejection-reason-required',
  /** `POST /api/boms/{id}/approval`, `POST /api/boms/{id}/rejection` — the daily BOM is already
   * approved or rejected; only an edit sends it back to pending for another review. */
  bomAlreadyReviewed: 'https://my-api-doc.dev/problems/bom-already-reviewed',
  /** `POST /api/boms/{id}/resampling` — the daily BOM is not the latest of its tracking number, or
   * is not rejected; someone may have re-sampled it first. */
  bomNotResamplable: 'https://my-api-doc.dev/problems/bom-not-resamplable',
  /** `POST /api/boms`, `POST /api/boms/{id}/resampling`, `PATCH /api/boms/{id}` — a material's
   * weight of one metre rounds to 0 (issue #143: a sample weight too small for its length). */
  materialWeightTooSmall: 'https://my-api-doc.dev/problems/material-weight-too-small',
  /** `PATCH /api/boms/{id}` — the edit changes something but its `editReason` is missing, empty or
   * only whitespace; nothing was changed. A save that changes nothing needs no reason. */
  editReasonRequired: 'https://my-api-doc.dev/problems/edit-reason-required',
  /** `POST /api/materials/import-preview` — not a readable .xlsx, or no header row naming both
   * «کد کالا» and «نام کالا». */
  materialImportFileUnreadable: 'https://my-api-doc.dev/problems/material-import-file-unreadable',
  /** `POST /api/materials/imports` — a kept row has errors; the `rows` extension lists them and
   * nothing was written. */
  materialImportHasInvalidRows: 'https://my-api-doc.dev/problems/material-import-has-invalid-rows',
  /** `POST /api/materials/imports` — no kept row changes anything. */
  materialImportEmpty: 'https://my-api-doc.dev/problems/material-import-empty',
  /** `POST /api/materials/imports/{id}/reversion` — no such import. */
  materialImportNotFound: 'https://my-api-doc.dev/problems/material-import-not-found',
  /** `POST /api/materials/imports/{id}/reversion` — a later, not-reverted import exists. */
  materialImportNotLatest: 'https://my-api-doc.dev/problems/material-import-not-latest',
  /** `POST /api/materials/imports/{id}/reversion` — a material it touched has since changed or been
   * used, or a name or code it would restore is now taken. */
  materialImportNotRevertible: 'https://my-api-doc.dev/problems/material-import-not-revertible',
  /** `POST /api/materials/imports/{id}/reversion` — already reverted. */
  materialImportAlreadyReverted: 'https://my-api-doc.dev/problems/material-import-already-reverted',
  /** `POST /api/equipment`, `PATCH /api/equipment/{id}` — another piece of equipment has the name. */
  equipmentNameTaken: 'https://my-api-doc.dev/problems/equipment-name-taken',
  /** `POST /api/maintenance-activities`, `PATCH …/{id}` — another activity has the name. */
  maintenanceActivityNameTaken: 'https://my-api-doc.dev/problems/maintenance-activity-name-taken',
  /** `POST /api/equipment/{id}/pm-plan-items` — the activity is already active in this plan. */
  activityAlreadyInPmPlan: 'https://my-api-doc.dev/problems/activity-already-in-pm-plan',
  /** `POST /api/equipment/{id}/pm-plan-items` — an interval in operating hours, which the plan
   * does not take yet. The UI only ever sends days. */
  usageBasedIntervalNotSupported:
    'https://my-api-doc.dev/problems/usage-based-interval-not-supported',
  /** Any write against retired equipment — its plan stopped when it was retired. */
  equipmentRetired: 'https://my-api-doc.dev/problems/equipment-retired',
  /** Any write against a plan item already deactivated — deactivating it again, changing its
   * interval, recording an execution on it. */
  pmPlanItemDeactivated: 'https://my-api-doc.dev/problems/pm-plan-item-deactivated',
  /** `POST …/pm-plan-items/{itemId}/executions` — that occurrence was recorded meanwhile. */
  pmOccurrenceAlreadyRecorded: 'https://my-api-doc.dev/problems/pm-occurrence-already-recorded',
  /** `POST /api/equipment/{id}/pm-executions` — the submission id was sent before for another
   * equipment or performer (issue #161); nothing recorded. */
  pmSubmissionMismatch: 'https://my-api-doc.dev/problems/pm-submission-mismatch',
  /** `PATCH`/`DELETE` of a material, component, product, standard BOM or daily BOM, `PATCH` of
   * equipment or a maintenance activity — another record references it, so it can be neither
   * edited nor deleted. `dependents` says by what; `record-has-dependents.ts` words it. */
  recordHasDependents: 'https://my-api-doc.dev/problems/record-has-dependents',
  /** `DELETE /api/equipment/{id}/pm-plan-items/{itemId}` — only a deactivated row is deleted. */
  pmPlanItemActive: 'https://my-api-doc.dev/problems/pm-plan-item-active',
  /** `DELETE /api/equipment/{id}`, `POST …/{id}/reactivation` — the equipment is in service. */
  equipmentNotRetired: 'https://my-api-doc.dev/problems/equipment-not-retired',
  /** `POST /api/equipment/{id}/reactivation` — a listed row is not an active row of it. */
  invalidReactivationItem: 'https://my-api-doc.dev/problems/invalid-reactivation-item',
  /** `POST /api/equipment/{id}/reactivation` — a new first due date before today (Tehran). */
  reactivationFirstDueDateInPast:
    'https://my-api-doc.dev/problems/reactivation-first-due-date-in-past',
  /** `POST /api/maintenance-activities/specialty-assignment` — the assignments do not name exactly
   * the activities without a specialty; nothing was assigned. */
  specialtyAssignmentIncomplete: 'https://my-api-doc.dev/problems/specialty-assignment-incomplete',
  /** `POST /api/orders`, `PATCH /api/orders/{id}` — another order has the number (Persian and
   * Latin digits are one number). */
  orderNumberTaken: 'https://my-api-doc.dev/problems/order-number-taken',
  /** `POST /api/orders`, `…/mi-codes`, `PATCH …` — an MI code names no standard BOM. */
  orderMiCodeNotFound: 'https://my-api-doc.dev/problems/order-mi-code-not-found',
  /** `POST /api/orders`, `…/mi-codes`, `PATCH …` — an MI code is on the order already. */
  orderMiCodeAlreadyAssigned: 'https://my-api-doc.dev/problems/order-mi-code-already-assigned',
  /** `POST /api/boms`, `PATCH /api/boms/{id}` — no order has that number. */
  bomOrderNotDefined: 'https://my-api-doc.dev/problems/bom-order-not-defined',
  /** `POST /api/boms` — no MI code given, and the order has several. */
  bomMiCodeRequired: 'https://my-api-doc.dev/problems/bom-mi-code-required',
  /** `POST /api/boms`, `PATCH /api/boms/{id}` — the MI code is not one of the order's (on edit: or
   * is of another product than the daily BOM's own). */
  bomMiCodeNotInOrder: 'https://my-api-doc.dev/problems/bom-mi-code-not-in-order',
  /** Any QC route naming an equipment that does not exist (issue #119). */
  equipmentNotFound: 'https://my-api-doc.dev/problems/equipment-not-found',
  /** `POST /api/qc-activities`, `PATCH …/{id}` — another QC activity has the name. */
  qcActivityNameTaken: 'https://my-api-doc.dev/problems/qc-activity-name-taken',
  /** Any QC route naming a QC activity that does not exist. */
  qcActivityNotFound: 'https://my-api-doc.dev/problems/qc-activity-not-found',
  /** `POST /api/qc-equipment/{id}/activities` — the activity is assigned to it already. */
  qcActivityAlreadyAssigned: 'https://my-api-doc.dev/problems/qc-activity-already-assigned',
  /** Recording an activity, or unassigning one, that is not assigned to the equipment (now). */
  qcActivityNotAssigned: 'https://my-api-doc.dev/problems/qc-activity-not-assigned',
  /** `DELETE /api/qc-executions/{id}` — no such record (deleted meanwhile). */
  qcExecutionNotFound: 'https://my-api-doc.dev/problems/qc-execution-not-found',
  /** `POST /api/qc-equipment/{id}/executions` — the submission id was sent before for another
   * equipment, inspector or tracking number (issue #132); nothing recorded. */
  qcSubmissionMismatch: 'https://my-api-doc.dev/problems/qc-submission-mismatch',
  /** `POST /api/pm-plan-imports[/preview]` — no file, or not a readable .xlsx (issue #127). */
  pmPlanImportFileUnreadable: 'https://my-api-doc.dev/problems/pm-plan-import-file-unreadable',
  /** `POST /api/pm-plan-imports` — the file has errors, nothing was added; the `errors` extension
   * lists them in the preview's own shape (`PmPlanImportError`). */
  pmPlanImportHasErrors: 'https://my-api-doc.dev/problems/pm-plan-import-has-errors',
  /** `PATCH /api/manufacturing-instructions/{id}` (issue #136) — the System Admin's correction adds
   * a line without a positive standard weight for each of the MI's standard BOMs (`missing`), or
   * names a standard BOM not of the MI (`unknownStandardBomIds`). */
  standardWeightRequired: 'https://my-api-doc.dev/problems/standard-weight-required',
  /** Product tree: a `parentId` / `folderId` (or the path's id) names no folder (`folderId`). */
  productFolderNotFound: 'https://my-api-doc.dev/problems/product-folder-not-found',
  /** Product tree: a folder or product under the same parent already has the code (`code`). */
  productTreeCodeTaken: 'https://my-api-doc.dev/problems/product-tree-code-taken',
  /** Product tree: all 99 codes of the folder a new folder or product would go in are taken
   * (`folderId`, `null` for the root) — folders and products share them. */
  productTreeParentFull: 'https://my-api-doc.dev/problems/product-tree-parent-full',
  /** Product tree: another product anywhere in the tree already has this full name (`fullName`). */
  productFullNameTaken: 'https://my-api-doc.dev/problems/product-full-name-taken',
  /** `POST /api/products/{id}/classification` — the product has a family already (`productId`). */
  productAlreadyClassified: 'https://my-api-doc.dev/problems/product-already-classified',
  /** `POST /api/temporary-products` (issue #152) — the System Admin has temporary product
   * registration switched off. */
  temporaryProductRegistrationDisabled:
    'https://my-api-doc.dev/problems/temporary-product-registration-disabled',
  /** A product, or an attribute's addition, without a value for an attribute (`attributeName`). */
  productAttributeValueMissing: 'https://my-api-doc.dev/problems/product-attribute-value-missing',
  /** A value the branch does not allow (`attributeName`, `valueName`). */
  productAttributeValueNotAllowed:
    'https://my-api-doc.dev/problems/product-attribute-value-not-allowed',
  /** Product classification (issue #149): the family, or the attribute, is gone. */
  productFamilyNotFound: 'https://my-api-doc.dev/problems/product-family-not-found',
  productAttributeNotFound: 'https://my-api-doc.dev/problems/product-attribute-not-found',
  /** Another family, attribute, or value of the same attribute has the name (`name`). */
  productFamilyNameTaken: 'https://my-api-doc.dev/problems/product-family-name-taken',
  productAttributeNameTaken: 'https://my-api-doc.dev/problems/product-attribute-name-taken',
  productAttributeValueNameTaken:
    'https://my-api-doc.dev/problems/product-attribute-value-name-taken',
  /** The change would give products a full name another product has (`products`, by full name). */
  productFullNamesClash: 'https://my-api-doc.dev/problems/product-full-names-clash',
  /** Not a failure: the change alters `products` and waits for `confirmed: true` —
   * `core/products/classification-change.ts` reads it. */
  productClassificationChangeUnconfirmed:
    'https://my-api-doc.dev/problems/product-classification-change-unconfirmed',
  /** `POST …/attributes` — products of the family without a value for the new attribute
   * (`attributeName`, `products` by full name). */
  productFamilyAttributeValuesMissing:
    'https://my-api-doc.dev/problems/product-family-attribute-values-missing',
  /** A structure change over more combinations than the server works out. */
  productFamilyStructureTooLarge:
    'https://my-api-doc.dev/problems/product-family-structure-too-large',
  /** A structure change that would leave branches without an allowed value (`branches`). */
  productFamilyStructureIncomplete:
    'https://my-api-doc.dev/problems/product-family-structure-incomplete',
  /** `GET /api/finance/proformas` (503) — Nosa, where the sales documents are kept, cannot be read
   * (finance area 0, ADR 0012). */
  salesDataUnavailable: 'https://my-api-doc.dev/problems/sales-data-unavailable',
  /** `GET /api/finance/sales-plan` (400, finance area 6) — the range ends before it starts. */
  salesPlanRangeInvalid: 'https://my-api-doc.dev/problems/sales-plan-range-invalid',
  /** The same read: more than 120 months, or 366 days. */
  salesPlanRangeTooLong: 'https://my-api-doc.dev/problems/sales-plan-range-too-long',
  /** `GET`/`POST /api/finance/proformas/{reference}…` (404) — not in the sales data now (finance
   * area 1: series 20, on or after the finance start date). */
  proformaNotFound: 'https://my-api-doc.dev/problems/proforma-not-found',
  /** A move's `expectedStatus` is not the pro-forma's status: someone else moved it meanwhile. */
  proformaStatusChanged: 'https://my-api-doc.dev/problems/proforma-status-changed',
  /** The move is not one the pro-forma's current status allows. */
  proformaMoveNotAllowed: 'https://my-api-doc.dev/problems/proforma-move-not-allowed',
  /** Every move but an approval: the reason is missing or blank. */
  proformaMoveReasonRequired: 'https://my-api-doc.dev/problems/proforma-move-reason-required',
  /** An approval dated after today in Tehran. */
  approvalDateInFuture: 'https://my-api-doc.dev/problems/approval-date-in-future',
  /** An approval dated before the pro-forma's own date. */
  approvalDateBeforeProforma: 'https://my-api-doc.dev/problems/approval-date-before-proforma',
  /** An approval dated after the pro-forma's validity date (design S9). */
  proformaExpired: 'https://my-api-doc.dev/problems/proforma-expired',
  /** Finance area 2 — `PUT …/settlement-terms` and `…/deliveries`: the `expectedVersion` is not the
   * pro-forma's version; someone else wrote it meanwhile. */
  proformaChanged: 'https://my-api-doc.dev/problems/proforma-changed',
  /** The pro-forma is void or closed: reopened first. */
  settlementNotEditable: 'https://my-api-doc.dev/problems/settlement-not-editable',
  /** Terms only, in the order the API checks them. */
  settlementTermsMultipleRemainders:
    'https://my-api-doc.dev/problems/settlement-terms-multiple-remainders',
  settlementPrepaymentDueBasis: 'https://my-api-doc.dev/problems/settlement-prepayment-due-basis',
  settlementDueDateBeforeProforma:
    'https://my-api-doc.dev/problems/settlement-due-date-before-proforma',
  /** A term follows a delivery the schedule lacks (the number is in `detail` only). */
  settlementDeliveryNotFound: 'https://my-api-doc.dev/problems/settlement-delivery-not-found',
  settlementTermsExceedFinalAmount:
    'https://my-api-doc.dev/problems/settlement-terms-exceed-final-amount',
  settlementRemainderZero: 'https://my-api-doc.dev/problems/settlement-remainder-zero',
  /** Deliveries only. */
  deliveryDateBeforeProforma: 'https://my-api-doc.dev/problems/delivery-date-before-proforma',
  /** A removed delivery a term follows (409); `terms` names those terms. */
  deliveryInUse: 'https://my-api-doc.dev/problems/delivery-in-use',
  /** Finance area 3 — a `step-back` or `void` move while an invoice is converted. */
  proformaHasConvertedInvoices: 'https://my-api-doc.dev/problems/proforma-has-converted-invoices',
  /** `PUT …/settlement-terms` while an invoice is converted. */
  settlementTermsLockedByConversion:
    'https://my-api-doc.dev/problems/settlement-terms-locked-by-conversion',
  /** An invoice's conversion and its proposal, in the order the API checks them. */
  proformaInvoiceNotFound: 'https://my-api-doc.dev/problems/proforma-invoice-not-found',
  /** The invoice's amount for the pro-forma is no longer the one the proposal was made from. */
  invoiceAmountChanged: 'https://my-api-doc.dev/problems/invoice-amount-changed',
  proformaNotApproved: 'https://my-api-doc.dev/problems/proforma-not-approved',
  settlementTermsIncomplete: 'https://my-api-doc.dev/problems/settlement-terms-incomplete',
  obligationsMismatch: 'https://my-api-doc.dev/problems/obligations-mismatch',
  invoiceAlreadyConverted: 'https://my-api-doc.dev/problems/invoice-already-converted',
  invoiceAmountZero: 'https://my-api-doc.dev/problems/invoice-amount-zero',
  conversionFirmAmountZero: 'https://my-api-doc.dev/problems/conversion-firm-amount-zero',
  /** `expected` names the convertible amount. */
  conversionFirmTotalMismatch: 'https://my-api-doc.dev/problems/conversion-firm-total-mismatch',
  conversionForecastBelowZero: 'https://my-api-doc.dev/problems/conversion-forecast-below-zero',
  /** `expected` names what the shrinks must add up to. */
  conversionShrinkTotalMismatch: 'https://my-api-doc.dev/problems/conversion-shrink-total-mismatch',
  /** Finance area 7b — what stands in a void's, a close's or a replacement's way (409), beside the
   * converted invoices and the settlements from another account. */
  proformaHasUnconvertedInvoices:
    'https://my-api-doc.dev/problems/proforma-has-unconverted-invoices',
  proformaChequeBounced: 'https://my-api-doc.dev/problems/proforma-cheque-bounced',
  proformaWithoutDetailCode: 'https://my-api-doc.dev/problems/proforma-without-detail-code',
  /** What the ending would do is no longer what the user was shown. */
  proformaEndingChanged: 'https://my-api-doc.dev/problems/proforma-ending-changed',
  /** A reopening while a replacement's link is there. */
  proformaReplaced: 'https://my-api-doc.dev/problems/proforma-replaced',
  /** A link's own, about the new pro-forma and then about the old one; the removal's 404 last. */
  proformaNotLinkable: 'https://my-api-doc.dev/problems/proforma-not-linkable',
  proformaAlreadyLinked: 'https://my-api-doc.dev/problems/proforma-already-linked',
  linkedProformaNotFound: 'https://my-api-doc.dev/problems/linked-proforma-not-found',
  linkedProformaOfAnotherCustomer:
    'https://my-api-doc.dev/problems/linked-proforma-of-another-customer',
  proformaLinkCircular: 'https://my-api-doc.dev/problems/proforma-link-circular',
  proformaAlreadyReplaced: 'https://my-api-doc.dev/problems/proforma-already-replaced',
  proformaVoid: 'https://my-api-doc.dev/problems/proforma-void',
  proformaLinkNotFound: 'https://my-api-doc.dev/problems/proforma-link-not-found',
  /** An undo of an invoice with no active conversion. */
  invoiceConversionNotFound: 'https://my-api-doc.dev/problems/invoice-conversion-not-found',
  /** Finance area 4 — a step back, a terms save or a conversion undo that would take out an
   * obligation with an active settlement (409); `obligations` names them. */
  obligationSettled: 'https://my-api-doc.dev/problems/obligation-settled',
  /** The customer accounts' writes, in the order the API checks them: the account (404), its
   * version (409), the receipt (404) and whether it is allocated to sales (400). */
  customerAccountNotFound: 'https://my-api-doc.dev/problems/customer-account-not-found',
  customerAccountChanged: 'https://my-api-doc.dev/problems/customer-account-changed',
  /** A customer's debt from before finance's start date: recorded (400) and undone (404, 400). */
  openingObligationAmountZero: 'https://my-api-doc.dev/problems/opening-obligation-amount-zero',
  openingObligationNotFound: 'https://my-api-doc.dev/problems/opening-obligation-not-found',
  openingObligationAlreadyUndone:
    'https://my-api-doc.dev/problems/opening-obligation-already-undone',
  receiptNotFound: 'https://my-api-doc.dev/problems/receipt-not-found',
  receiptNotToSales: 'https://my-api-doc.dev/problems/receipt-not-to-sales',
  /** A settlement's row: its obligation, the obligation's customer and kind, the pro-forma's account. */
  // Finance area 3b: the terms of an invoice without a pro-forma.
  salesInvoiceNotFound: 'https://my-api-doc.dev/problems/sales-invoice-not-found',
  invoiceAgreementChanged: 'https://my-api-doc.dev/problems/invoice-agreement-changed',
  salesInvoiceAmountChanged: 'https://my-api-doc.dev/problems/sales-invoice-amount-changed',
  invoiceStillConverted: 'https://my-api-doc.dev/problems/invoice-still-converted',
  invoiceTermsMissing: 'https://my-api-doc.dev/problems/invoice-terms-missing',
  invoiceTermDueBeforeInvoice: 'https://my-api-doc.dev/problems/invoice-term-due-before-invoice',
  invoiceTermsTotalMismatch: 'https://my-api-doc.dev/problems/invoice-terms-total-mismatch',
  /** A conversion of an invoice that has terms of its own. */
  invoiceHasOwnTerms: 'https://my-api-doc.dev/problems/invoice-has-own-terms',
  /** A settlement of an invoice already settled from another customer's account. */
  invoiceSettledFromAnotherAccount:
    'https://my-api-doc.dev/problems/invoice-settled-from-another-account',
  obligationNotFound: 'https://my-api-doc.dev/problems/obligation-not-found',
  obligationOfAnotherCustomer: 'https://my-api-doc.dev/problems/obligation-of-another-customer',
  obligationNotFirm: 'https://my-api-doc.dev/problems/obligation-not-firm',
  proformaSettledFromAnotherAccount:
    'https://my-api-doc.dev/problems/proforma-settled-from-another-account',
  /** Amounts: zero or less, more than the receipt, the obligation or the credit has. */
  settlementAmountZero: 'https://my-api-doc.dev/problems/settlement-amount-zero',
  receiptAmountExceeded: 'https://my-api-doc.dev/problems/receipt-amount-exceeded',
  obligationAmountExceeded: 'https://my-api-doc.dev/problems/obligation-amount-exceeded',
  creditBalanceExceeded: 'https://my-api-doc.dev/problems/credit-balance-exceeded',
  /** The undos. */
  settlementNotFound: 'https://my-api-doc.dev/problems/settlement-not-found',
  settlementAlreadyUndone: 'https://my-api-doc.dev/problems/settlement-already-undone',
  creditAlreadySpent: 'https://my-api-doc.dev/problems/credit-already-spent',
  /** Finance area 7 — a sales return's decision: which return (404), what the page showed of it
   * (409), why it can't be decided, and its amounts. */
  returnNotFound: 'https://my-api-doc.dev/problems/return-not-found',
  returnAmountChanged: 'https://my-api-doc.dev/problems/return-amount-changed',
  returnAlreadyDecided: 'https://my-api-doc.dev/problems/return-already-decided',
  returnBeforeStart: 'https://my-api-doc.dev/problems/return-before-start',
  returnInvoiceNotConverted: 'https://my-api-doc.dev/problems/return-invoice-not-converted',
  returnInvoiceWithoutTerms: 'https://my-api-doc.dev/problems/return-invoice-without-terms',
  returnChequeUndecided: 'https://my-api-doc.dev/problems/return-cheque-undecided',
  /** An obligation the decision names that the returned invoice's own terms don't have. */
  invoiceObligationNotFound: 'https://my-api-doc.dev/problems/invoice-obligation-not-found',
  returnReductionMismatch: 'https://my-api-doc.dev/problems/return-reduction-mismatch',
  returnForecastAmountInvalid: 'https://my-api-doc.dev/problems/return-forecast-amount-invalid',
  returnForecastBeforeReturn: 'https://my-api-doc.dev/problems/return-forecast-before-return',
  /** Its undo. */
  returnDecisionNotFound: 'https://my-api-doc.dev/problems/return-decision-not-found',
  returnedForecastConverted: 'https://my-api-doc.dev/problems/returned-forecast-converted',
  /** A conversion's undo, or a write of an invoice's terms, while a return of it is decided. */
  invoiceReturnDecided: 'https://my-api-doc.dev/problems/invoice-return-decided',
  /** The triage of a receipt: allocated to sales, or set aside. */
  receiptHasSettlements: 'https://my-api-doc.dev/problems/receipt-has-settlements',
  receiptAlreadySetAside: 'https://my-api-doc.dev/problems/receipt-already-set-aside',
  receiptAlreadyToSales: 'https://my-api-doc.dev/problems/receipt-already-to-sales',
  /** Finance area 5 — a bounced cheque: allocated or moved to credit while the bounce is in force
   * (`chequeBounced`); decided on when it did not bounce, when nothing active comes from it, or
   * when this bounce already awaits collection. */
  chequeBounced: 'https://my-api-doc.dev/problems/cheque-bounced',
  chequeNotBounced: 'https://my-api-doc.dev/problems/cheque-not-bounced',
  bouncedChequeUnused: 'https://my-api-doc.dev/problems/bounced-cheque-unused',
  chequeAlreadyAwaiting: 'https://my-api-doc.dev/problems/cheque-already-awaiting',
  /** The opening credit set below what is already spent. */
  creditBalanceNegative: 'https://my-api-doc.dev/problems/credit-balance-negative',
  /** Shift programs: a start before the current shift ends, or at no shift's end. */
  shiftProgramStartsTooEarly: 'https://my-api-doc.dev/problems/shift-program-starts-too-early',
  /** Two shifts of one day overlap (`first`, `second`; `dayIndex` from 1, or `date`). */
  shiftsOverlap: 'https://my-api-doc.dev/problems/shifts-overlap',
  /** A shift runs past its day's end (`shift`; `dayIndex` from 1, or `date`). */
  shiftOutsideDay: 'https://my-api-doc.dev/problems/shift-outside-day',
  /** An edit or a cancellation of a program that has started. */
  shiftProgramAlreadyStarted: 'https://my-api-doc.dev/problems/shift-program-already-started',
  /** A day's correction that changes the shift running now. */
  currentShiftCannotBeCorrected:
    'https://my-api-doc.dev/problems/current-shift-cannot-be-corrected',
  /** A correction of a day no program covers (`date`). */
  shiftDayNotFound: 'https://my-api-doc.dev/problems/shift-day-not-found',
} as const;

/** One entry of a validation error's `errors` array. `field` matches the DTO property name. */
export interface FieldProblem {
  readonly field?: string;
  readonly message?: string;
}

/**
 * An RFC 9457 problem document. Only `type` is guaranteed present — the backend's `ProblemDetail`
 * always emits `type`, `title` and `status`, and spreads `detail`, `instance` and extension members
 * only when they are defined.
 *
 * **Branch on `type`, never on `detail`.** `detail` is optional per RFC 9457 and its wording belongs
 * to the server; `type` is the stable identifier. Clients should assert on `type` for the same
 * reason.
 */
export interface ProblemDetails {
  readonly type: string;
  readonly title?: string;
  readonly status?: number;
  readonly detail?: string;
  /** `validation-error` only. */
  readonly errors?: readonly FieldProblem[];
  /** `user-already-exists` only. */
  readonly email?: string;
  /** `component-name-already-exists`, `material-name-already-exists`, and the product
   * classification's `…-name-taken` — the colliding name. */
  readonly name?: string;
  /** `product-tree-code-taken` — the colliding code. */
  readonly code?: string;
  /** `product-tree-parent-full` — the full folder, `null` for the root. */
  readonly folderId?: string | null;
  /** `product-full-name-taken` — the colliding full name. */
  readonly fullName?: string;
  /** `entity-not-found` — the id that names nothing. */
  readonly entityId?: string;
  /** The product classification's refusals naming an attribute, and a value of it. */
  readonly attributeName?: string;
  readonly valueName?: string;
  /** `product-full-names-clash`, `product-family-attribute-values-missing` — full names;
   * `product-classification-change-unconfirmed` — the products' changes. */
  readonly products?: readonly unknown[];
  /** `product-family-structure-incomplete` — each branch, «مس › 0.52». */
  readonly branches?: readonly string[];
  /** `delivery-in-use` — the titles of the terms that follow the delivery. */
  readonly terms?: readonly string[];
  /** `obligation-settled` (finance area 4) — the titles of the settled obligations. */
  readonly obligations?: readonly string[];
  /** `mi-code-already-exists` — the colliding MI code. */
  readonly miCode?: string;
  /** `mi-composition-duplicate-entry` — the component named twice (or holding the material). */
  readonly componentName?: string;
  /** `mi-composition-duplicate-entry` — the material named twice in one component. */
  readonly materialName?: string;
  /** `material-import-has-invalid-rows` only — each refused row with its error codes. */
  readonly rows?: readonly InvalidImportRowProblem[];
  /** `record-has-dependents` only — what kind of record was refused, and which kinds of record
   * reference it. */
  readonly recordType?: string;
  readonly dependents?: readonly DependentsProblem[];
  /** `standard-weight-required` — each standard BOM an added line lacks a weight on;
   * `standard-bom-weight-missing` — each line of the MI without a weight. */
  readonly missing?: readonly MissingStandardWeightProblem[];
  /** `standard-weight-required` only — weights naming a standard BOM not of the MI. */
  readonly unknownStandardBomIds?: readonly string[];
  /** `shifts-overlap`, `shift-outside-day` — the cycle day, from 1, or a corrected day's Jalali
   * date; and the shifts by name. */
  readonly dayIndex?: number;
  readonly date?: string;
  readonly first?: string;
  readonly second?: string;
  readonly shift?: string;
}

/** One entry of `standard-weight-required`'s `missing` (a standard BOM named by when it was
 * registered), or of `standard-bom-weight-missing`'s (no standard BOM: the line alone). */
export interface MissingStandardWeightProblem {
  readonly standardBomId?: string;
  readonly registeredAt?: string;
  readonly componentName?: string;
  readonly materialName?: string;
}

/** One entry of `record-has-dependents`'s `dependents`: a kind of referencing record, how many,
 * and their names (product names, MI codes, order numbers, equipment names). */
export interface DependentsProblem {
  readonly kind?: string;
  readonly count?: number;
  readonly names?: readonly string[];
}

/** One entry of `material-import-has-invalid-rows`'s `rows`. */
export interface InvalidImportRowProblem {
  readonly row?: number;
  readonly name?: string;
  readonly code?: string;
  readonly errors?: readonly string[];
}

/**
 * Narrows an unknown thrown value to a problem document, or `undefined` when it is not one.
 *
 * Everything a caller can be handed goes through here, and most of it is not a problem document: a
 * network failure (`status: 0`, `error` is a `ProgressEvent`), an HTML error page from a proxy, or a
 * plain `Error` thrown by our own code. `HttpClient` parses a JSON body into `error` regardless of
 * the `application/problem+json` content type, so the guard has to be on the shape rather than the
 * header.
 */
export function toProblemDetails(error: unknown): ProblemDetails | undefined {
  if (!(error instanceof HttpErrorResponse)) {
    return undefined;
  }

  const body: unknown = error.error;
  if (typeof body !== 'object' || body === null) {
    return undefined;
  }

  // A network failure hands us a `ProgressEvent`, and `Event.type` is a string — `'error'`. That
  // collides exactly with the member we key off, so a shape check alone would happily report a
  // dropped connection as a problem document of type "error". Rule out events explicitly.
  if (body instanceof Event) {
    return undefined;
  }

  const type: unknown = (body as { type?: unknown }).type;
  return typeof type === 'string' ? (body as ProblemDetails) : undefined;
}
