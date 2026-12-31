import { Injectable, inject } from '@angular/core';
import { map, Observable } from 'rxjs';

import {
  AuditLogControllerChanges200,
  AuditLogControllerChanges200ChangesItem,
  AuditLogControllerFilterOptions200,
  AuditLogControllerList200ItemsItem,
  AuditLogFiltersDto,
  ListAuditLogDto,
} from '../../api/model';
import { AuditLogService } from '../../api/audit-log/audit-log.service';

/** The record types the audit log knows about — kept as a plain string union rather than the
 * generated (deeply nested, orval-named) enum, so nothing in `features/audit-log` has to import a
 * type named after an inline response schema. `MaterialImport` is one bulk import of materials from
 * the accounting Excel; its `recordId` is the import's id. */
export type AppRecordType =
  | 'User'
  | 'Product'
  | 'Component'
  | 'Material'
  /** An MI («روش تولید»), the recipe of one product variation. */
  | 'ManufacturingInstruction'
  | 'StandardBom'
  | 'Bom'
  /** An order and the MI codes assigned to it (issue #101). */
  | 'Order'
  | 'MaterialImport'
  | 'Equipment'
  | 'MaintenanceActivity'
  | 'PmPlanItem'
  | 'MaintenanceExecution'
  /** Issue #119: the QC catalog's activities, and the records of their execution. */
  | 'QcActivity'
  | 'QcExecution'
  /** The product tree's folders (product tree design). */
  | 'ProductFolder'
  /** The product classification (issue #149): families, and attributes with their values. */
  | 'ProductFamily'
  | 'ProductAttribute'
  /** The switch for registering temporary products (issue #152). */
  | 'TemporaryProductRegistration'
  /** Finance areas 1 and 2: a pro-forma's commercial status moved, its terms or schedule saved. */
  | 'Proforma'
  | 'CustomerAccount'
  /** Finance area 3b: the settlement terms of an invoice without a pro-forma. */
  | 'SalesInvoice'
  /** A shift program, or the correction of one day's shifts. */
  | 'ShiftProgram';

/** The kinds of event the audit log records: the three mutations every record type has, a daily
 * BOM's review — approved, rejected, or sent back to pending by an edit — and a bulk material
 * import, `Imported`, and its undoing, `Reverted`; equipment taken out of service, `Retired`; a PM plan row taken out of its plan for good, `Deactivated`; retired equipment back in service, `Reactivated` (issue #110). `ApprovalRevoked` is no longer recorded
 * (revoking went away with the review), but entries from before still read. */
export type AppAuditAction =
  | 'Registered'
  | 'Edited'
  | 'Deleted'
  | 'Approved'
  | 'Rejected'
  | 'ReturnedToPending'
  | 'ApprovalRevoked'
  | 'Imported'
  | 'Reverted'
  | 'Retired'
  | 'Deactivated'
  | 'Reactivated'
  /** A folder or product moved to another place in the product tree. */
  | 'Moved'
  /** Temporary product registration switched on, and a product registered by it (issue #152). */
  | 'Activated'
  | 'RegisteredTemporarily'
  /** A product without a family given one in place. */
  | 'Classified'
  /** Finance area 1: a pro-forma voided, closed, and reopened (its approval and step back reuse
   * `Approved` and `ReturnedToPending`). */
  | 'Voided'
  | 'Closed'
  | 'Reopened'
  /** Finance area 2: a pro-forma's settlement terms and delivery schedule, first saved or changed. */
  | 'TermsRegistered'
  | 'TermsChanged'
  | 'DeliveriesRegistered'
  | 'DeliveriesChanged'
  /** Finance area 3: an invoice of a pro-forma converted to firm obligations, and undone. */
  | 'InvoiceConverted'
  | 'ConversionUndone'
  | 'ReceiptAllocated'
  | 'AllocationUndone'
  | 'MovedToCredit'
  | 'CreditMoveUndone'
  | 'CreditSpent'
  | 'CreditSpendUndone'
  /** The triage of a receipt; `ReceiptBroughtBack` is in old entries only. */
  | 'ReceiptAllocatedToSales'
  | 'ReceiptSetAside'
  | 'ReceiptBroughtBack'
  | 'OpeningCreditSet'
  /** A customer's debt from before finance's start date, recorded or undone. */
  | 'OpeningObligationsRecorded'
  | 'OpeningObligationUndone'
  /** Finance area 5: a bounced cheque's settlements undone, or the cheque left awaiting collection. */
  | 'ChequeReturnedToUnpaid'
  | 'ChequeAwaitingCollection'
  | 'InvoiceTermsRegistered'
  | 'InvoiceTermsChanged'
  | 'InvoiceTermsRemoved'
  /** Finance area 7: a sales return decided, and the decision undone. */
  | 'ReturnDecided'
  | 'ReturnDecisionUndone'
  /** Finance area 7b: a pro-forma's links, and what ending or reopening one did on the customer's account. */
  | 'LinkedAsReplacement'
  | 'LinkedAsAddOn'
  | 'LinkRemoved'
  | 'ProformaMoneyFreed'
  | 'ReleaseUndone'
  /** A shift program taken back before it started, and one day's shifts corrected. */
  | 'Cancelled'
  | 'DayCorrected';

/** One shift of one day: the day's Jalali date, `1405/10/16` in Latin digits, and the shift's name. */
export interface AppShiftRef {
  readonly date: string;
  readonly name: string;
}

/** One row of the audit log — every field always present, unlike the generated response item. */
export interface AppAuditLogEntry {
  readonly id: string;
  readonly occurredAt: string;
  readonly actorName: string;
  readonly recordType: AppRecordType;
  readonly recordId: string;
  readonly action: AppAuditAction;
  /** The factory shift it happened in, by the calendar as it is now; `null` where no program covers it. */
  readonly shift: AppShiftRef | null;
}

export interface AppAuditLogPage {
  readonly items: AppAuditLogEntry[];
  readonly total: number;
}

/** Every field optional and AND-combined server-side. For the three list fields an absent key means
 * "unfiltered" and an empty array means "match nothing" — the gateway forwards both as given. */
export interface AppAuditLogFilters {
  readonly actors?: readonly string[];
  readonly recordTypes?: readonly AppRecordType[];
  readonly actions?: readonly AppAuditAction[];
  readonly recordId?: string;
  readonly from?: string;
  readonly to?: string;
  readonly shift?: AppShiftRef;
}

/** Every distinct value the log holds for the three list-valued filters, unfiltered. */
export interface AppAuditLogFilterOptions {
  readonly actors: string[];
  readonly recordTypes: AppRecordType[];
  readonly actions: AppAuditAction[];
}

/**
 * One field-level line of a single audit-log entry. Every action carries them: an `Edited` entry has
 * one `before → after` line per changed field, a `Registered` entry one `'' → value` line per field
 * it was registered with, and a `Deleted` entry one `value → ''` line per field it held. A
 * composition (a product's, standard BOM's or BOM's components) contributes one `component` line per
 * component. An empty side is `''` here; turning that into a placeholder is the view's job.
 */
export interface AppAuditLogChange {
  readonly field: string;
  readonly previousValue: string;
  readonly newValue: string;
}

/**
 * The reference an entry's record is identified by — today a daily BOM's tracking number on its
 * review entries (`Approved`, `Rejected`, `ReturnedToPending`, and the older `ApprovalRevoked`:
 * `{ field: 'trackingNumber', value: 'TRK-3005' }`), since a review changes no field that would
 * otherwise name the BOM. `field` is a key in the same
 * vocabulary as `AppAuditLogChange.field`.
 */
export interface AppAuditLogSubject {
  readonly field: string;
  readonly value: string;
}

/** A single entry's drill-in: its field-level changes, and its subject — `null` when it has none. */
export interface AppAuditLogChanges {
  readonly changes: AppAuditLogChange[];
  readonly subject: AppAuditLogSubject | null;
}

function toListDto(page: number, pageSize: number, filters?: AppAuditLogFilters): ListAuditLogDto {
  const dto: ListAuditLogDto = { page, pageSize };
  if (filters === undefined) {
    return dto;
  }

  const wire: AuditLogFiltersDto = {};
  if (filters.actors !== undefined) {
    wire.actors = [...filters.actors];
  }
  if (filters.recordTypes !== undefined) {
    wire.recordTypes = [...filters.recordTypes];
  }
  if (filters.actions !== undefined) {
    wire.actions = [...filters.actions];
  }
  if (filters.recordId !== undefined) {
    wire.recordId = filters.recordId;
  }
  if (filters.from !== undefined) {
    wire.from = filters.from;
  }
  if (filters.to !== undefined) {
    wire.to = filters.to;
  }
  if (filters.shift !== undefined) {
    wire.shift = { date: filters.shift.date, name: filters.shift.name };
  }

  if (Object.keys(wire).length > 0) {
    dto.filters = wire;
  }
  return dto;
}

function toAppAuditLogEntry(item: AuditLogControllerList200ItemsItem): AppAuditLogEntry {
  return {
    id: item.id ?? '',
    occurredAt: item.occurredAt ?? '',
    actorName: item.actorName ?? '',
    recordType: (item.recordType ?? 'User') as AppRecordType,
    recordId: item.recordId ?? '',
    action: (item.action ?? 'Registered') as AppAuditAction,
    shift: item.shift ?? null,
  };
}

function toAppAuditLogChange(item: AuditLogControllerChanges200ChangesItem): AppAuditLogChange {
  return {
    field: item.field ?? '',
    previousValue: item.previousValue ?? '',
    newValue: item.newValue ?? '',
  };
}

function toAppAuditLogChanges(response: AuditLogControllerChanges200): AppAuditLogChanges {
  const subject = response.subject ?? null;
  return {
    changes: (response.changes ?? []).map(toAppAuditLogChange),
    subject: subject === null ? null : { field: subject.field ?? '', value: subject.value ?? '' },
  };
}

/**
 * System-Admin-only access to the system-wide audit log — every mutating event across every module,
 * newest first. `list` 401s or 403s for anyone else; see `features/audit-log` for how the UI turns
 * that into an access-denied state.
 */
@Injectable({ providedIn: 'root' })
export class AuditLogGateway {
  private readonly api = inject(AuditLogService);

  list(page: number, pageSize: number, filters?: AppAuditLogFilters): Observable<AppAuditLogPage> {
    return this.api.auditLogControllerList(toListDto(page, pageSize, filters)).pipe(
      map((response) => ({
        items: (response.items ?? []).map(toAppAuditLogEntry),
        total: response.total ?? 0,
      })),
    );
  }

  filterOptions(): Observable<AppAuditLogFilterOptions> {
    return this.api.auditLogControllerFilterOptions().pipe(
      map((response: AuditLogControllerFilterOptions200) => ({
        actors: response.actors ?? [],
        recordTypes: (response.recordTypes ?? []) as AppRecordType[],
        actions: (response.actions ?? []) as AppAuditAction[],
      })),
    );
  }

  changes(id: string): Observable<AppAuditLogChanges> {
    return this.api.auditLogControllerChanges(id).pipe(map(toAppAuditLogChanges));
  }
}
