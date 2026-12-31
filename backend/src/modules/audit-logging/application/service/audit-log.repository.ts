import { TimeWindow } from '@framework/application';
import { Identity } from '@framework/domain';

// The finite set this module recognises: every mutating event wired up across
// the source modules maps to exactly one of each. Stored as a
// plain `String` column (see prisma/schema/audit-logging.prisma), the same
// convention `app_user.role` already uses — the finite set is enforced here,
// in the application layer, not by a Prisma enum.
export enum AuditRecordType {
  User = 'User',
  Product = 'Product',
  Component = 'Component',
  Material = 'Material',
  // An MI («روش تولید», ADR 0011): the recipe a product variation is made by.
  ManufacturingInstruction = 'ManufacturingInstruction',
  StandardBom = 'StandardBom',
  Bom = 'Bom',
  // An order and the MI codes assigned to it (issue #101).
  Order = 'Order',
  // A bulk import of materials from the accounting software's Excel (issue
  // #74): one entry per import or reversion, none per material it touched.
  MaterialImport = 'MaterialImport',
  // CMMS (issue #69): equipment, the activity catalog, PM plan items (owned
  // by equipment, audited as records of their own so an entry names the one
  // item it changed) and executions.
  Equipment = 'Equipment',
  MaintenanceActivity = 'MaintenanceActivity',
  PmPlanItem = 'PmPlanItem',
  MaintenanceExecution = 'MaintenanceExecution',
  // Production QC (issue #119): the QC activity catalog and the QC records.
  // An assignment is audited as an edit of its equipment.
  QcActivity = 'QcActivity',
  QcExecution = 'QcExecution',
  // A folder of the product tree.
  ProductFolder = 'ProductFolder',
  // What products are classified by (issue #149).
  ProductFamily = 'ProductFamily',
  ProductAttribute = 'ProductAttribute',
  // The switch that lets temporary products be registered (issue #152): one
  // record for the whole system.
  TemporaryProductRegistration = 'TemporaryProductRegistration',
  // A sales pro-forma's commercial status (finance, area 1); `recordId` is
  // the sales data's reference. Shown to the System Admin only
  // (`recordTypesHiddenFrom`).
  Proforma = 'Proforma',
  // A customer's account in finance (area 4): its allocations, credit and
  // set-asides; `recordId` is the customer's detail code. System Admin only.
  CustomerAccount = 'CustomerAccount',
  // A sales invoice's own settlement terms (finance, area 3b); `recordId` is
  // the sales data's reference. System Admin only.
  SalesInvoice = 'SalesInvoice',
  // The factory's shift programs («برنامه شیفت»). The correction of a single
  // day goes under it too; `recordId` is then the correction's id.
  ShiftProgram = 'ShiftProgram',
}

export enum AuditAction {
  Registered = 'Registered',
  Edited = 'Edited',
  Deleted = 'Deleted',
  // A daily BOM's review: approved, rejected, or sent back to pending by an
  // edit. Not `Edited`: a review is a decision about the record, not a change
  // to its content — so an edit of a reviewed BOM is an `Edited` entry
  // followed by its own `ReturnedToPending` entry.
  Approved = 'Approved',
  Rejected = 'Rejected',
  ReturnedToPending = 'ReturnedToPending',
  // No longer written: daily BOMs lost "revoke approval" in issue #61. Kept
  // because entries written before then carry it, and the list must still
  // read and filter them.
  ApprovalRevoked = 'ApprovalRevoked',
  // A material import's two actions: applied, then possibly undone.
  Imported = 'Imported',
  Reverted = 'Reverted',
  // Equipment taken out of service (issue #69): kept, never deleted, so its
  // history stays — not `Deleted`.
  Retired = 'Retired',
  // A PM plan item deactivated (issue #91): kept read-only with its schedule
  // and executions, never deleted — so not `Deleted`. Its lines read like a
  // deletion's (`equipment`/`activity` → `''`). Also the registration of
  // temporary products switched off (issue #152), without lines.
  Deactivated = 'Deactivated',
  // Retired equipment back in service (issue #110). Its lines read like a
  // registration's (`name` `''` → name), plus one `firstDueDate:<activity>`
  // line per row given a new first due date.
  Reactivated = 'Reactivated',
  // A product tree folder, or a product, moved to another folder. Its lines
  // are the parent's (a folder's) or the full name and code's (a product's)
  // before and after.
  Moved = 'Moved',
  // The registration of temporary products switched on (issue #152), without
  // lines. Its opposite is `Deactivated`.
  Activated = 'Activated',
  // A product registered by its full name alone, without a family (issue
  // #152), so the list tells it from a `Registered` one. The same lines.
  RegisteredTemporarily = 'RegisteredTemporarily',
  // A product without a family given one in place. The lines of an edit, plus
  // its full name and full code.
  Classified = 'Classified',
  // A pro-forma's status moves (finance, area 1): approve is `Approved` and a
  // step back `ReturnedToPending`, as a daily BOM's; these three are its own.
  Voided = 'Voided',
  Closed = 'Closed',
  Reopened = 'Reopened',
  // A save of a pro-forma's settlement terms or delivery schedule (finance,
  // area 2): the first one `…Registered`, every later one `…Changed`.
  TermsRegistered = 'TermsRegistered',
  TermsChanged = 'TermsChanged',
  DeliveriesRegistered = 'DeliveriesRegistered',
  DeliveriesChanged = 'DeliveriesChanged',
  // An invoice converted into firm obligations on a pro-forma, and its undo
  // (finance, area 3).
  InvoiceConverted = 'InvoiceConverted',
  ConversionUndone = 'ConversionUndone',
  // A customer account's writes (finance, area 4), one entry per write.
  ReceiptAllocated = 'ReceiptAllocated',
  AllocationUndone = 'AllocationUndone',
  MovedToCredit = 'MovedToCredit',
  CreditMoveUndone = 'CreditMoveUndone',
  CreditSpent = 'CreditSpent',
  CreditSpendUndone = 'CreditSpendUndone',
  // What the treasurer decided a receipt is for (receipt triage).
  ReceiptAllocatedToSales = 'ReceiptAllocatedToSales',
  ReceiptSetAside = 'ReceiptSetAside',
  // No longer written: a set-aside undone before receipt triage. Older
  // entries carry it.
  ReceiptBroughtBack = 'ReceiptBroughtBack',
  OpeningCreditSet = 'OpeningCreditSet',
  // What a customer owed from before finance's start, recorded on its
  // account, and one of those undone.
  OpeningObligationsRecorded = 'OpeningObligationsRecorded',
  OpeningObligationUndone = 'OpeningObligationUndone',
  // The two decisions on a bounced cheque (finance, area 5).
  ChequeReturnedToUnpaid = 'ChequeReturnedToUnpaid',
  ChequeAwaitingCollection = 'ChequeAwaitingCollection',
  // A sales return decided on the customer's account, and that undone
  // (finance, area 7).
  ReturnDecided = 'ReturnDecided',
  ReturnDecisionUndone = 'ReturnDecisionUndone',
  // The settlement terms of an invoice without a pro-forma (finance, area
  // 3b): saved with none in force, saved again, removed.
  InvoiceTermsRegistered = 'InvoiceTermsRegistered',
  InvoiceTermsChanged = 'InvoiceTermsChanged',
  InvoiceTermsRemoved = 'InvoiceTermsRemoved',
  // Changes of agreement (finance, area 7b): a new pro-forma linked to an
  // old one, and that removed; and, on the customer's account, what a void
  // or a close gave as credit or released, and a release undone by a reopen.
  LinkedAsReplacement = 'LinkedAsReplacement',
  LinkedAsAddOn = 'LinkedAsAddOn',
  LinkRemoved = 'LinkRemoved',
  ProformaMoneyFreed = 'ProformaMoneyFreed',
  ReleaseUndone = 'ReleaseUndone',
  // A shift program called off before it started. Its lines read like a
  // deletion's.
  Cancelled = 'Cancelled',
  // The shifts of one shift day replaced.
  DayCorrected = 'DayCorrected',
}

// A single field-level line — the shape every `*Edited`/`*Renamed` domain
// event this module subscribes to either already carries
// (`StandardBomEdited.changes`, `BomEdited.changes`) or can be built from
// directly, and the shape `AuditSnapshot` renders a `*Registered`/`*Deleted`
// event's snapshot into (`''` → value, value → `''`). See
// `AuditLogProjector` and `audit-snapshot.ts`.
export interface AuditChange {
  readonly field: string;
  readonly previousValue: string;
  readonly newValue: string;
}

// The reference a reader identifies the record by (a daily BOM's
// `trackingNumber`), shown beside an entry's changes rather than among them:
// a reference that did not change is not a change. Optional per entry — only
// a daily BOM's review entries (Approved/Rejected/ReturnedToPending, and the
// retired ApprovalRevoked) carry one today.
export interface AuditSubject {
  readonly field: string;
  readonly value: string;
}

export interface RecordAuditLogEntryInput {
  readonly occurredAt: Date;
  readonly actorId: string;
  readonly actorName: string;
  readonly recordType: AuditRecordType;
  readonly recordId: string;
  readonly action: AuditAction;
  readonly changes: AuditChange[];
  readonly subject: AuditSubject | null;
}

// The list query's own row shape — deliberately without `changes`: see
// `AuditLogRepository.search()`'s own doc comment for why that split is what
// keeps the list query "optimized".
export interface AuditLogEntryRecord {
  readonly id: string;
  readonly occurredAt: Date;
  readonly actorName: string;
  readonly recordType: AuditRecordType;
  readonly recordId: string;
  readonly action: AuditAction;
}

// A filter field left `undefined` means "unfiltered"; a multi-value field
// present as an empty array means "match nothing" — every filter is
// AND-combined, mirroring `BomReportFilters`'s own convention (see
// `boms/application/service/bom-report.repository.ts`). `to` is expected to
// already be the exclusive start-of-next-day boundary computed by
// `ListAuditLogHandler` — this port never interprets calendar days itself,
// it only ever compares instants.
export interface AuditLogFilters {
  readonly actors?: string[];
  readonly recordTypes?: AuditRecordType[];
  // Never matched, whatever `recordTypes` says: the types the reader may not
  // see (`recordTypesHiddenFrom`). Absent or `[]` hides nothing.
  readonly excludedRecordTypes?: AuditRecordType[];
  readonly actions?: AuditAction[];
  readonly recordId?: string;
  readonly from?: Date;
  readonly to?: Date;
  // Within any of these, and within `from`/`to` as well.
  readonly occurredAtWindows?: TimeWindow[];
}

export interface AuditLogSearchCriteria {
  readonly page: number;
  readonly pageSize: number;
  readonly filters: AuditLogFilters;
}

export interface AuditLogSearchResult {
  readonly items: AuditLogEntryRecord[];
  readonly total: number;
}

export interface AuditLogFilterOptionsRecord {
  readonly actors: string[];
  readonly recordTypes: AuditRecordType[];
  readonly actions: AuditAction[];
}

export interface AuditLogChangeRecord {
  readonly field: string;
  readonly previousValue: string;
  readonly newValue: string;
}

export interface AuditLogChangesRecord {
  readonly recordType: AuditRecordType;
  readonly changes: AuditLogChangeRecord[];
  readonly subject: AuditSubject | null;
}

// The read-side port behind both HTTP endpoints
// (`ListAuditLogHandler`/`GetAuditLogChangesHandler`) and the write side
// every `@DomainEventHandler` in `application/event-handlers/` calls through
// `AuditLogProjector`. There is no separate write-model repository/port the
// way every other module has one: this module has no aggregate, so there is
// nothing to `find`/`get`/`save` in the `EntityRepository` sense — `record()`
// is the entire write surface.
export abstract class AuditLogRepository {
  abstract record(entry: RecordAuditLogEntryInput): Promise<void>;

  /**
   * Paginated, filtered, newest-first — entries sharing an `occurredAt` (an
   * edit and the revocation it caused, written in one transaction) come
   * newest-recorded first. Never joins or selects
   * `AuditLogEntryChange` rows — that is what keeps this query "optimized"
   * for a list: a client viewing the
   * list never pays for change rows it isn't displaying.
   */
  abstract search(
    criteria: AuditLogSearchCriteria,
  ): Promise<AuditLogSearchResult>;

  /**
   * Every distinct value currently present for each multi-select filter,
   * unfiltered but for the entries of `excludedRecordTypes` (those the
   * reader may not see) — what populates the client's "excel-style" filter
   * lists.
   */
  abstract filterOptions(
    excludedRecordTypes?: AuditRecordType[],
  ): Promise<AuditLogFilterOptionsRecord>;

  /**
   * Returns `null` when no entry exists with the given id — distinct from an
   * entry that exists but has no changes, which resolves to `changes: []`
   * (the switch of temporary products, whose action says it all, and rows
   * written before entries carried details — see
   * src/modules/audit-logging/CLAUDE.md). Lines come back in the order they
   * were recorded, beside the entry's subject (`null` when it has none) and
   * its record type.
   */
  abstract findChangesByEntryId(
    id: Identity,
  ): Promise<AuditLogChangesRecord | null>;
}
