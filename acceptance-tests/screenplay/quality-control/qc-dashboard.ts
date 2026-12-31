import { d, Interaction, notes, Task } from '@serenity-js/core';
import { Ensure, equals, isTrue } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import {
  tehranJalaliDateTimeOf,
  tehranWallClockInstant,
} from '../common/jalali-datetime';
import { readAsTheSystemAdmin } from '../common/observer';
import { realNameFor, usernameFor } from '../common/personas';
import { parseShiftRefs } from '../common/time-filter';
import { recentShiftsPresetNamed } from '../shift-scheduling/recent-shifts';
import { theEquipmentNamed } from '../maintenance-management/maintenance-records';
import { intervalLabel, qcInstantFrom } from './qc-api';
import { theQcActivityNamed } from './qc-records';

/**
 * The inspection monitoring dashboard — inspection-monitoring-dashboard.feature (issue #145; design
 * `docs/superpowers/specs/2026-12-06-inspection-monitoring-dashboard-design.md`, contract pinned in
 * the plan of the same date). `POST qc-executions/dashboard` (System Admin, Management, Factory
 * Manager) answers, for a preset, shifts or range and filters, the summary, one row per equipment (with one row per
 * activity), one row per inspector, the visits and the reported issues (the records whose result is
 * `issue`, newest first; design `2026-12-30-qc-dashboard-reported-issues-design.md`). A visit is the records of one submission
 * (`submissionId`), or one record made without one.
 *
 * Doors: the API throughout. What counts as a visit, which records a range and filters select and
 * how intervals are measured are backend rules; the page only renders the answer. «… داشبورد پایش
 * بازرسی را … مشاهده می کند» reads it as the actor, checked for its 200, and notes the answer on
 * the actor's notepad; every `Then` reads that note. Durations are written like the QC records'
 * intervals (`qc-api.ts#intervalLabel`), and «قابل محاسبه نیست» where there is none.
 */

// ---------------------------------------------------------------------------------------------
// The contract

export interface QcDashboardActivityReadModel {
  activityId: string;
  activityName: string;
  count: number;
  lastPerformedAt: string | null;
  averageIntervalMinutes: number | null;
  maxIntervalMinutes: number | null;
}

export interface QcDashboardEquipmentReadModel {
  equipmentId: string;
  equipmentName: string;
  retired: boolean;
  visitCount: number;
  activityCount: number;
  lastVisitAt: string | null;
  lastInspectorName: string | null;
  minutesSinceLastVisit: number | null;
  averageIntervalMinutes: number | null;
  maxIntervalMinutes: number | null;
  activities: QcDashboardActivityReadModel[];
}

export interface QcDashboardInspectorReadModel {
  performedById: string;
  performedByName: string;
  equipmentCount: number;
  visitCount: number;
  activityCount: number;
  firstVisitAt: string;
  lastVisitAt: string;
}

export interface QcDashboardIssueReadModel {
  executionId: string;
  equipmentId: string;
  equipmentName: string;
  activityId: string;
  activityName: string;
  performedById: string;
  performedByName: string;
  performedAt: string;
  trackingNumber: string;
  notes: string;
}

export interface QcDashboardReadModel {
  from: string;
  to: string;
  summary: {
    equipmentWithVisitsCount: number;
    visitCount: number;
    activityCount: number;
    inspectorCount: number;
  };
  equipment: QcDashboardEquipmentReadModel[];
  inspectors: QcDashboardInspectorReadModel[];
  /** Newest first. */
  issues: QcDashboardIssueReadModel[];
  /** The selection has more than one stretch, so the gaps between them are not counted. */
  separateShifts: boolean;
}

/**
 * What the dashboard is asked for, as the Gherkin states it: nothing (the system's default, «روز
 * قبلی»), a preset by its label, shifts «صبح 1405/07/02، شب 1405/07/02», or two Tehran wall-clock
 * minutes «1405/07/01 00:00», both inclusive: `from` is sent as the start of its minute
 * (`HH:mm:00.000`) and `to` as the end of its minute (`HH:mm:59.999`, as the page sends it), so
 * «… تا "… 23:59"» holds a record at 23:59:30; and optionally one inspector (a persona), one
 * activity or one equipment.
 */
export interface QcDashboardView {
  preset?: string;
  shifts?: string;
  from?: string;
  to?: string;
  inspector?: string;
  activity?: string;
  equipment?: string;
}

const ONE_MINUTE_MS = 60_000;

/** The start of the stated minute — `HH:mm:00.000`. */
const startOfTheMinute = (text: string): string => {
  const { date, time } = qcInstantFrom(text);
  return tehranWallClockInstant(date, time).toISOString();
};

/** The end of the stated minute — `HH:mm:59.999`, as the page sends it. */
const endOfTheMinute = (text: string): string => {
  const { date, time } = qcInstantFrom(text);
  return new Date(
    tehranWallClockInstant(date, time).getTime() + ONE_MINUTE_MS - 1,
  ).toISOString();
};

/** The persona's user id, read from the user list as the System Admin (`GET users`). */
const theUserIdOf = async (personaName: string): Promise<string> => {
  const users =
    await readAsTheSystemAdmin<Array<{ id: string; username: string }>>(
      'users',
    );
  const user = users.find(
    (candidate) => candidate.username === usernameFor(personaName),
  );
  if (!user) {
    throw new Error(`${personaName} has no account in this scenario.`);
  }
  return user.id;
};

const dashboardRequestFor = async (view: QcDashboardView) => ({
  ...(view.preset === undefined
    ? {}
    : { preset: recentShiftsPresetNamed(view.preset) }),
  ...(view.shifts === undefined ? {} : { shifts: parseShiftRefs(view.shifts) }),
  ...(view.from === undefined ? {} : { from: startOfTheMinute(view.from) }),
  ...(view.to === undefined ? {} : { to: endOfTheMinute(view.to) }),
  ...(view.inspector === undefined
    ? {}
    : { performedById: await theUserIdOf(view.inspector) }),
  ...(view.activity === undefined
    ? {}
    : { activityId: theQcActivityNamed(view.activity).id }),
  ...(view.equipment === undefined
    ? {}
    : { equipmentId: theEquipmentNamed(view.equipment).id }),
});

interface QcDashboardNotes {
  qcDashboard: QcDashboardReadModel;
}

export const ViewTheInspectionDashboard = {
  /** As the actor, checked for its 200; the answer is noted for the `Then`s that follow. */
  viaApiUsing: (view: QcDashboardView): Interaction =>
    Interaction.where(
      d`#actor looks at the inspection monitoring dashboard for ${view}`,
      async (actor) => {
        const body = await dashboardRequestFor(view);
        await Send.a(
          PostRequest.to('qc-executions/dashboard').with(body),
        ).performAs(actor);
        await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
        await notes<QcDashboardNotes>()
          .set(
            'qcDashboard',
            await actor.answer(LastResponse.body<QcDashboardReadModel>()),
          )
          .performAs(actor);
      },
    ),
};

// ---------------------------------------------------------------------------------------------
// How the Gherkin writes the dashboard's figures

const NOT_COMPUTABLE = 'قابل محاسبه نیست';
const NO_VISIT_IN_RANGE = 'بدون ثبت در این بازه';

/** Minutes as the QC records write an interval; «قابل محاسبه نیست» when there is none. */
export const durationLabel = (minutes: number | null): string =>
  minutes === null ? NOT_COMPUTABLE : intervalLabel(minutes);

const instantLabel = (instant: string | null, absent: string): string =>
  instant === null ? absent : tehranJalaliDateTimeOf(instant);

/** A person's name as the Gherkin writes it: a persona, compared by the name the system stores. */
const storedNameOf = (written: string): string => {
  try {
    return realNameFor(written);
  } catch {
    return written;
  }
};

type Row = Record<string, string>;

/** The columns the Gherkin may state of an equipment's row, each written from the answer. */
const equipmentColumns: Record<
  string,
  (row: QcDashboardEquipmentReadModel) => string
> = {
  'تعداد مراجعات': (row) => String(row.visitCount),
  'تعداد فعالیت ها': (row) => String(row.activityCount),
  'میانگین فاصله': (row) => durationLabel(row.averageIntervalMinutes),
  'بیشترین فاصله': (row) => durationLabel(row.maxIntervalMinutes),
  'آخرین بازدید': (row) => instantLabel(row.lastVisitAt, NO_VISIT_IN_RANGE),
  'مدت گذشته از آخرین بازدید': (row) =>
    durationLabel(row.minutesSinceLastVisit),
  'آخرین بازرس': (row) => row.lastInspectorName ?? '-',
};

const activityColumns: Record<
  string,
  (row: QcDashboardActivityReadModel) => string
> = {
  فعالیت: (row) => row.activityName,
  'تعداد ثبت': (row) => String(row.count),
  'آخرین ثبت': (row) => instantLabel(row.lastPerformedAt, NO_VISIT_IN_RANGE),
  'میانگین فاصله': (row) => durationLabel(row.averageIntervalMinutes),
  'بیشترین فاصله': (row) => durationLabel(row.maxIntervalMinutes),
};

const inspectorColumns: Record<
  string,
  (row: QcDashboardInspectorReadModel) => string
> = {
  بازرس: (row) => row.performedByName,
  'تعداد تجهیزات': (row) => String(row.equipmentCount),
  'تعداد مراجعات': (row) => String(row.visitCount),
  'تعداد فعالیت ها': (row) => String(row.activityCount),
  'اولین بازدید': (row) => tehranJalaliDateTimeOf(row.firstVisitAt),
  'آخرین بازدید': (row) => tehranJalaliDateTimeOf(row.lastVisitAt),
};

const issueColumns: Record<
  string,
  (issue: QcDashboardIssueReadModel) => string
> = {
  تجهیز: (issue) => issue.equipmentName,
  فعالیت: (issue) => issue.activityName,
  بازرس: (issue) => issue.performedByName,
  'زمان ثبت': (issue) => tehranJalaliDateTimeOf(issue.performedAt),
  'شماره ردیابی': (issue) => issue.trackingNumber,
  توضیحات: (issue) => issue.notes,
};

const summaryColumns: Record<
  string,
  (summary: QcDashboardReadModel['summary']) => string
> = {
  'تجهیزات دارای ثبت بازرسی': (s) => String(s.equipmentWithVisitsCount),
  مراجعات: (s) => String(s.visitCount),
  'فعالیت های QC': (s) => String(s.activityCount),
  'بازرسین دارای فعالیت': (s) => String(s.inspectorCount),
};

/** Writes `subject` in exactly the columns `expected` states — an unknown column is an error. */
const inTheColumnsOf = <T>(
  columns: Record<string, (subject: T) => string>,
  expected: Row,
  subject: T,
): Row =>
  Object.fromEntries(
    Object.keys(expected).map((column) => {
      const write = columns[column];
      if (!write) {
        throw new Error(`The dashboard has no column «${column}».`);
      }
      return [column, write(subject)];
    }),
  );

const trimmed = (row: Row): Row =>
  Object.fromEntries(
    Object.entries(row).map(([column, value]) => [column.trim(), value.trim()]),
  );

/**
 * The expected row with the person in `column` (when stated) written as the system stores them —
 * یاشار is stored as «System Admin» (`realNameFor`); «-» and non-personas stay as written.
 */
const withStoredNames = (row: Row, column: string): Row =>
  row[column] === undefined
    ? row
    : { ...row, [column]: storedNameOf(row[column]) };

const byFirstColumn =
  (column: string) =>
  (a: Row, b: Row): number =>
    (a[column] ?? '').localeCompare(b[column] ?? '');

// ---------------------------------------------------------------------------------------------
// The `Then`s — each reads the answer noted by the actor's last look at the dashboard

const TheNotedDashboard = () => notes<QcDashboardNotes>().get('qcDashboard');

const theRowOf = (
  dashboard: QcDashboardReadModel,
  equipmentName: string,
): QcDashboardEquipmentReadModel | undefined =>
  dashboard.equipment.find((row) => row.equipmentName === equipmentName);

const theRowListed = (
  dashboard: QcDashboardReadModel,
  equipmentName: string,
): QcDashboardEquipmentReadModel => {
  const row = theRowOf(dashboard, equipmentName);
  if (!row) {
    throw new Error(
      `"${equipmentName}" is not among the dashboard's equipment: ${dashboard.equipment
        .map((candidate) => candidate.equipmentName)
        .join('، ')}.`,
    );
  }
  return row;
};

/** «تعداد مراجعات «E» «n» و تعداد فعالیت های ثبت شده آن «m» باشد». */
export const EnsureTheVisitsAndActivitiesOf = (
  equipmentName: string,
  visitCount: number,
  activityCount: number,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${equipmentName} has ${visitCount} visits and ${activityCount} recorded activities on the dashboard`,
    async (actor) => {
      const row = theRowListed(
        await actor.answer(TheNotedDashboard()),
        equipmentName,
      );
      await Ensure.that(
        { visits: row.visitCount, activities: row.activityCount },
        equals({ visits: visitCount, activities: activityCount }),
      ).performAs(actor);
    },
  );

/** «شاخص های کلی داشبورد به صورت زیر باشد» — the one row of figures, column by column given. */
export const EnsureTheDashboardSummaryIs = (expected: Row): Interaction =>
  Interaction.where(
    d`#actor ensures the dashboard summary is ${expected}`,
    async (actor) => {
      const { summary } = await actor.answer(TheNotedDashboard());
      const wanted = trimmed(expected);
      await Ensure.that(
        inTheColumnsOf(summaryColumns, wanted, summary),
        equals(wanted),
      ).performAs(actor);
    },
  );

/** «تعداد تجهیزات دارای ثبت بازرسی در شاخص های کلی «n» باشد». */
export const EnsureTheEquipmentWithVisitsCountIs = (
  count: number,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${count} equipment have visits on the dashboard`,
    async (actor) => {
      const { summary } = await actor.answer(TheNotedDashboard());
      await Ensure.that(
        summary.equipmentWithVisitsCount,
        equals(count),
      ).performAs(actor);
    },
  );

/** «پایش تجهیز «E» به صورت زیر باشد» — only the columns the Gherkin states are compared. */
export const EnsureTheMonitoringOfEquipmentIs = (
  equipmentName: string,
  expected: Row,
): Interaction =>
  Interaction.where(
    d`#actor ensures the dashboard shows ${equipmentName} as ${expected}`,
    async (actor) => {
      const row = theRowListed(
        await actor.answer(TheNotedDashboard()),
        equipmentName,
      );
      const wanted = withStoredNames(trimmed(expected), 'آخرین بازرس');
      await Ensure.that(
        inTheColumnsOf(equipmentColumns, wanted, row),
        equals(wanted),
      ).performAs(actor);
    },
  );

/**
 * «پایش فعالیت های تجهیز «E» به صورت زیر باشد» — exactly the activity rows listed, regardless of
 * order (both sides by activity name), in the columns stated.
 */
export const EnsureTheMonitoringOfTheActivitiesOf = (
  equipmentName: string,
  expected: Row[],
): Interaction =>
  Interaction.where(
    d`#actor ensures the dashboard shows the activities of ${equipmentName} as ${expected}`,
    async (actor) => {
      const row = theRowListed(
        await actor.answer(TheNotedDashboard()),
        equipmentName,
      );
      const wanted = expected.map(trimmed);
      const template = wanted[0] ?? {};
      await Ensure.that(
        row.activities
          .map((activity) =>
            inTheColumnsOf(activityColumns, template, activity),
          )
          .sort(byFirstColumn('فعالیت')),
        equals([...wanted].sort(byFirstColumn('فعالیت'))),
      ).performAs(actor);
    },
  );

/**
 * «پایش بازرسین به صورت زیر باشد» — exactly the inspectors listed, regardless of order; «بازرس» is
 * a persona, compared by the name the system stores for them.
 */
export const EnsureTheMonitoringOfInspectorsIs = (
  expected: Row[],
): Interaction =>
  Interaction.where(
    d`#actor ensures the dashboard shows the inspectors as ${expected}`,
    async (actor) => {
      const { inspectors } = await actor.answer(TheNotedDashboard());
      const wanted = expected
        .map(trimmed)
        .map((row) => withStoredNames(row, 'بازرس'));
      const template = wanted[0] ?? {};
      await Ensure.that(
        inspectors
          .map((inspector) =>
            inTheColumnsOf(inspectorColumns, template, inspector),
          )
          .sort(byFirstColumn('بازرس')),
        equals([...wanted].sort(byFirstColumn('بازرس'))),
      ).performAs(actor);
    },
  );

/** «تجهیز «E» با N مراجعه در پایش تجهیزات دیده شود». */
export const EnsureTheEquipmentIsListedWithVisits = (
  equipmentName: string,
  visitCount: number,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${equipmentName} is listed on the dashboard with ${visitCount} visits`,
    async (actor) => {
      const row = theRowListed(
        await actor.answer(TheNotedDashboard()),
        equipmentName,
      );
      await Ensure.that(row.visitCount, equals(visitCount)).performAs(actor);
    },
  );

/** «روی داشبورد گفته شود که فاصله بین شیفت های جدا از هم حساب نشده است». */
export const EnsureTheDashboardSaysTheShiftsAreSeparate = (): Interaction =>
  Interaction.where(
    '#actor ensures the dashboard says gaps between separate shifts are not counted',
    async (actor) => {
      const { separateShifts } = await actor.answer(TheNotedDashboard());
      await Ensure.that(separateShifts, isTrue()).performAs(actor);
    },
  );

/** «تجهیز «E» در پایش تجهیزات دیده نشود». */
export const EnsureTheEquipmentIsNotListed = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${equipmentName} is not listed on the dashboard`,
    async (actor) => {
      const dashboard = await actor.answer(TheNotedDashboard());
      await Ensure.that(
        theRowOf(dashboard, equipmentName) === undefined,
        isTrue(),
      ).performAs(actor);
    },
  );

/**
 * «ایرادهای گزارش شده به صورت زیر باشد» — exactly these issues, in this order; «بازرس» is a
 * persona, compared by the name the system stores for them.
 */
export const EnsureTheReportedIssuesAre = (expected: Row[]): Interaction =>
  Interaction.where(
    d`#actor ensures the dashboard lists the issues ${expected}`,
    async (actor) => {
      const { issues } = await actor.answer(TheNotedDashboard());
      const wanted = expected
        .map(trimmed)
        .map((row) => withStoredNames(row, 'بازرس'));
      const template = wanted[0] ?? {};
      await Ensure.that(
        issues.map((issue) => inTheColumnsOf(issueColumns, template, issue)),
        equals(wanted),
      ).performAs(actor);
    },
  );

/** «هیچ ایرادی در ایرادهای گزارش شده نباشد» — an empty list; a missing one fails. */
export const EnsureNoIssueIsReported = (): Interaction =>
  Interaction.where(
    '#actor ensures the dashboard lists no issue',
    async (actor) => {
      const { issues } = await actor.answer(TheNotedDashboard());
      await Ensure.that(issues, equals([])).performAs(actor);
    },
  );

/** The dashboard looked at and judged in one go — a `Then` that states its own range. */
export const LookAtTheInspectionDashboardAndEnsure = (
  view: QcDashboardView,
  check: Interaction,
): Task =>
  Task.where(
    d`#actor looks at the inspection monitoring dashboard for ${view} and checks it`,
    ViewTheInspectionDashboard.viaApiUsing(view),
    check,
  );
