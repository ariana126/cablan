import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight, Interaction } from '@serenity-js/core';
import {
  asPersona,
  asTheSystemAdmin,
} from '../../screenplay/maintenance-management/maintenance-records';
import { UnassignQcActivity } from '../../screenplay/quality-control/qc-assignment';
import {
  EnsureTheDashboardSaysTheShiftsAreSeparate,
  EnsureTheDashboardSummaryIs,
  EnsureTheEquipmentIsListedWithVisits,
  EnsureTheEquipmentIsNotListed,
  EnsureTheEquipmentWithVisitsCountIs,
  EnsureTheMonitoringOfEquipmentIs,
  EnsureTheMonitoringOfInspectorsIs,
  EnsureTheMonitoringOfTheActivitiesOf,
  EnsureNoIssueIsReported,
  EnsureTheReportedIssuesAre,
  EnsureTheVisitsAndActivitiesOf,
  LookAtTheInspectionDashboardAndEnsure,
  QcDashboardView,
  ViewTheInspectionDashboard,
} from '../../screenplay/quality-control/qc-dashboard';
import {
  individualRecordsAsAPrecondition,
  recordedAsAPrecondition,
  THE_QC_INSPECTOR,
} from '../../screenplay/quality-control/qc-execution';
import { performAsTheActor } from '../../screenplay/quality-control/qc-records';
import {
  ResendTheQcSubmission,
  submittedTogetherAsAPrecondition,
  visitsSubmittedAsAPrecondition,
} from '../../screenplay/quality-control/qc-submission';

// inspection-monitoring-dashboard.feature (issue #145). The API throughout: «… داشبورد پایش بازرسی
// را … مشاهده می کند» is `POST qc-executions/dashboard` as the actor, its answer noted for the
// `Then`s (`qc-dashboard.ts`); every precondition is made by the persona it names over the API.
//
// Shared steps live elsewhere: the background's «اینکه تجهیزهای … و … در سیستم ثبت شده باشند»
// (../maintenance-management/planning-preventive-maintenance.steps.ts) and «فعالیت های QC … و … به
// هر دو تجهیز تخصیص داده شده باشند» (./qc-execution-history.steps.ts); «… ثبت کرده باشد» with a
// minute (./common.steps.ts); «اینکه … در … ساعت … با شماره ردیابی … با هم ثبت کرده باشد»
// (./recording-qc-execution.steps.ts); «اکنون … ساعت … باشد» and «… وارد سیستم شده باشد»
// (../common.steps.ts); «یاشار سابقه انجام … را حذف می کند» (./qc-execution-history.steps.ts);
// «تجهیز … کنار گذاشته شده باشد» (../maintenance-management/technical-management-dashboard.steps.ts);
// «اینکه پیش از امکان ثبت نتیجه، انجام … با توضیحات … ثبت شده باشد»
// (./recording-qc-execution.steps.ts).

// ---------------------------------------------------------------------------------------------
// Preconditions

const visitsWereRecorded = (table: DataTable) =>
  visitsSubmittedAsAPrecondition(table.hashes());

Given('اینکه مراجعات زیر ثبت شده باشند', visitsWereRecorded);
// After «و», in a rule's background that defines the shift program first.
Given('مراجعات زیر ثبت شده باشند', visitsWereRecorded);

Given('اینکه سوابق زیر ثبت شده باشند', (table: DataTable) =>
  individualRecordsAsAPrecondition(table.hashes()),
);

// recording-qc-execution states this after «و» (./recording-qc-execution.steps.ts); here it opens
// the scenario.
Given(
  'اینکه {actorName} انجام {string} و {string} روی {string} را با شماره ردیابی {string} با هم ثبت کرده باشد اما نتیجه آن به او نرسیده باشد',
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

// The passive twin of recording-qc-execution's «… همان ثبت را دوباره می فرستد»: the submission
// noted by the precondition above, sent again by the same persona, and held to the same answer.
Given('{actorName} همان ثبت را دوباره فرستاده باشد', (personaName: string) =>
  asPersona(personaName, ResendTheQcSubmission.viaApi()),
);

// Records from before submissions existed: each made on its own over the single-activity route
// (no `submissionId`), by the QC inspector, at the same minute.
Given(
  'اینکه پیش از امکان ثبت با هم، انجام {string} و {string} روی {string} هر دو در {string} ساعت {string} جداگانه ثبت شده باشند',
  async (
    first: string,
    second: string,
    equipmentName: string,
    date: string,
    time: string,
  ) => {
    for (const activityName of [first, second]) {
      await recordedAsAPrecondition(
        THE_QC_INSPECTOR,
        activityName,
        equipmentName,
        [{ at: { date, time } }],
      );
    }
  },
);

// The plural of ./common.steps.ts's «تخصیص فعالیت QC … از تجهیز … برداشته شده باشد».
Given(
  'تخصیص فعالیت های QC {string} و {string} از تجهیز {string} برداشته شده باشد',
  (first: string, second: string, equipmentName: string) =>
    asTheSystemAdmin(
      UnassignQcActivity.asAPrecondition(first, equipmentName),
      UnassignQcActivity.asAPrecondition(second, equipmentName),
    ),
);

// ---------------------------------------------------------------------------------------------
// Looking at the dashboard

const views = (actor: Actor, view: QcDashboardView) =>
  performAsTheActor(actor, ViewTheInspectionDashboard.viaApiUsing(view));

When('{actor} داشبورد پایش بازرسی را مشاهده می کند', (actor: Actor) =>
  views(actor, {}),
);

When(
  '{actor} داشبورد پایش بازرسی را با بازه آماده {string} مشاهده می کند',
  (actor: Actor, preset: string) => views(actor, { preset }),
);

When(
  '{actor} داشبورد پایش بازرسی را با فیلتر شیفت های {string} مشاهده می کند',
  (actor: Actor, shifts: string) => views(actor, { shifts }),
);

When(
  '{actor} داشبورد پایش بازرسی را با بازه {string} تا {string} مشاهده می کند',
  (actor: Actor, from: string, to: string) => views(actor, { from, to }),
);

When(
  '{actor} داشبورد پایش بازرسی را با بازه {string} تا {string} و بازرس {string} مشاهده می کند',
  (actor: Actor, from: string, to: string, inspector: string) =>
    views(actor, { from, to, inspector }),
);

When(
  '{actor} داشبورد پایش بازرسی را با بازه {string} تا {string} و فعالیت {string} مشاهده می کند',
  (actor: Actor, from: string, to: string, activity: string) =>
    views(actor, { from, to, activity }),
);

When(
  '{actor} داشبورد پایش بازرسی را با بازه {string} تا {string} و تجهیز {string} مشاهده می کند',
  (actor: Actor, from: string, to: string, equipment: string) =>
    views(actor, { from, to, equipment }),
);

// ---------------------------------------------------------------------------------------------
// What the dashboard the actor looked at shows

const ofWhatTheActorSaw = (check: Interaction) =>
  actorInTheSpotlight().attemptsTo(check);

Then(
  'تعداد مراجعات {string} {string} و تعداد فعالیت های ثبت شده آن {string} باشد',
  (equipmentName: string, visits: string, activities: string) =>
    ofWhatTheActorSaw(
      EnsureTheVisitsAndActivitiesOf(
        equipmentName,
        Number(visits),
        Number(activities),
      ),
    ),
);

Then('شاخص های کلی داشبورد به صورت زیر باشد', (table: DataTable) =>
  ofWhatTheActorSaw(EnsureTheDashboardSummaryIs(table.hashes()[0] ?? {})),
);

Then(
  'تعداد تجهیزات دارای ثبت بازرسی در شاخص های کلی {string} باشد',
  (count: string) =>
    ofWhatTheActorSaw(EnsureTheEquipmentWithVisitsCountIs(Number(count))),
);

Then(
  'پایش تجهیز {string} به صورت زیر باشد',
  (equipmentName: string, table: DataTable) =>
    ofWhatTheActorSaw(
      EnsureTheMonitoringOfEquipmentIs(equipmentName, table.hashes()[0] ?? {}),
    ),
);

Then(
  'پایش فعالیت های تجهیز {string} به صورت زیر باشد',
  (equipmentName: string, table: DataTable) =>
    ofWhatTheActorSaw(
      EnsureTheMonitoringOfTheActivitiesOf(equipmentName, table.hashes()),
    ),
);

Then('پایش بازرسین به صورت زیر باشد', (table: DataTable) =>
  ofWhatTheActorSaw(EnsureTheMonitoringOfInspectorsIs(table.hashes())),
);

Then(
  'تجهیز {string} با {int} مراجعه در پایش تجهیزات دیده شود',
  (equipmentName: string, visits: number) =>
    ofWhatTheActorSaw(
      EnsureTheEquipmentIsListedWithVisits(equipmentName, visits),
    ),
);

Then('روی داشبورد گفته شود که فاصله بین شیفت های جدا از هم حساب نشده است', () =>
  ofWhatTheActorSaw(EnsureTheDashboardSaysTheShiftsAreSeparate()),
);

Then('تجهیز {string} در پایش تجهیزات دیده نشود', (equipmentName: string) =>
  ofWhatTheActorSaw(EnsureTheEquipmentIsNotListed(equipmentName)),
);

Then('ایرادهای گزارش شده به صورت زیر باشد', (table: DataTable) =>
  ofWhatTheActorSaw(EnsureTheReportedIssuesAre(table.hashes())),
);

Then('هیچ ایرادی در ایرادهای گزارش شده نباشد', () =>
  ofWhatTheActorSaw(EnsureNoIssueIsReported()),
);

// ---------------------------------------------------------------------------------------------
// After a deletion: the `Then` names its own range, so it looks at the dashboard itself — as the
// System Admin, a QC manager who may, keeping the spotlight; nothing after it judges a response.

Then(
  'در داشبورد پایش بازرسی با بازه {string} تا {string} تعداد مراجعات {string} {string} و تعداد فعالیت های ثبت شده آن {string} باشد',
  (
    from: string,
    to: string,
    equipmentName: string,
    visits: string,
    activities: string,
  ) =>
    asTheSystemAdmin(
      LookAtTheInspectionDashboardAndEnsure(
        { from, to },
        EnsureTheVisitsAndActivitiesOf(
          equipmentName,
          Number(visits),
          Number(activities),
        ),
      ),
    ),
);

Then(
  'در داشبورد پایش بازرسی با بازه {string} تا {string} پایش تجهیز {string} به صورت زیر باشد',
  (from: string, to: string, equipmentName: string, table: DataTable) =>
    asTheSystemAdmin(
      LookAtTheInspectionDashboardAndEnsure(
        { from, to },
        EnsureTheMonitoringOfEquipmentIs(
          equipmentName,
          table.hashes()[0] ?? {},
        ),
      ),
    ),
);
