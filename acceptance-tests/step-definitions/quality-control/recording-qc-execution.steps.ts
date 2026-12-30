import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Ensure, equals } from '@serenity-js/assertions';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { LastResponse } from '@serenity-js/rest';
import { trackingNumberTypedFor } from '../../screenplay/common/tracking-number-error-context';
import { CorrectEquipmentName } from '../../screenplay/maintenance-management/equipment';
import {
  asPersona,
  asTheSystemAdmin,
  theEquipmentNamed,
} from '../../screenplay/maintenance-management/maintenance-records';
import {
  EnsureToldTheActivityIsNotAssigned,
  UnassignQcActivity,
} from '../../screenplay/quality-control/qc-assignment';
import {
  EnsureAQcRecordOf,
  EnsureNoDailyBomHasTheTrackingNumber,
  EnsureTheNumberOfQcRecordsOf,
  EnsureTheResultOfTheLatestQcRecord,
  EnsureTheViewedQcRecordIs,
  recordedAsAPrecondition,
  recordedBy,
  RecordQcExecution,
  THE_QC_INSPECTOR,
  ViewTheQcRecordsOf,
  withTrackingNumber,
} from '../../screenplay/quality-control/qc-execution';
import {
  DownloadTheQrAgain,
  EnsureNoQcEquipmentIsOpen,
  EnsureNotOfferedToRecordTheQcActivitiesOf,
  EnsureOfferedToRecordTheQcActivitiesOf,
  EnsureOnlyTheQcEquipmentOpenIs,
  EnsureShownTheLastQcExecutionsOf,
  EnsureShownTheQcActivitiesOf,
  EnsureTheLastQcExecutionsShownFor,
  EnsureTheLastVisitShownFor,
  EnsureTheQcInspectionEquipmentIs,
  LocateTheQcInspectionList,
  OpenQcEquipment,
  PrintTheQrOf,
  ScanTheQr,
  ScrollToTheEndOfTheQcInspectionList,
  ViewTheQcActivitiesOf,
} from '../../screenplay/quality-control/qc-inspection';
import { RegisterEquipmentWithAnAssignedQcActivity } from '../../screenplay/quality-control/qc-equipment-fixtures';
import {
  performAsTheActor,
  thePrintedQr,
} from '../../screenplay/quality-control/qc-records';
import {
  chosenActivitiesFrom,
  ScanAndChooseTheQcResult,
  EnsureNotOfferedToWriteQcNotesFor,
  EnsureToldAnActivityMustBeChosen,
  EnsureToldTheIssueNeedsNotes,
  EnsureToldTheOutcomeOfEachActivity,
  partlySubmittedTogetherAsAPrecondition,
  RecordQcExecutionsTogether,
  submittedTogetherAsAPrecondition,
} from '../../screenplay/quality-control/qc-submission';
import { qcResultFrom } from '../../screenplay/quality-control/qc-api';

// recording-qc-execution.feature (issue #119). Single-activity recording goes through the API
// (`qc-execution.ts`); so does scanning a printed QR, which is reading the inspection view of the
// equipment its payload names (`qc-inspection.ts`). The browser steps are the inspector looking at
// `/qc-inspection` («… فعالیت های QC تجهیز … را مشاهده می کند»), read by the «آخرین انجام … به صورت
// زیر باشد» after it, issue #132's plain «… با هم ثبت می کند», the dialog's rules about results and
// the scan-only rule at the end of this file — all of which scan through a fake camera
// (`common/fake-camera.ts`). Facts are read by the system admin. Shared steps — the background,
// «… ثبت کرده باشد», «تخصیص … برداشته شده باشد», «سوابق انجام QC تجهیز … به صورت زیر باشد», «آخرین
// انجام … روی … … باشد», «به او گفته شود که … کنار گذاشته شده است» — live in ./common.steps.ts;
// «اکنون … ساعت … باشد» and «پیغام خطای عدم دسترسی …» in step-definitions/common.steps.ts; «تجهیز …
// کنار گذاشته شده باشد» in ../maintenance-management/technical-management-dashboard.steps.ts.

const records = (
  actor: Actor,
  activityName: string,
  equipmentName: string,
  trackingNumber: string,
) =>
  performAsTheActor(
    actor,
    RecordQcExecution.viaApiUsing(activityName, equipmentName, {
      trackingNumber,
    }),
  );

When(
  '{actor} انجام {string} روی {string} را با شماره ردیابی {string} ثبت می کند',
  records,
);

Then(
  'هیچ انجامی برای {string} روی {string} ثبت نشده باشد',
  (activityName: string, equipmentName: string) =>
    asTheSystemAdmin(
      EnsureTheNumberOfQcRecordsOf(activityName, equipmentName, 0),
    ),
);

// «ثبت ایراد همراه با توضیحات»

When(
  '{actor} انجام {string} روی {string} را با نتیجه {string} و شماره ردیابی {string} و توضیحات {string} ثبت می کند',
  (
    actor: Actor,
    activityName: string,
    equipmentName: string,
    result: string,
    trackingNumber: string,
    notes: string,
  ) =>
    performAsTheActor(
      actor,
      RecordQcExecution.viaApiUsing(activityName, equipmentName, {
        trackingNumber,
        result: qcResultFrom(result),
        notes,
      }),
      Ensure.that(LastResponse.status(), equals(201)),
    ),
);

Then(
  'نتیجه آخرین سابقه انجام {string} روی {string} {string} و توضیحات آن {string} باشد',
  (
    activityName: string,
    equipmentName: string,
    result: string,
    notes: string,
  ) =>
    asTheSystemAdmin(
      EnsureTheResultOfTheLatestQcRecord(
        activityName,
        equipmentName,
        qcResultFrom(result),
        notes,
      ),
    ),
);

// قانون: فقط بازرس خط، مدیر بازرسی و مدیر سیستم انجام فعالیت QC را ثبت می کنند

Then(
  'سابقه انجام {string} روی {string} با ثبت کننده {actorName} ثبت شده باشد',
  (activityName: string, equipmentName: string, personaName: string) =>
    asTheSystemAdmin(
      EnsureAQcRecordOf(
        activityName,
        equipmentName,
        `by ${personaName}`,
        recordedBy(personaName),
      ),
    ),
);

// The «تلاش …» attempts — refused (403, 400, 409); the response is judged by the step after.
When(
  '{actor} تلاش می کند انجام {string} روی {string} را با شماره ردیابی {string} ثبت کند',
  (
    actor: Actor,
    activityName: string,
    equipmentName: string,
    trackingNumber: string,
  ) => {
    trackingNumberTypedFor('qc-record');
    return records(actor, activityName, equipmentName, trackingNumber);
  },
);

// قانون: شماره ردیابی برای هر ثبت لازم است و می تواند هر متنی باشد

// «پیغام خطای شماره ردیابی نشان داده شود» is registring-bom's sentence too: it lives in
// step-definitions/common.steps.ts, dispatched on `common/tracking-number-error-context.ts`, which
// the «تلاش …» recording above sets.

Given(
  'اینکه هیچ آنالیز روزانه ای با شماره ردیابی {string} ثبت نشده باشد',
  (trackingNumber: string) =>
    asTheSystemAdmin(EnsureNoDailyBomHasTheTrackingNumber(trackingNumber)),
);

Then(
  'سابقه انجام {string} روی {string} با شماره ردیابی {string} ثبت شده باشد',
  (activityName: string, equipmentName: string, trackingNumber: string) =>
    asTheSystemAdmin(
      EnsureAQcRecordOf(
        activityName,
        equipmentName,
        `with tracking number ${trackingNumber}`,
        withTrackingNumber(trackingNumber),
      ),
    ),
);

// قانون: فقط فعالیتی که به یک تجهیز فعال تخصیص داده شده قابل ثبت است
// «<وضعیت>»: «… تخصیص داده نشده باشد» (below), «تخصیص … برداشته شده باشد» (./common.steps.ts),
// «تجهیز … کنار گذاشته شده باشد» (maintenance-management).

Given(
  'فعالیت QC {string} به تجهیز {string} تخصیص داده نشده باشد',
  (activityName: string, equipmentName: string) =>
    asTheSystemAdmin(
      UnassignQcActivity.unlessUnassigned(activityName, equipmentName),
    ),
);

Then(
  'به او گفته شود که {string} به {string} تخصیص داده نشده است',
  (activityName: string, equipmentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheActivityIsNotAssigned(activityName, equipmentName),
    ),
);

// قانون: ثبت هر فعالیت مستقل است و بین دو انجام محدودیت زمانی نیست

Then(
  '{int} سابقه انجام {string} روی {string} ثبت شده باشد',
  (count: number, activityName: string, equipmentName: string) =>
    asTheSystemAdmin(
      EnsureTheNumberOfQcRecordsOf(activityName, equipmentName, count),
    ),
);

// قانون: آخرین انجام هر فعالیت تجهیز برای زمان بندی بازرسی دیده می شود

Given(
  'اینکه {actorName} انجام {string} روی {string} را در {string} ساعت {string} و {string} ساعت {string} ثبت کرده باشد',
  (
    personaName: string,
    activityName: string,
    equipmentName: string,
    firstDate: string,
    firstTime: string,
    secondDate: string,
    secondTime: string,
  ) =>
    recordedAsAPrecondition(personaName, activityName, equipmentName, [
      { at: { date: firstDate, time: firstTime } },
      { at: { date: secondDate, time: secondTime } },
    ]),
);

When(
  '{actor} فعالیت های QC تجهیز {string} را مشاهده می کند',
  (actor: Actor, equipmentName: string) =>
    performAsTheActor(actor, ViewTheQcActivitiesOf.using(equipmentName)),
);

Then(
  'آخرین انجام فعالیت های QC تجهیز {string} به صورت زیر باشد',
  (equipmentName: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheLastQcExecutionsShownFor(equipmentName, table.hashes()),
    ),
);

// قانون: QR چاپ شده یک تجهیز با اصلاح نام یا دریافت دوباره QR بی اعتبار نمی شود

Given('اینکه QR تجهیز {string} چاپ شده باشد', (equipmentName: string) =>
  asTheSystemAdmin(PrintTheQrOf(equipmentName)),
);

Given(
  '{actorName} نام تجهیز {string} را به {string} اصلاح کرده و QR آن را دوباره دریافت کرده باشد',
  (personaName: string, equipmentName: string, newName: string) =>
    asPersona(
      personaName,
      CorrectEquipmentName.asAPrecondition(
        theEquipmentNamed(equipmentName),
        newName,
      ),
      DownloadTheQrAgain(newName),
    ),
);

When('{actor} QR چاپ شده قبلی را اسکن می کند', (actor: Actor) =>
  performAsTheActor(actor, ScanTheQr.viaApiUsing(thePrintedQr())),
);

Then(
  'فعالیت های QC تجهیز {string} به او نشان داده شود',
  (equipmentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureShownTheQcActivitiesOf(equipmentName),
    ),
);

// ---------------------------------------------------------------------------------------------
// Several activities in one submission, one tracking number (issue #132) — `qc-submission.ts`.
// The plain «… با هم ثبت می کند» is the inspector scanning the equipment's QR on `/qc-inspection`
// and choosing each activity's result in the recording dialog it opens; every «تلاش …» but the
// dialog's own refusal below, and both resends, go through `POST qc-equipment/:id/executions`, as
// do the preconditions.
// Reused from above and ./common.steps.ts: «هیچ انجامی …», «سوابق انجام QC تجهیز …», «N سابقه انجام
// …», «سابقه انجام … با شماره ردیابی …», «تخصیص … برداشته شده باشد», «اینکه فعالیت QC … به تجهیز …
// تخصیص داده شده باشد»; «اکنون … ساعت … باشد» and «پیغام خطای شماره ردیابی …» from
// ../common.steps.ts.

// قانون: فعالیت هایی که در یک نوبت انجام شده اند با یک شماره ردیابی ثبت می شوند و هر کدام سابقه
// جدای خود را می گیرند

When(
  '{actor} انجام فعالیت های زیر روی {string} را با شماره ردیابی {string} با هم ثبت می کند',
  (
    actor: Actor,
    equipmentName: string,
    trackingNumber: string,
    table: DataTable,
  ) =>
    performAsTheActor(
      actor,
      RecordQcExecutionsTogether.using(
        equipmentName,
        trackingNumber,
        chosenActivitiesFrom(table.hashes()),
      ),
    ),
);

When(
  '{actor} انجام {string} و {string} روی {string} را با شماره ردیابی {string} با هم ثبت می کند',
  (
    actor: Actor,
    first: string,
    second: string,
    equipmentName: string,
    trackingNumber: string,
  ) =>
    performAsTheActor(
      actor,
      RecordQcExecutionsTogether.using(equipmentName, trackingNumber, [
        { activityName: first },
        { activityName: second },
      ]),
    ),
);

// قانون: ثبت گروهی بدون شماره ردیابی یا بدون هیچ فعالیتی پذیرفته نمی شود

When(
  '{actor} تلاش می کند انجام {string} و {string} روی {string} را بدون شماره ردیابی با هم ثبت کند',
  (actor: Actor, first: string, second: string, equipmentName: string) => {
    trackingNumberTypedFor('qc-submission');
    return performAsTheActor(
      actor,
      RecordQcExecutionsTogether.viaApiUsing(equipmentName, undefined, [
        { activityName: first },
        { activityName: second },
      ]),
    );
  },
);

When(
  '{actor} تلاش می کند بدون انتخاب هیچ فعالیتی انجام فعالیت های {string} را با شماره ردیابی {string} ثبت کند',
  (actor: Actor, equipmentName: string, trackingNumber: string) =>
    performAsTheActor(
      actor,
      RecordQcExecutionsTogether.viaApiUsing(equipmentName, trackingNumber, []),
    ),
);

Then('به او گفته شود که دست کم یک فعالیت باید انتخاب شود', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldAnActivityMustBeChosen()),
);

// قانون: در ثبت گروهی هر فعالیت جداگانه پذیرفته یا رد می شود و نتیجه هر کدام به بازرس گفته می شود

When(
  '{actor} تلاش می کند انجام {string} و {string} روی {string} را با شماره ردیابی {string} با هم ثبت کند',
  (
    actor: Actor,
    first: string,
    second: string,
    equipmentName: string,
    trackingNumber: string,
  ) =>
    performAsTheActor(
      actor,
      RecordQcExecutionsTogether.viaApiUsing(equipmentName, trackingNumber, [
        { activityName: first },
        { activityName: second },
      ]),
    ),
);

Then(
  'به او گفته شود که {string} ثبت شد و {string} ثبت نشد چون {string} به {string} تخصیص داده نشده است',
  (
    recorded: string,
    refused: string,
    _refusedAgain: string,
    equipmentName: string,
  ) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheOutcomeOfEachActivity(recorded, refused, equipmentName),
    ),
);

// قانون: فرستادن دوباره همان ثبت سابقه تکراری نمی سازد اما ثبت تازه بعدی سابقه جدیدی دارد

Given(
  '{actorName} انجام {string} و {string} روی {string} را با شماره ردیابی {string} با هم ثبت کرده باشد اما نتیجه آن به او نرسیده باشد',
  (
    personaName: string,
    first: string,
    second: string,
    equipmentName: string,
    trackingNumber: string,
  ) =>
    submittedTogetherAsAPrecondition(
      personaName,
      equipmentName,
      trackingNumber,
      [first, second],
    ),
);

Given(
  '{actorName} انجام {string} و {string} روی {string} را با شماره ردیابی {string} با هم ثبت کرده باشد و فقط {string} ثبت شده باشد',
  (
    personaName: string,
    first: string,
    second: string,
    equipmentName: string,
    trackingNumber: string,
    onlyRecorded: string,
  ) =>
    partlySubmittedTogetherAsAPrecondition(
      personaName,
      equipmentName,
      trackingNumber,
      [first, second],
      onlyRecorded,
    ),
);

// «{actor} همان ثبت را دوباره می فرستد» is said of a PM submission too (issue #161), so it lives in
// step-definitions/common.steps.ts and resends whichever kind the actor sent last.

Given(
  'اینکه {actorName} انجام {string} و {string} روی {string} را در {string} ساعت {string} با شماره ردیابی {string} با هم ثبت کرده باشد',
  (
    personaName: string,
    first: string,
    second: string,
    equipmentName: string,
    date: string,
    time: string,
    trackingNumber: string,
  ) =>
    submittedTogetherAsAPrecondition(
      personaName,
      equipmentName,
      trackingNumber,
      [first, second],
      { at: { date, time } },
    ),
);

// قانون: هر فعالیت بررسی شده یا مشکلی نبود یا ایراد داشت، و فقط ایراد توضیحات دارد که اجباری است
// The browser for what the dialog offers, sends and refuses; a record older than results is made
// and read over the API.

When(
  '{actor} {string} را برای {string} روی {string} انتخاب می کند',
  (actor: Actor, result: string, activityName: string, equipmentName: string) =>
    performAsTheActor(
      actor,
      ScanAndChooseTheQcResult(
        qcResultFrom(result),
        activityName,
        equipmentName,
      ),
    ),
);

Then(
  'امکان نوشتن توضیحات برای {string} به او داده نشود',
  (activityName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureNotOfferedToWriteQcNotesFor(activityName),
    ),
);

When(
  '{actor} تلاش می کند انجام فعالیت های زیر روی {string} را با شماره ردیابی {string} با هم ثبت کند',
  // The number is asked for after «ثبت انجام», which the dialog refuses: it is never typed.
  (
    actor: Actor,
    equipmentName: string,
    _trackingNumber: string,
    table: DataTable,
  ) =>
    performAsTheActor(
      actor,
      RecordQcExecutionsTogether.attemptingUsing(
        equipmentName,
        chosenActivitiesFrom(table.hashes()),
      ),
    ),
);

Then(
  'به او گفته شود که برای ایراد {string} توضیحات لازم است',
  (activityName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheIssueNeedsNotes(activityName),
    ),
);

When(
  '{actor} {string} را برای {string} روی {string} انتخاب و {string} را بررسی نشده رها کرده و با شماره ردیابی {string} ثبت می کند',
  (
    actor: Actor,
    result: string,
    activityName: string,
    equipmentName: string,
    leftUnchecked: string,
    trackingNumber: string,
  ) =>
    performAsTheActor(
      actor,
      RecordQcExecutionsTogether.using(
        equipmentName,
        trackingNumber,
        [{ activityName, result: qcResultFrom(result) }],
        [leftUnchecked],
      ),
    ),
);

Given(
  'اینکه پیش از امکان ثبت نتیجه، انجام {string} روی {string} در {string} ساعت {string} با توضیحات {string} ثبت شده باشد',
  (
    activityName: string,
    equipmentName: string,
    date: string,
    time: string,
    notes: string,
  ) =>
    recordedAsAPrecondition(THE_QC_INSPECTOR, activityName, equipmentName, [
      { at: { date, time }, notes },
    ]),
);

When(
  '{actor} سوابق انجام QC تجهیز {string} را مشاهده می کند',
  (actor: Actor, equipmentName: string) =>
    performAsTheActor(actor, ViewTheQcRecordsOf(equipmentName)),
);

Then(
  'نتیجه آن سابقه {string} و توضیحات آن {string} باشد',
  (result: string, notes: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheViewedQcRecordIs(qcResultFrom(result), notes),
    ),
);

// قانون: انجام فعالیت QC فقط پس از اسکن QR تجهیز ثبت می شود
// The browser throughout: the rule is what the page offers. «اینکه … وارد سیستم شده باشد», the
// background and «اینکه فعالیت QC … به تجهیز … تخصیص داده شده باشد» are shared (./common.steps.ts,
// ../common.steps.ts); «اینکه تجهیز … در سیستم ثبت شده باشد» is maintenance's.

When(
  '{actor} بدون اسکن QR فعالیت های QC تجهیز {string} را مشاهده می کند',
  (actor: Actor, equipmentName: string) =>
    performAsTheActor(actor, ViewTheQcActivitiesOf.using(equipmentName)),
);

Then(
  'آخرین انجام فعالیت های QC تجهیز {string} به او نشان داده شود',
  (equipmentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureShownTheLastQcExecutionsOf(equipmentName),
    ),
);

When(
  '{actor} QR تجهیز {string} را اسکن می کند',
  (actor: Actor, equipmentName: string) =>
    performAsTheActor(actor, ScanTheQr.using(equipmentName)),
);

Then(
  'امکان ثبت انجام فعالیت های تجهیز {string} به او داده شود',
  (equipmentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureOfferedToRecordTheQcActivitiesOf(equipmentName),
    ),
);

Then(
  'امکان ثبت انجام فعالیت های تجهیز {string} به او داده نشود',
  (equipmentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureNotOfferedToRecordTheQcActivitiesOf(equipmentName),
    ),
);

// قانون: دکمه اسکن QR تجهیز همیشه در دید است (issue #160)
// The precondition over the API, the scroll and the look in the browser. «… با گوشی وارد سیستم شده
// باشد» and «دکمه اسکن QR تجهیز در دید او باشد» are said alike by daily-pm-schedule, so they live in
// ../common.steps.ts.

Given(
  'اینکه {int} تجهیز با فعالیت QC تخصیص داده شده در سیستم ثبت شده باشد',
  (count: number) =>
    asTheSystemAdmin(RegisterEquipmentWithAnAssignedQcActivity(count)),
);

When(
  '{actor} در صفحه بازرسی حین تولید تا انتهای فهرست تجهیزات پایین می رود',
  (actor: Actor) =>
    performAsTheActor(actor, ScrollToTheEndOfTheQcInspectionList()),
);

// ---------------------------------------------------------------------------------------------
// Closed equipment cards with the time since the last visit — the browser throughout, since what
// the page shows at first and on a click is the rule (`qc-inspection.ts`). The preconditions are
// the shared «… ثبت کرده باشد», «اکنون … ساعت … باشد» and «اینکه تجهیز … در سیستم ثبت شده باشد».

// قانون: بازرسی حین تولید در نگاه اول فقط تجهیزات را با زمان گذشته از آخرین بازدیدشان نشان می دهد

When('{actor} صفحه بازرسی حین تولید را باز می کند', (actor: Actor) =>
  performAsTheActor(actor, LocateTheQcInspectionList()),
);

Then('تجهیزات بازرسی حین تولید به صورت زیر باشند', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheQcInspectionEquipmentIs(table.hashes()),
  ),
);

Then('فعالیت های هیچ تجهیزی در بازرسی حین تولید باز نباشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNoQcEquipmentIsOpen()),
);

// قانون: فعالیت های هر تجهیز با انتخاب آن تجهیز در بازرسی حین تولید برای مشاهده باز می شوند

When(
  '{actor} تجهیز {string} را در بازرسی حین تولید انتخاب می کند',
  (actor: Actor, equipmentName: string) =>
    performAsTheActor(
      actor,
      LocateTheQcInspectionList(),
      OpenQcEquipment(equipmentName),
    ),
);

Then(
  'فقط فعالیت های تجهیز {string} در بازرسی حین تولید باز باشد',
  (equipmentName: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureOnlyTheQcEquipmentOpenIs(equipmentName),
    ),
);

// قانون: زمان گذشته فقط با بزرگ ترین واحدش، دقیقه، ساعت یا روز، گفته می شود

Then(
  'آخرین بازدید {string} در بازرسی حین تولید {string} باشد',
  (equipmentName: string, expected: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheLastVisitShownFor(equipmentName, expected),
    ),
);
