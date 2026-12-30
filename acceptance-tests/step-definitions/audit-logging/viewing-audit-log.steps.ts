import { Given, When, Then, DataTable } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { realNameFor } from '../../screenplay/common/personas';
import {
  changeMiStandardLengthForTheAuditLog,
  deleteMiForTheAuditLog,
  ensureTheListHoldsAnEventOfType,
  registerMiForTheAuditLog,
  reorderMiForTheAuditLog,
  replaceMaterialOfMiForTheAuditLog,
} from '../../screenplay/audit-logging/mi-audit';
import { namesFrom } from '../../screenplay/bom-registration/manufacturing-instruction';
import { parseJalaliDateTime } from '../../screenplay/common/jalali-datetime';
import {
  everyAuditRow,
  registerAuditLogFixtures,
  theAuditRow,
  theStagedRowsOtherThan,
  theRealRecordIdFor,
} from '../../screenplay/audit-logging/audit-log-fixtures';
import {
  auditEntriesWereStaged,
  isATableOfStagedEntries,
} from '../../screenplay/audit-logging/audit-log-shifts';
import {
  AuditLogFilters,
  auditActionFor,
  EnsureAuditEventsShownInOrder,
  EnsureAuditLogWasDisplayed,
  EnsureAuditLogWasNotDisplayed,
  EnsureLatestAuditEventsAre,
  EnsureNoAuditEventOfAction,
  EnsureOnlyAuditEventsShown,
  ViewAuditLog,
} from '../../screenplay/audit-logging/view-audit-log';
import {
  AuditChangeRow,
  auditValueFor,
  EnsureAuditEventChangesAreExactly,
  EnsureAuditEventSubjectIs,
  EnsureChangesOfAuditEvent,
  EnsureSubjectOfAuditEvent,
  fieldKeyFor,
  registerMultiFieldEditFixture,
  ViewTargetAuditEventDetails,
} from '../../screenplay/audit-logging/audit-log-details';
import {
  approveWithTrackingNumberForTheAuditLog,
  changeTrackingNumberForTheAuditLog,
  confirmPendingDailyBomForTheAuditLog,
  registerPendingDailyBomWithWeightForTheAuditLog,
  rejectWithTrackingNumberForTheAuditLog,
  theAuditEventOfTheApproval,
  theAuditEventOfTheEdit,
  theReturnToPendingCausedByTheEdit,
} from '../../screenplay/audit-logging/approval-audit-fixtures';
import {
  correctAndApproveDailyBomAsAPrecondition,
  thatDailyBom,
} from '../../screenplay/bom-analyzing/daily-bom-approval';
import { statementsAboutMaterialsAre } from '../../screenplay/common/material-statement-context';
import { uploadAsAPrecondition } from '../../screenplay/bom-registration/material-import';
import {
  changeMaterialCodeAsAPrecondition,
  ensureAMaterialIsNamed,
  ensureNameOfMaterialWithCodeIs,
  ensureNoMaterialIsNamed,
  ensureTheMaterialsAreAsBeforeTheFirstImport,
  registerMaterialsAsAPrecondition,
  useMaterialInAnMiAsAPrecondition,
} from '../../screenplay/bom-registration/registered-materials';
import {
  attemptToRevert,
  confirmWithoutRegistrationForTheAuditLog,
  EnsureOnlyTheLatestImportCanBeReverted,
  EnsureTheChangesOfTheLatestAuditEventAre,
  EnsureTheImportCouldNotBeReverted,
  EnsureTheLatestAuditEventIs,
  ensureTheReversionWasLoggedBy,
  importChangeLineFor,
  importForTheAuditLog,
  importOrdinalFor,
  importTwiceForTheAuditLog,
  revertAsAPrecondition,
  RevertMaterialImport,
  theImport,
} from '../../screenplay/audit-logging/material-import-audit';

import {
  correctMaterialForTheAuditLog,
  EnsureTheCorrectionWasLogged,
  EnsureTheRegistrationOfTheCorrectedMaterialStillReads,
  ensureTheListHoldsAnEventLabelled,
} from '../../screenplay/audit-logging/system-admin-exception-audit';
import { asPersona } from '../../screenplay/maintenance-management/maintenance-records';
import {
  DeleteEquipment,
  DeletePlanItem,
  ReactivateEquipment,
} from '../../screenplay/maintenance-management/equipment-lifecycle';
import { DeleteMaintenanceExecution } from '../../screenplay/maintenance-management/pm-execution-deletion';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { proformaMovesAre } from '../../screenplay/common/proforma-audit-context';
import { RecordProformasInNosa } from '../../screenplay/finance/sales-documents';
import { moveTheProformaAsAPrecondition } from '../../screenplay/finance/proforma-status';
import {
  EnsureNoAuditEventOfRecordType,
  EnsureTheLatestAuditEventIsOfType,
} from '../../screenplay/audit-logging/proforma-audit';

const NOT_SET = '-';

/** What viewing-audit-log's pro-forma leaves unstated, and the seeding endpoint requires. */
const UNSTATED_DETAIL_CODE = '02/1/002';
const UNSTATED_FINAL_AMOUNT = 100_000_000;

// Also tells the shared «مواد اولیه «…» با کد «…» در سیستم ثبت شده باشد» that, in this feature, it
// states a precondition (`material-statement-context.ts`). audit-log-shifts says the same sentence of
// entries that differ only in who and when; the table's header tells them apart.
Given('اینکه رویدادهای زیر در سیستم ثبت شده باشند:', (table: DataTable) => {
  statementsAboutMaterialsAre('precondition');
  return isATableOfStagedEntries(table)
    ? auditEntriesWereStaged(table)
    : registerAuditLogFixtures(table);
});

When(
  '{actor} لیست رویدادهای سیستم را بدون فیلتر مشاهده می کند',
  (actor: Actor) => actor.attemptsTo(ViewAuditLog.viaApiUsing()),
);

Then(
  'رویدادهای ردیف زیر از جدیدترین به قدیمی ترین نمایش داده شود',
  (table: DataTable) => {
    const expected = table.rows().map((row) => theAuditRow(Number(row[0])));
    return actorInTheSpotlight().attemptsTo(
      EnsureAuditEventsShownInOrder(expected),
    );
  },
);

const parseDateTimeFilter = (text: string): string =>
  parseJalaliDateTime(text).toISOString();

/** Builds the filter set for both filtering steps below — a value of "-" means "not set". */
const filtersFrom = (fields: {
  actorName?: string;
  recordId?: string;
  from?: string;
  to?: string;
}): AuditLogFilters => {
  const filters: AuditLogFilters = {};
  if (fields.actorName !== undefined && fields.actorName !== NOT_SET) {
    filters.actorName = realNameFor(fields.actorName);
  }
  if (fields.recordId !== undefined && fields.recordId !== NOT_SET) {
    filters.recordId = theRealRecordIdFor(fields.recordId);
  }
  if (fields.from !== undefined && fields.from !== NOT_SET) {
    filters.from = parseDateTimeFilter(fields.from);
  }
  if (fields.to !== undefined && fields.to !== NOT_SET) {
    filters.to = parseDateTimeFilter(fields.to);
  }
  return filters;
};

When(
  '{actor} لیست رویدادهای سیستم را با فیلترهای زیر مشاهده می کند',
  (actor: Actor, table: DataTable) => {
    const hash = table.rowsHash();
    const filters = filtersFrom({
      actorName: hash['کاربر'],
      recordId: hash['شناسه رکورد'],
      from: hash['از تاریخ و زمان'],
      to: hash['تا تاریخ و زمان'],
    });
    return actor.attemptsTo(ViewAuditLog.viaApiUsing(filters));
  },
);

Then('فقط رویدادهای ردیف {string} نمایش داده شود', (csv: string) => {
  const rowNumbers = csv.split(',').map((value) => Number(value.trim()));
  return actorInTheSpotlight().attemptsTo(
    EnsureOnlyAuditEventsShown(
      rowNumbers.map(theAuditRow),
      theStagedRowsOtherThan(rowNumbers),
    ),
  );
});

When(
  '{actor} لیست رویدادهای سیستم را با فیلتر کاربر {string} مشاهده می کند',
  (actor: Actor, actorNameFilter: string) =>
    actor.attemptsTo(
      ViewAuditLog.viaApiUsing({ actorName: realNameFor(actorNameFilter) }),
    ),
);

// Issue #130: the factory manager reads the audit log too. «… را بدون فیلتر مشاهده می کند» is the
// step above; this reads what it was answered.
Then('رویدادهای سیستم به او نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureAuditLogWasDisplayed(everyAuditRow())),
);

When('{actor} تلاش می کند لیست رویدادهای سیستم را مشاهده کند', (actor: Actor) =>
  actor.attemptsTo(ViewAuditLog.viaApiUsing()),
);

Then('رویدادهای سیستم نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureAuditLogWasNotDisplayed()),
);

Given(
  'اینکه رویداد ویرایش زیر با جزئیات تغییرات آن در سیستم ثبت شده باشد:',
  (table: DataTable) => registerMultiFieldEditFixture(table),
);

When('{actor} جزئیات آن رویداد را مشاهده می کند', (actor: Actor) =>
  actor.attemptsTo(ViewTargetAuditEventDetails()),
);

/** A «فیلد | مقدار قبلی | مقدار جدید» table, as the audit log carries it. */
const changesFrom = (table: DataTable): AuditChangeRow[] =>
  table.hashes().map((row) => {
    const field = fieldKeyFor(row['فیلد']);
    return {
      field,
      previousValue: auditValueFor(field, row['مقدار قبلی']),
      newValue: auditValueFor(field, row['مقدار جدید']),
    };
  });

/** The subject a daily BOM's approval events name it by — its tracking number. */
const trackingNumberSubject = (value: string) => ({
  field: fieldKeyFor('شماره ردیابی'),
  value,
});

Then(
  'جزئیات تغییرات آن رویداد به صورت زیر نمایش داده شود',
  (table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureAuditEventChangesAreExactly(changesFrom(table)),
    ),
);

// قانون: تغییر وضعیت تایید آنالیز روزانه ... در گزارش رویدادها ثبت می شود — each precondition
// performs its change through the API and targets the audit event it caused, so the "جزئیات ...
// را مشاهده می کند" step that follows views exactly that one (`approval-audit-fixtures.ts`). The
// actor performing a precondition is named with `{actorName}`: they act behind the scenes.

Given(
  'اینکه {actorName} آنالیز روزانه با شناسه رکورد {string} و شماره ردیابی {string} را تایید کرده باشد',
  (approverName: string, placeholder: string, trackingNumber: string) =>
    approveWithTrackingNumberForTheAuditLog(
      placeholder,
      trackingNumber,
      approverName,
    ),
);

Given(
  'اینکه آنالیز روزانه با شناسه رکورد {string} و شماره ردیابی {string} توسط {actorName} تایید شده باشد',
  (placeholder: string, trackingNumber: string, approverName: string) =>
    approveWithTrackingNumberForTheAuditLog(
      placeholder,
      trackingNumber,
      approverName,
    ),
);

Given(
  'اینکه {actorName} آنالیز روزانه با شناسه رکورد {string} و شماره ردیابی {string} را با دلیل {string} عدم تایید کرده باشد',
  (
    reviewerName: string,
    placeholder: string,
    trackingNumber: string,
    reason: string,
  ) =>
    rejectWithTrackingNumberForTheAuditLog(
      placeholder,
      trackingNumber,
      reviewerName,
      reason,
    ),
);

Given(
  'اینکه آنالیز روزانه با شناسه رکورد {string} و شماره ردیابی {string} توسط {actorName} با دلیل {string} عدم تایید شده باشد',
  (
    placeholder: string,
    trackingNumber: string,
    reviewerName: string,
    reason: string,
  ) =>
    rejectWithTrackingNumberForTheAuditLog(
      placeholder,
      trackingNumber,
      reviewerName,
      reason,
    ),
);

Then('شماره ردیابی آنالیز مربوط به آن رویداد {string} باشد', (value: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureAuditEventSubjectIs(trackingNumberSubject(value)),
  ),
);

// قانون: ویرایش و سپس تایید توسط مدیر بازرسی ... / بازگشت به در انتظار تایید در اثر ویرایش ... — the
// precondition just before the change takes a baseline of the daily BOM's events, so the `Then`s
// can name "رویداد ویرایش", "رویداد تایید" and "رویداد بازگشت به در انتظار تایید" without guessing
// (`approval-audit-fixtures.ts`). The «اکنون … ساعت … باشد» before the edit is shared, in
// step-definitions/common.steps.ts.

// A review edit from the dashboard with its reason, then the approval — the approval event's
// management note carries the edit's heading above its change line. The preceding `Given` has
// already taken the baseline and focused the daily BOM.
Given(
  '{actorName} از داشبورد وزن مواد اولیه {string} جز {string} آن را با دلیل {string} به {string} تغییر داده و سپس آن را تایید کرده باشد',
  (
    reviewerName: string,
    materialName: string,
    componentName: string,
    reason: string,
    weight: string,
  ) =>
    correctAndApproveDailyBomAsAPrecondition(
      thatDailyBom(),
      reviewerName,
      [{ componentName, materialName, weight: Number(weight) }],
      reason,
    ),
);

Given(
  'اینکه آنالیز روزانه در انتظار تایید با شناسه رکورد {string} که وزن مواد اولیه {string} جز {string} آن {string} است در سیستم ثبت شده باشد',
  (
    placeholder: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    registerPendingDailyBomWithWeightForTheAuditLog(
      placeholder,
      componentName,
      materialName,
      Number(weight),
    ),
);

Given(
  'اینکه آنالیز روزانه در انتظار تایید با شناسه رکورد {string} و شماره ردیابی {string} در سیستم ثبت شده باشد',
  (placeholder: string, trackingNumber: string) =>
    confirmPendingDailyBomForTheAuditLog(placeholder, trackingNumber),
);

Given(
  '{actorName} شماره ردیابی آن را به {string} تغییر داده باشد',
  (editorName: string, trackingNumber: string) =>
    changeTrackingNumberForTheAuditLog(editorName, trackingNumber),
);

When(
  '{actor} لیست رویدادهای سیستم را با فیلتر شناسه رکورد {string} مشاهده می کند',
  (actor: Actor, placeholder: string) =>
    actor.attemptsTo(
      ViewAuditLog.viaApiUsing({ recordId: theRealRecordIdFor(placeholder) }),
    ),
);

Then(
  'آخرین رویدادهای آن آنالیز روزانه از جدیدترین به قدیمی ترین به صورت زیر باشد',
  (table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureLatestAuditEventsAre(
        table.hashes().map((row) => ({
          actorName: realNameFor(row['کاربر']),
          action: auditActionFor(row['نوع رویداد']),
        })),
      ),
    ),
);

Then(
  'آخرین رویداد آن آنالیز روزانه، رویداد ویرایش توسط {actorName} باشد',
  (editorName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureLatestAuditEventsAre([
        { actorName: realNameFor(editorName), action: 'Edited' },
      ]),
    ),
);

Then(
  'هیچ رویداد بازگشت به در انتظار تایید برای آن آنالیز روزانه ثبت نشده باشد',
  () =>
    actorInTheSpotlight().attemptsTo(
      EnsureNoAuditEventOfAction('ReturnedToPending'),
    ),
);

Then('جزئیات تغییرات رویداد ویرایش به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureChangesOfAuditEvent(theAuditEventOfTheEdit()).areExactly(
      changesFrom(table),
    ),
  ),
);

Then('جزئیات تغییرات رویداد تایید به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureChangesOfAuditEvent(theAuditEventOfTheApproval()).areExactly(
      changesFrom(table),
    ),
  ),
);

Then(
  'جزئیات تغییرات رویداد بازگشت به در انتظار تایید به صورت زیر باشد',
  (table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureChangesOfAuditEvent(theReturnToPendingCausedByTheEdit()).areExactly(
        changesFrom(table),
      ),
    ),
);

// قانون: بارگذاری مواد اولیه از اکسل به صورت یک رویداد بارگذاری گروهی … ثبت می شود — and the
// reversion rules after it. Doors: the active «یاشار … را برمی گرداند» drives the import's entry in
// `/audit-log` (details dialog, «برگرداندن»); every precondition and «تلاش …» attempt goes through
// the API; the `Then`s read the audit log and the materials over the API
// (`material-import-audit.ts`, `registered-materials.ts`). Shared, in step-definitions/common.steps.ts:
// «هیچ تغییری در مواد اولیه سیستم اعمال نشده باشد», «کد مواد اولیه «…» «…» باشد» and «مواد اولیه
// «…» با کد «…» در سیستم ثبت شده باشد».

Given(
  'اینکه مواد اولیه {string} با کد {string} و {string} با کد {string} در سیستم ثبت شده باشند',
  (nameA: string, codeA: string, nameB: string, codeB: string) =>
    registerMaterialsAsAPrecondition([
      { name: nameA, code: codeA },
      { name: nameB, code: codeB },
    ]),
);

Given(
  'اینکه مواد اولیه {string} با کد {string} در سیستم ثبت شده باشد',
  (name: string, code: string) =>
    registerMaterialsAsAPrecondition([{ name, code }]),
);

// Regular expressions, not `{string}`s: the change list is a run of quoted clauses.
Given(
  /^([^\s"]+) اکسلی بارگذاری کرده باشد که لیست تغییرات آن (.*) است$/,
  (importerName: string, description: string) =>
    uploadAsAPrecondition(importerName, description),
);

Given(
  '{actorName} ثبت {string} را از لیست تغییرات حذف و آن را تایید کرده باشد',
  (importerName: string, name: string) =>
    confirmWithoutRegistrationForTheAuditLog(importerName, name),
);

Then(
  'آخرین رویداد، رویداد {string} توسط {actorName} باشد',
  (label: string, actorName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheLatestAuditEventIs(label, actorName),
    ),
);

// Said of a bulk import (a «تغییرات» table of sentences, the latest entry's lines in file order)
// and of a pro-forma move (a «فیلد | مقدار قبلی | مقدار جدید» table, on the entry «آخرین رویداد، رویداد
// … با نوع رکورد …» took as «آن رویداد», regardless of order) — told apart by the table's header.
Then('جزئیات تغییرات آن رویداد به صورت زیر باشد', (table: DataTable) =>
  table.raw()[0]?.includes('فیلد')
    ? actorInTheSpotlight().attemptsTo(
        ViewTargetAuditEventDetails(),
        EnsureAuditEventChangesAreExactly(changesFrom(table)),
      )
    : actorInTheSpotlight().attemptsTo(
        EnsureTheChangesOfTheLatestAuditEventAre(
          table.hashes().map((row) => importChangeLineFor(row['تغییرات'])),
        ),
      ),
);

Given(
  /^(?:اینکه )?([^\s"]+) اکسلی را بارگذاری و تایید کرده باشد که (.*) را اعمال کرده است$/,
  (importerName: string, description: string) =>
    importForTheAuditLog(importerName, description),
);

When('{actor} آن بارگذاری گروهی را برمی گرداند', (actor: Actor) =>
  actor.attemptsTo(RevertMaterialImport.using(theImport('last'))),
);

When(
  '{actor} بارگذاری گروهی {word} را برمی گرداند',
  (actor: Actor, ordinal: string) =>
    actor.attemptsTo(
      RevertMaterialImport.using(theImport(importOrdinalFor(ordinal))),
    ),
);

Then('مواد اولیه {string} در سیستم ثبت نشده باشد', (name: string) =>
  ensureNoMaterialIsNamed(name),
);

Then(
  'نام مواد اولیه با کد {string} {string} باشد',
  (code: string, name: string) => ensureNameOfMaterialWithCodeIs(code, name),
);

Then(
  'رویداد برگرداندن آن بارگذاری گروهی توسط {actorName} ثبت شده باشد',
  (reverterName: string) => ensureTheReversionWasLoggedBy(reverterName),
);

Given(
  'اینکه {actorName} دو اکسل را پشت سر هم بارگذاری و تایید کرده باشد',
  (importerName: string) => importTwiceForTheAuditLog(importerName),
);

When(
  '{actor} تلاش می کند بارگذاری گروهی {word} را برگرداند',
  (actor: Actor, ordinal: string) =>
    attemptToRevert(actor, importOrdinalFor(ordinal)),
);

When('{actor} تلاش می کند آن بارگذاری گروهی را برگرداند', (actor: Actor) =>
  attemptToRevert(actor, 'last'),
);

Then('پیغام خطای برگرداندن فقط آخرین بارگذاری گروهی نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureOnlyTheLatestImportCanBeReverted()),
);

Then('پیغام خطای برگرداندن بارگذاری گروهی نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheImportCouldNotBeReverted()),
);

Given(
  '{actorName} بارگذاری گروهی {word} را برگردانده باشد',
  (reverterName: string, ordinal: string) =>
    revertAsAPrecondition(reverterName, importOrdinalFor(ordinal)),
);

Then('مواد اولیه سیستم به حالت پیش از بارگذاری گروهی اول برگشته باشند', () =>
  ensureTheMaterialsAreAsBeforeTheFirstImport(),
);

Given(
  '{actorName} کد مواد اولیه {string} را به {string} تغییر داده باشد',
  (editorName: string, name: string, code: string) =>
    changeMaterialCodeAsAPrecondition(editorName, name, code),
);

Then('مواد اولیه {string} همچنان در سیستم ثبت شده باشد', (name: string) =>
  ensureAMaterialIsNamed(name),
);

Then(
  'شماره ردیابی آنالیز مربوط به رویداد بازگشت به در انتظار تایید {string} باشد',
  (value: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureSubjectOfAuditEvent(theReturnToPendingCausedByTheEdit()).is(
        trackingNumberSubject(value),
      ),
    ),
);

// قانون: اصلاح نام یا کد توسط مدیر سیستم رویدادهای قبلی را تغییر نمی دهد و به صورت یک رویداد جداگانه ثبت می شود
// (issue #110)
//
// API throughout, like the rest of this feature. «اینکه مواد اولیه … با کد … در محصول … استفاده
// شده باشد» is registring-material's (it reuses the background's «مسی», registered with «M-100»);
// «اکنون … ساعت … باشد» is step-definitions/common.steps.ts. The correction precondition waits until
// its entry is in the log (`system-admin-exception-audit.ts`).

Given(
  '{actorName} نام و کد مواد اولیه {string} را به {string} و {string} تغییر داده و اعمال آن در اطلاعات و سوابق مرتبط را تایید کرده باشد',
  (editorName: string, materialName: string, name: string, code: string) =>
    correctMaterialForTheAuditLog(editorName, materialName, { name, code }),
);

Then(
  'رویداد ثبت مواد اولیه همچنان با نام {string} و کد {string} نمایش داده شود',
  (name: string, code: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheRegistrationOfTheCorrectedMaterialStillReads(name, code),
    ),
);

Then(
  'رویداد اصلاح زیر توسط {actorName} در {string} ثبت شده باشد',
  (editorName: string, at: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheCorrectionWasLogged(
        editorName,
        at,
        table.hashes().map((row) => {
          const field = fieldKeyFor(row['فیلد']);
          return {
            field,
            previousValue: auditValueFor(field, row['مقدار قبلی']),
            newValue: auditValueFor(field, row['مقدار جدید']),
          };
        }),
      ),
    ),
);

// قانون: حذف ها و فعال سازی دوباره توسط مدیر سیستم در رویدادهای سیستم ثبت می شوند (issue #110)
//
// Every «<وضعیت پیشین>» and «<اقدام>» is a precondition over the API, as the persona named, today.
// «فعالیت … در برنامه تجهیز … (غیرفعال شده) باشد», «انجام … برای موعد … در … ثبت شده باشد» and
// «تجهیز … کنار گذاشته شده باشد» are maintenance-management's (step-definitions/maintenance-
// management/). The `Then` reads the list the `When` viewed, viewing it again for a few seconds
// while the entry isn't there.

// The outline's «<وضعیت پیشین>» when the action needs nothing more than the plan and its recording:
// a statement that holds by construction, so there is nothing to set up.
Given('هیچ تغییر دیگری نداشته باشد', () => undefined);

Given(
  '{actorName} سابقه انجام {maintenanceTask} برای موعد {string} را حذف کرده باشد',
  (personaName: string, maintenanceTask: string, dueDate: string) =>
    asPersona(
      personaName,
      DeleteMaintenanceExecution.asAPrecondition(maintenanceTask, dueDate),
    ),
);

Given(
  '{actorName} ردیف غیرفعال {string} را از برنامه تجهیز {string} حذف کرده باشد',
  (personaName: string, activityName: string, equipmentName: string) =>
    asPersona(
      personaName,
      DeletePlanItem.asAPrecondition(equipmentName, activityName),
    ),
);

Given(
  '{actorName} تجهیز {string} را حذف کرده باشد',
  (personaName: string, equipmentName: string) =>
    asPersona(personaName, DeleteEquipment.asAPrecondition(equipmentName)),
);

Given(
  '{actorName} تجهیز {string} را دوباره فعال کرده باشد',
  (personaName: string, equipmentName: string) =>
    asPersona(personaName, ReactivateEquipment.asAPrecondition(equipmentName)),
);

// قانون: تغییر ترتیب اجزای محصول مانند سایر ویرایش های محصول در گزارش رویدادها ثبت می شود
// (issue #122)
//
// API throughout. «اینکه محصول … با ترتیب اجزای … در سیستم ثبت شده باشد» is registring-product's
// (step-definitions/bom-registration/registring-product.steps.ts). The reorder precondition targets
// the `Edited` entry it caused, so the shared «… جزئیات آن رویداد را مشاهده می کند» and «جزئیات
// تغییرات آن رویداد به صورت زیر نمایش داده شود» above read it; «ترتیب اجزا» is `componentOrder`.

Then(
  'رویداد {string} توسط {actorName} در لیست رویدادهای سیستم باشد',
  (label: string, personaName: string) =>
    ensureTheListHoldsAnEventLabelled(
      actorInTheSpotlight(),
      label,
      personaName,
    ),
);

// ---------------------------------------------------------------------------------------------
// The MI («روش تولید», plan `2026-12-07-manufacturing-information.md`): its registration, edits —
// component order and composition included — and deletion, under the record type
// `ManufacturingInstruction`. Each precondition is made over HTTP as the persona named, and the
// `Edited` entry it caused is targeted for «… آن رویداد …» (`audit-logging/mi-audit.ts`).

Given(
  '{actorName} ترتیب اجزای روش تولید {string} را به {string} تغییر داده باشد',
  (personaName: string, miCode: string, order: string) =>
    reorderMiForTheAuditLog(personaName, miCode, namesFrom(order)),
);

Given(
  '{actorName} مواد اولیه {string} را در جز {string} روش تولید {string} با {string} جایگزین کرده باشد',
  (
    personaName: string,
    materialName: string,
    componentName: string,
    miCode: string,
    replacementName: string,
  ) =>
    replaceMaterialOfMiForTheAuditLog(
      personaName,
      miCode,
      componentName,
      materialName,
      replacementName,
    ),
);

Given(
  '{actorName} روش تولید {string} را برای محصول {string} ثبت کرده باشد',
  (personaName: string, miCode: string, productName: string) =>
    registerMiForTheAuditLog(personaName, miCode, productName),
);

Given(
  '{actorName} متراژ استاندارد روش تولید {string} را از {string} به {string} تغییر داده باشد',
  (personaName: string, miCode: string, from: string, to: string) =>
    changeMiStandardLengthForTheAuditLog(
      personaName,
      miCode,
      Number(from),
      Number(to),
    ),
);

Given(
  '{actorName} روش تولید {string} را حذف کرده باشد',
  (personaName: string, miCode: string) =>
    deleteMiForTheAuditLog(personaName, miCode),
);

Given('مواد اولیه {string} در یک روش تولید استفاده شده باشد', (name: string) =>
  useMaterialInAnMiAsAPrecondition(name),
);

// The label carries quotes of its own («ثبت روش تولید جدید با کد MI "MI-100"»), hence a regular
// expression: the label is everything between the first and the last quote before «توسط».
Then(
  /^رویداد "(.*)" توسط (\S+) با نوع رکورد "([^"]*)" در لیست رویدادهای سیستم باشد$/,
  (label: string, personaName: string, recordTypeLabel: string) =>
    ensureTheListHoldsAnEventOfType(
      actorInTheSpotlight(),
      label,
      personaName,
      recordTypeLabel,
    ),
);

// قانون: تغییر وضعیت پیش‌فاکتورها در گزارش رویدادها ثبت می شود و فقط مدیر سیستم آن را می بیند
// (finance area 1). The pro-forma is put in Nosa through the test stack's door; the moves are made by
// the persona named and waited for in the log (`finance/proforma-status.ts`). «{persona} پیش‌فاکتور
// … را با تاریخ تأیید … تأیید کرده باشد» is proforma-status's too: step-definitions/common.steps.ts.
// «… لیست رویدادهای سیستم را بدون فیلتر مشاهده می کند», «رویدادهای سیستم به او نشان داده شود» and
// «جزئیات تغییرات آن رویداد به صورت زیر باشد» are above.

Given(
  'اینکه پیش‌فاکتور سری {int} با شماره {string} و تاریخ {string} برای مشتری {string} در نوسا ثبت شده باشد',
  (series: number, number: string, date: string, customerName: string) => {
    proformaMovesAre('watched');
    return performAsTheSystemAdmin(
      RecordProformasInNosa([
        {
          series,
          number,
          date,
          validUntil: null,
          // The Gherkin names the customer only; the seeding endpoint needs a detail code too.
          customer: { detailCode: UNSTATED_DETAIL_CODE, name: customerName },
          finalAmount: UNSTATED_FINAL_AMOUNT,
        },
      ]),
    );
  },
);

Given(
  '{actorName} پیش‌فاکتور {string} را با دلیل {string} باطل کرده باشد',
  (personaName: string, number: string, reason: string) =>
    moveTheProformaAsAPrecondition(personaName, number, 'void', { reason }),
);

Then(
  'آخرین رویداد، رویداد {string} توسط {actorName} با نوع رکورد {string} باشد',
  (label: string, personaName: string, recordTypeLabel: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheLatestAuditEventIsOfType(label, personaName, recordTypeLabel),
    ),
);

Then(
  'هیچ رویدادی با نوع رکورد {string} در آن نباشد',
  (recordTypeLabel: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureNoAuditEventOfRecordType(recordTypeLabel),
    ),
);
