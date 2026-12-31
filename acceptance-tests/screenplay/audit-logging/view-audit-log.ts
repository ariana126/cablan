import { Question, QuestionAdapter, Task } from '@serenity-js/core';
import {
  contain,
  Ensure,
  equals,
  isGreaterThan,
  not,
} from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';

/**
 * Domain layer for "مشاهده گزارش رویدادهای سیستم" (`viewing-audit-log.feature`) — the list/filter
 * half. Every scenario in this feature is API-voiced in substance even where its `When` reads
 * actively ("... مشاهده می کند"): there is no audit-log page in the frontend yet (no route, no
 * markup) for this suite's UI door to drive, and the dispatch this automation was written against
 * describes the feature purely in terms of its HTTP contract. `POST /api/audit-log` is itself an
 * unusual shape for a "list" endpoint (a POST, not a GET) — a query-by-body design, presumably
 * because a filter set this rich (four independent, AND-combined optional fields plus pagination)
 * doesn't fit comfortably in query-string params; the contract is taken as given, not questioned
 * here.
 */

export type AuditRecordType =
  | 'User'
  | 'Product'
  /** Issue #152: the setting «ثبت محصول موقت» itself. */
  | 'TemporaryProductRegistration'
  | 'Component'
  | 'Material'
  | 'StandardBom'
  /** MI (plan `2026-12-07-manufacturing-information.md`), «روش تولید». */
  | 'ManufacturingInstruction'
  | 'Bom'
  | 'MaterialImport'
  | 'Equipment'
  | 'MaintenanceActivity'
  | 'PmPlanItem'
  | 'MaintenanceExecution'
  /** Finance area 1: a pro-forma's status moves, keyed by its Nosa reference; System Admin only. */
  | 'Proforma'
  /** A shift program, and the correction of a day's shifts. */
  | 'ShiftProgram';

export type AuditAction =
  | 'Registered'
  | 'Edited'
  | 'Deleted'
  | 'Approved'
  | 'Rejected'
  | 'ReturnedToPending'
  | 'Imported'
  | 'Reverted'
  /** Retired equipment put back in service (issue #110). */
  | 'Reactivated'
  /** Issue #152: temporary product registration switched on / off, and a temporary product
   * registered (which is not also `Registered`). */
  | 'Activated'
  | 'Deactivated'
  | 'RegisteredTemporarily'
  /** A product without a family given one. */
  | 'Classified'
  /** Finance area 1: a pro-forma voided, closed, reopened (approve and step back reuse `Approved`
   * and `ReturnedToPending`). */
  | 'Voided'
  | 'Closed'
  | 'Reopened'
  /** A shift program cancelled before it started, and a day's shifts corrected. */
  | 'Cancelled'
  | 'DayCorrected';

/** A shift of a shift day: «شب» of `1405/10/16` (Jalali). */
export interface AuditLogShift {
  date: string;
  name: string;
}

export interface AuditLogEntry {
  id: string;
  occurredAt: string;
  actorName: string;
  recordType: AuditRecordType;
  recordId: string;
  action: AuditAction;
  /** `null` before the first shift program. */
  shift: AuditLogShift | null;
}

interface AuditLogListResponse {
  items: AuditLogEntry[];
  total: number;
}

export interface AuditLogFilters {
  actorName?: string;
  recordId?: string;
  /** ISO instant. */
  from?: string;
  /** ISO instant — the backend treats this as inclusive of that whole calendar day, regardless of
   * the time-of-day given (per the HTTP contract this automation was written against), so no
   * "expand to end of day" adjustment happens on this side. */
  to?: string;
  /** An empty list matches nothing. */
  shifts?: AuditLogShift[];
  page?: number;
  pageSize?: number;
}

/** Generous enough to cover every event this feature's own background/fixtures ever produce
 * (including the handful of unavoidable side-effect events documented in
 * `screenplay/audit-logging/audit-log-fixtures.ts`'s own module comment) without needing a second
 * page, for scenarios that don't care about pagination itself. */
const DEFAULT_PAGE_SIZE = 20;

/** The request's `filters` object: `actors` is an array on the wire (a single `actorName` here
 * becomes a one-element selection), and a key left out stays unfiltered. */
const wireFiltersFrom = (filters: AuditLogFilters) => ({
  ...(filters.actorName !== undefined ? { actors: [filters.actorName] } : {}),
  ...(filters.recordId !== undefined ? { recordId: filters.recordId } : {}),
  ...(filters.from !== undefined ? { from: filters.from } : {}),
  ...(filters.to !== undefined ? { to: filters.to } : {}),
  ...(filters.shifts !== undefined ? { shifts: filters.shifts } : {}),
});

const hasAnyFilter = (filters: AuditLogFilters): boolean =>
  Object.keys(wireFiltersFrom(filters)).length > 0;

export const ViewAuditLog = {
  /** "یاشار لیست رویدادهای سیستم را [بدون فیلتر|با فیلتر ...] مشاهده می کند" / "... تلاش می کند
   * لیست رویدادهای سیستم را مشاهده کند" — the one door this feature has. `filters` are all
   * optional and AND-combined server-side; omitting a key here (rather than sending it as
   * `undefined`) is what leaves that filter unset on the wire. */
  viaApiUsing: (filters: AuditLogFilters = {}): Task =>
    Task.where(
      '#actor views the system audit log',
      Send.a(
        PostRequest.to('audit-log').with(
          Question.fromObject({
            page: filters.page ?? 1,
            pageSize: filters.pageSize ?? DEFAULT_PAGE_SIZE,
            ...(hasAnyFilter(filters)
              ? { filters: wireFiltersFrom(filters) }
              : {}),
          }),
        ),
      ),
    ),
};

/** The list from the last `ViewAuditLog.viaApiUsing(...)` — call that first. */
export const TheAuditLogItems = (): QuestionAdapter<AuditLogEntry[]> =>
  LastResponse.body<AuditLogListResponse>().items;

interface IdentifyingFields {
  actorName: string;
  recordType: AuditRecordType;
  recordId: string;
  action: AuditAction;
}

const identifyingFieldsOf = (entry: AuditLogEntry): IdentifyingFields => ({
  actorName: entry.actorName,
  recordType: entry.recordType,
  recordId: entry.recordId,
  action: entry.action,
});

/** The first `length` items' identifying fields (actor/type/record id/action — never `id` or
 * `occurredAt`, which are opaque, backend-generated values no scenario asserts literally). */
const TheFirstItemsIdentifyingFields = (
  length: number,
): QuestionAdapter<IdentifyingFields[]> =>
  Question.about(
    `the first ${length} audit log items' identifying fields`,
    async (actor) => {
      const items = await actor.answer(TheAuditLogItems());
      return items.slice(0, length).map(identifyingFieldsOf);
    },
  );

/** "رویدادهای ردیف زیر از جدیدترین به قدیمی ترین نمایش داده شود" — a PREFIX match (the first
 * `expected.length` items, in order) rather than a full-list equality: this feature's own
 * background can't avoid producing a handful of side-effect audit events of its own (see
 * `audit-log-fixtures.ts`'s own module comment on why), and this is what keeps the check meaningful
 * without requiring the caller to account for every last one of them — they're all deliberately
 * dated OLDER than every row this feature's scenarios actually track, so they only ever show up
 * PAST the expected prefix, never inside it. */
export const EnsureAuditEventsShownInOrder = (
  expected: IdentifyingFields[],
): Task =>
  Task.where(
    '#actor ensures the audit events are shown in the expected order, newest first',
    Ensure.that(
      TheFirstItemsIdentifyingFields(expected.length),
      equals(expected),
    ),
  );

const normalized = (row: IdentifyingFields): string =>
  `${row.actorName}|${row.recordType}|${row.recordId}|${row.action}`;

/** Order-independent, unlike `TheFirstItemsIdentifyingFields` — sorted so two differently-ordered
 * but equal sets compare equal. */
const TheNormalizedSortedItems = (): QuestionAdapter<string[]> =>
  Question.about(
    'the audit log items, normalized and sorted',
    async (actor) => {
      const items = await actor.answer(TheAuditLogItems());
      return items.map((item) => normalized(identifyingFieldsOf(item))).sort();
    },
  );

/** "فقط رویدادهای ردیف «...» نمایش داده شود" — the filtering rule's own assertion: every expected
 * row is present, order not asserted (the rule is about which events match a filter, not about
 * their order — `EnsureAuditEventsShownInOrder` above is the one dedicated ordering check).
 * Deliberately NOT exact-set equality, for the same reason `EnsureAuditEventsShownInOrder`'s own
 * check is a prefix rather than a full-list one: this feature's own background can't avoid
 * producing a handful of side-effect audit events of its own (see `audit-log-fixtures.ts`'s own
 * module comment on why — registering مصطفی's own account, a throwaway user, a throwaway
 * component), and a broad-enough filter (e.g. plain "کاربر: مصطفی", with no `شناسه رکورد`/date
 * narrowing it further) can legitimately also match one of those alongside the row(s) a scenario
 * actually expects. Checking that every expected row is PRESENT — rather than that the actual set
 * equals it exactly — is what keeps the check meaningful without requiring the caller to account
 * for every last one of them.
 *
 * `absent` are rows that must not be shown, for a caller whose rows are told apart by a record id of
 * their own (`audit-log-fixtures.ts#theStagedRowsOtherThan`). */
export const EnsureOnlyAuditEventsShown = (
  expected: IdentifyingFields[],
  absent: IdentifyingFields[] = [],
): Task =>
  Task.where(
    '#actor ensures the expected audit events are shown',
    ...(absent.length > 0
      ? [Ensure.that(LastResponse.status(), equals(200))]
      : []),
    ...expected.map((row) =>
      Ensure.that(TheNormalizedSortedItems(), contain(normalized(row))),
    ),
    ...absent.map((row) =>
      Ensure.that(TheNormalizedSortedItems(), not(contain(normalized(row)))),
    ),
  );

/** «رویدادهای سیستم به او نشان داده شود» (issue #130, the factory manager reads the audit log) — the
 * request was answered, and with the events: every row the background registered is among them.
 * Presence, not order — ordering is `EnsureAuditEventsShownInOrder`'s rule. */
export const EnsureAuditLogWasDisplayed = (
  expected: IdentifyingFields[],
): Task =>
  Task.where(
    '#actor ensures the audit log was displayed',
    Ensure.that(LastResponse.status(), equals(200)),
    EnsureOnlyAuditEventsShown(expected),
  );

/** "رویدادهای سیستم نمایش داده نشود" — the access-denied rule's own assertion. Through the API
 * (this feature's only door — see this module's own comment), asserting what the caller actually
 * received is the failed response itself, mirroring
 * `screenplay/authentication/view-user-list.ts#EnsureUserListWasNotDisplayed`. */
export const EnsureAuditLogWasNotDisplayed = (): Task =>
  Task.where(
    '#actor ensures the audit log was not displayed',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );

/** «نوع رکورد» as the Gherkin writes it, to the wire `recordType`. */
const RECORD_TYPE_BY_LABEL: Record<string, AuditRecordType> = {
  'روش تولید (MI)': 'ManufacturingInstruction',
  پیش‌فاکتور: 'Proforma',
  'برنامه شیفت': 'ShiftProgram',
};

export const auditRecordTypeFor = (label: string): AuditRecordType => {
  const recordType = RECORD_TYPE_BY_LABEL[label];
  if (!recordType) {
    throw new Error(
      `"${label}" is not a known record type label (expected one of: ` +
        `${Object.keys(RECORD_TYPE_BY_LABEL).join(', ')}).`,
    );
  }
  return recordType;
};

/** «نوع رویداد» as the audit-log list labels it, to the wire `action` — only the labels this
 * feature's tables use. */
const auditActionByLabel: Record<string, AuditAction> = {
  ویرایش: 'Edited',
  تایید: 'Approved',
  'عدم تایید': 'Rejected',
  'بازگشت به در انتظار تایید': 'ReturnedToPending',
};

export const auditActionFor = (label: string): AuditAction => {
  const action = auditActionByLabel[label];
  if (!action) {
    throw new Error(
      `"${label}" is not a known audit event type (expected one of: ` +
        `${Object.keys(auditActionByLabel).join(', ')}).`,
    );
  }
  return action;
};

export interface ActorAndAction {
  actorName: string;
  action: AuditAction;
}

const TheFirstItemsActorsAndActions = (
  length: number,
): QuestionAdapter<ActorAndAction[]> =>
  Question.about(
    `the first ${length} audit log items' actors and actions`,
    async (actor) => {
      const items = await actor.answer(TheAuditLogItems());
      return items
        .slice(0, length)
        .map(({ actorName, action }) => ({ actorName, action }));
    },
  );

/** "آخرین رویدادهای آن آنالیز روزانه از جدیدترین به قدیمی ترین به صورت زیر باشد" / "آخرین رویداد
 * آن آنالیز روزانه، رویداد ... توسط ... باشد" — a prefix match on the list just viewed, which the
 * step's `When` already narrowed to that daily BOM's record id. Order matters here: entries sharing
 * one instant (the edit and the return to pending it causes) must still come out newest first. */
export const EnsureLatestAuditEventsAre = (expected: ActorAndAction[]): Task =>
  Task.where(
    '#actor ensures the latest audit events are as expected, newest first',
    Ensure.that(
      TheFirstItemsActorsAndActions(expected.length),
      equals(expected),
    ),
  );

const TheActionsShown = (): QuestionAdapter<AuditAction[]> =>
  Question.about('the actions of the audit log items shown', async (actor) =>
    (await actor.answer(TheAuditLogItems())).map((item) => item.action),
  );

/** "هیچ رویداد بازگشت به در انتظار تایید برای آن آنالیز روزانه ثبت نشده باشد" — on the list just
 * viewed. The
 * response status is checked first: a refused request has no items and would pass vacuously. */
export const EnsureNoAuditEventOfAction = (action: AuditAction): Task =>
  Task.where(
    `#actor ensures no "${action}" audit event was recorded`,
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(TheActionsShown(), not(contain(action))),
  );
