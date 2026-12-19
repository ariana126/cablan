import {
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  contain,
  Ensure,
  equals,
  isGreaterThan,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { DailyPmSchedulePage } from '../ui/daily-pm-schedule-page';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { isVisible, Page, PageElement, Text } from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import { TextsAtOnce } from '../common/texts-at-once';
import { WaitUntil } from '../common/polling';
import {
  asTheGherkinWritesIt,
  isTheDailyEquipmentOpen,
  ListRow,
  LocateDailyPmSchedulePage,
  onlyTheColumnsOf,
  OpenDailyTasksOf,
  OpenEveryDailyEquipment,
  TheRowsOfEveryTable,
  theNameOfTheDailyEquipment,
} from './maintenance-pages';
import {
  delayAmountLabel,
  occurrenceStatusLabels,
  readDailyPmSchedule,
  readPmOverview,
} from './maintenance-api';
import {
  MaintenanceTask,
  theMaintenanceTaskNamed,
} from './maintenance-records';
import { TheOverviewRows } from './pm-schedule-overview';

/**
 * The daily PM list («برنامه روزانه») — daily-pm-schedule.feature — and the single-occurrence
 * overview facts of recording-maintenance-execution. Statuses are computed by the backend for
 * "today", the Tehran date of its clock: `GET pm-schedule/daily` (due / overdue only) and
 * `GET pm-schedule/overview?from&to` (every occurrence due in the range, with its status — read
 * here for the one due date asked about). Viewing the overview, and its range, filter and calendar
 * facts, live in `pm-schedule-overview.ts`.
 */

/** The page columns, by the header text a visitor reads. */
const Column = {
  equipment: 'تجهیز',
  activity: 'فعالیت',
  dueDate: 'موعد',
  status: 'وضعیت',
  daysOverdue: 'روزهای تاخیر',
  /** The overview's column for a late occurrence's delay — «N روز» or «-». */
  delayAmount: 'مقدار تاخیر',
} as const;

export const ViewDailyPmSchedule = {
  /**
   * Opens the page, then every equipment on it (issue #158): what the inspector looks at is the
   * whole list, and the `Then`s that follow read every row of it.
   */
  using: (): Task =>
    Task.where(
      '#actor looks at the daily PM schedule',
      LocateDailyPmSchedulePage(),
      OpenEveryDailyEquipment(),
    ),

  viaApiUsing: (): Task =>
    Task.where(
      '#actor looks at the daily PM schedule (via API)',
      Send.a(GetRequest.to('pm-schedule/daily')),
    ),
};

/**
 * «برنامه روزانه به او نشان داده شود» (issue #130) — after «… برنامه روزانه را مشاهده می کند», the
 * page's own heading at its own address: a route the role may not reach renders another page in
 * its place, which is what the heading tells apart. The locate task already waited for the list
 * to load.
 */
export const EnsureTheDailyPmScheduleIsShown = (): Task =>
  Task.where(
    '#actor ensures the daily PM schedule is shown',
    WaitUntil(Page.current().url().pathname, equals('/pm-schedule/daily')),
    WaitUntil(DailyPmSchedulePage.heading(), isVisible()),
  );

/** «… نمایش داده نشود» after a refused «تلاش …» — the request was turned away. */
export const EnsureTheScheduleWasNotShown = (): Task =>
  Task.where(
    '#actor ensures the schedule was not shown',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );

/**
 * Every row of the daily list, in rendered order, keyed by its own table's column headers — plus
 * «تجهیز», which since issue #112 is no column but the title of the equipment panel the row's
 * table sits in. So a row reads as the Gherkin writes it, whichever panel or specialty group it is
 * in. A closed panel draws no rows (issue #158), so one found closed is an error, naming it: a step
 * saying work is *not* in the list must never pass on a list nobody opened.
 */
const TheDailyPmRows = (): QuestionAdapter<ListRow[]> =>
  Question.about('the rows of the daily PM schedule', async (actor) => {
    const read: ListRow[] = [];
    for (const section of await actor.answer(
      DailyPmSchedulePage.equipmentSections(),
    )) {
      const equipmentName = await theNameOfTheDailyEquipment(actor, section);
      if (!(await isTheDailyEquipmentOpen(actor, section))) {
        throw new Error(
          `"${equipmentName}" is closed in the daily PM schedule, so its rows can't be read; open it first.`,
        );
      }
      const rows = await actor.answer(
        TheRowsOfEveryTable(d`the rows of ${equipmentName}`, {
          tables: () => DailyPmSchedulePage.tablesOf(section),
          columnHeadersOf: DailyPmSchedulePage.columnHeadersOf,
          rowsOf: DailyPmSchedulePage.rowsOf,
          rowCells: DailyPmSchedulePage.rowCells,
        }),
      );
      read.push(
        ...rows.map((row) => ({ [Column.equipment]: equipmentName, ...row })),
      );
    }
    return read;
  });

/** The header columns of an equipment in the daily list (issue #158), as the Gherkin names them. */
const EquipmentColumn = {
  equipment: 'تجهیز',
  dueCount: 'تعداد فعالیت برای انجام',
  overdueCount: 'تعداد عقب افتاده',
} as const;

/**
 * The number a header count writes before `label` — «۲ فعالیت برای انجام» → «2» — whatever else the
 * element holds (the overdue count's icon ligature). The whole text when no number stands there,
 * so the comparison fails showing what was read.
 */
const theCountIn = (text: string, label: string): string => {
  const read = asTheGherkinWritesIt(text);
  return new RegExp(`(\\d+)\\s*${label}`).exec(read)?.[1] ?? read;
};

/** Every equipment of the daily list, in page order: its name and its two header counts. */
const TheDailyEquipment = (): QuestionAdapter<ListRow[]> =>
  Question.about('the equipment of the daily PM schedule', async (actor) => {
    const read: ListRow[] = [];
    for (const section of await actor.answer(
      DailyPmSchedulePage.equipmentSections(),
    )) {
      read.push({
        [EquipmentColumn.equipment]: await theNameOfTheDailyEquipment(
          actor,
          section,
        ),
        [EquipmentColumn.dueCount]: theCountIn(
          await actor.answer(Text.of(DailyPmSchedulePage.dueCountOf(section))),
          'فعالیت',
        ),
        [EquipmentColumn.overdueCount]: theCountIn(
          await actor.answer(
            Text.of(DailyPmSchedulePage.overdueCountOf(section)),
          ),
          'عقب افتاده',
        ),
      });
    }
    return read;
  });

/** The names of the equipment whose activities are open in the daily list, in page order. */
const TheOpenDailyEquipment = (): QuestionAdapter<string[]> =>
  Question.about(
    'the open equipment of the daily PM schedule',
    async (actor) => {
      const open: string[] = [];
      for (const section of await actor.answer(
        DailyPmSchedulePage.equipmentSections(),
      )) {
        if (await isTheDailyEquipmentOpen(actor, section)) {
          open.push(await theNameOfTheDailyEquipment(actor, section));
        }
      }
      return open;
    },
  );

/** The panel of one equipment in the daily list; an error when the list has none of that name. */
const TheDailyEquipmentNamed = (
  equipmentName: string,
): QuestionAdapter<PageElement> =>
  Question.about(d`the daily PM panel of ${equipmentName}`, async (actor) => {
    for (const section of await actor.answer(
      DailyPmSchedulePage.equipmentSections(),
    )) {
      if (
        (await theNameOfTheDailyEquipment(actor, section)) === equipmentName
      ) {
        return section;
      }
    }
    throw new Error(
      `The daily PM schedule lists no equipment named "${equipmentName}".`,
    );
  });

/**
 * «تجهیزات برنامه روزانه به ترتیب زیر باشند» (issue #158) — exactly these equipment, in this order,
 * each with the counts its header writes. Read as the page opened: nothing is opened for it.
 */
export const EnsureTheDailyEquipmentIs = (expected: ListRow[]): Task =>
  Task.where(
    d`#actor ensures the daily PM schedule lists the equipment ${expected}`,
    Ensure.that(TheDailyEquipment(), equals(expected)),
  );

/**
 * «فعالیت های هیچ تجهیزی در برنامه روزانه باز نباشد» — some equipment is listed, so the check is
 * about something, and none of it is open.
 */
export const EnsureNoDailyEquipmentIsOpen = (): Task =>
  Task.where(
    '#actor ensures no equipment is open in the daily PM schedule',
    Ensure.that(
      DailyPmSchedulePage.equipmentSections().count(),
      isGreaterThan(0),
    ),
    Ensure.that(TheOpenDailyEquipment(), equals([])),
  );

/**
 * «فقط فعالیت های تجهیز «…» در برنامه روزانه باز باشد» — that equipment is the one open, and its
 * activities are on screen.
 */
export const EnsureOnlyTheDailyEquipmentOpenIs = (
  equipmentName: string,
): Task =>
  Task.where(
    d`#actor ensures only ${equipmentName} is open in the daily PM schedule`,
    Ensure.that(TheOpenDailyEquipment(), equals([equipmentName])),
    WaitUntil(
      DailyPmSchedulePage.tablesOf(
        TheDailyEquipmentNamed(equipmentName),
      ).first(),
      isVisible(),
    ),
  );

/**
 * The activities shown in one equipment's open panel, every table's cells read in one go per table
 * (`TextsAtOnce`), since the list is read again after a recording and a row may leave mid-read.
 * An error when the panel is closed, as for `TheDailyPmRows`.
 */
const TheActivitiesShownFor = (
  equipmentName: string,
): QuestionAdapter<string[]> =>
  Question.about(
    d`the activities shown for ${equipmentName} in the daily PM schedule`,
    async (actor) => {
      const section = await actor.answer(TheDailyEquipmentNamed(equipmentName));
      if (!(await isTheDailyEquipmentOpen(actor, section))) {
        throw new Error(
          `"${equipmentName}" is closed in the daily PM schedule, so its activities can't be read.`,
        );
      }
      const activities: string[] = [];
      for (const table of await actor.answer(
        DailyPmSchedulePage.tablesOf(section),
      )) {
        const headers = (
          await actor.answer(
            TextsAtOnce(DailyPmSchedulePage.headerCellsOf(table)),
          )
        ).map(asTheGherkinWritesIt);
        const column = headers.indexOf(Column.activity);
        const cells = (
          await actor.answer(
            TextsAtOnce(DailyPmSchedulePage.bodyCellsOf(table)),
          )
        ).map(asTheGherkinWritesIt);
        for (
          let index = column;
          column >= 0 && index < cells.length;
          index += headers.length
        ) {
          activities.push(cells[index]);
        }
      }
      return activities;
    },
  );

/**
 * «فقط فعالیت «…» برای تجهیز «…» در برنامه روزانه مانده باشد» — on the daily list the actor has open,
 * once it has been read again after a recording (nothing loading), that equipment's panel opened
 * unless it already is (issue #161: a scan records without opening the list's panel), then waited
 * on until its activities are exactly that one.
 */
export const EnsureOnlyThisActivityIsLeftFor = (
  activityName: string,
  equipmentName: string,
): Task =>
  Task.where(
    d`#actor ensures only ${activityName} is left for ${equipmentName} in the daily PM schedule`,
    WaitUntil(DailyPmSchedulePage.loadingIndicator(), isGone()),
    OpenDailyTasksOf(equipmentName),
    WaitUntil(TheActivitiesShownFor(equipmentName), equals([activityName])),
  );

/**
 * «تعویض روغن اکسترودر 1 در برنامه روزانه به او نشان داده شود» (issue #161) — the task's equipment
 * is open on the daily list the actor is looking at, and its activities include the task's.
 */
export const EnsureShownInDailyPmSchedule = (maintenanceTask: string): Task => {
  const { activityName, equipmentName } =
    theMaintenanceTaskNamed(maintenanceTask);
  return Task.where(
    d`#actor ensures ${maintenanceTask} is shown in the daily PM schedule`,
    Ensure.that(TheActivitiesShownFor(equipmentName), contain(activityName)),
  );
};

/** A one-day range — `GET pm-schedule/overview` holds an occurrence by its due date. */
const theDayOf = (dueDate: string) => ({ from: dueDate, to: dueDate });

const isRowOf =
  ({ activityName, equipmentName }: MaintenanceTask) =>
  (row: ListRow): boolean =>
    row[Column.equipment] === equipmentName &&
    row[Column.activity] === activityName;

/** The page's rows for one task, reduced to `columns`. */
const TheDailyPmRowsFor = (
  maintenanceTask: string,
  columns: string[],
): QuestionAdapter<ListRow[]> =>
  Question.about(d`the daily PM rows for ${maintenanceTask}`, async (actor) => {
    const task = theMaintenanceTaskNamed(maintenanceTask);
    const rows = (await actor.answer(TheDailyPmRows())).filter(isRowOf(task));
    return rows.map((row) =>
      Object.fromEntries(columns.map((column) => [column, row[column] ?? ''])),
    );
  });

/** «برنامه روزانه به صورت زیر باشد» — the page shows exactly these rows, in this order. */
export const EnsureDailyPmScheduleShows = (expected: ListRow[]): Task =>
  Task.where(
    d`#actor ensures the daily PM schedule shows ${expected}`,
    Ensure.that(
      Question.about(
        'the daily PM schedule, as the Gherkin reads it',
        async (actor) =>
          onlyTheColumnsOf(expected, await actor.answer(TheDailyPmRows())),
      ),
      equals(expected),
    ),
  );

/** «تعویض روغن اکسترودر 1 در برنامه روزانه نباشد» — on the page the actor is looking at. */
export const EnsureNotInDailyPmSchedule = (maintenanceTask: string): Task =>
  Task.where(
    d`#actor ensures ${maintenanceTask} is not in the daily PM schedule`,
    Ensure.that(
      TheDailyPmRowsFor(maintenanceTask, [Column.dueDate]),
      equals([]),
    ),
  );

/** «تعویض روغن اکسترودر 1 با موعد «…» و «…» روز تاخیر عقب افتاده باشد». */
export const EnsureOverdueInDailyPmSchedule = (
  maintenanceTask: string,
  dueDate: string,
  daysOverdue: string,
): Task =>
  Task.where(
    d`#actor ensures ${maintenanceTask} is ${daysOverdue} days overdue since ${dueDate}`,
    Ensure.that(
      TheDailyPmRowsFor(maintenanceTask, [
        Column.dueDate,
        Column.status,
        Column.daysOverdue,
      ]),
      equals([
        {
          [Column.dueDate]: dueDate,
          [Column.status]: occurrenceStatusLabels.overdue,
          [Column.daysOverdue]: daysOverdue,
        },
      ]),
    ),
  );

/** «تعویض روغن اکسترودر 1 فقط یک بار و با موعد «…» سررسیده باشد». */
export const EnsureDueOnlyOnceInDailyPmSchedule = (
  maintenanceTask: string,
  dueDate: string,
): Task =>
  Task.where(
    d`#actor ensures ${maintenanceTask} is due once, on ${dueDate}`,
    Ensure.that(
      TheDailyPmRowsFor(maintenanceTask, [Column.dueDate, Column.status]),
      equals([
        {
          [Column.dueDate]: dueDate,
          [Column.status]: occurrenceStatusLabels.due,
        },
      ]),
    ),
  );

/**
 * «وضعیت تعویض روغن اکسترودر 1 برای موعد «…» «…» باشد» — one occurrence's status in the
 * overview: off the page the actor is looking at, or over the API by an observer.
 */
export const EnsureOccurrenceStatus = {
  onThePage: (
    maintenanceTask: string,
    dueDate: string,
    statusLabel: string,
  ): Task =>
    Task.where(
      d`#actor ensures the overview shows ${maintenanceTask} due ${dueDate} as ${statusLabel}`,
      Ensure.that(
        Question.about(
          d`the overview status of ${maintenanceTask} due ${dueDate}`,
          async (actor) => {
            const task = theMaintenanceTaskNamed(maintenanceTask);
            return (await actor.answer(TheOverviewRows()))
              .filter(isRowOf(task))
              .filter((row) => row[Column.dueDate] === dueDate)
              .map((row) => row[Column.status]);
          },
        ),
        equals([statusLabel]),
      ),
    ),

  viaApi: (
    maintenanceTask: string,
    dueDate: string,
    statusLabel: string,
  ): Interaction =>
    Interaction.where(
      d`#actor ensures the overview has ${maintenanceTask} due ${dueDate} as ${statusLabel}`,
      async (actor) => {
        const { activityName, equipmentName } =
          theMaintenanceTaskNamed(maintenanceTask);
        const statuses = (await readPmOverview(actor, theDayOf(dueDate)))
          .filter(
            (occurrence) =>
              occurrence.equipmentName === equipmentName &&
              occurrence.activityName === activityName &&
              occurrence.dueDate === jalaliDateToIsoDate(dueDate),
          )
          .map((occurrence) => occurrenceStatusLabels[occurrence.status]);
        await Ensure.that(statuses, equals([statusLabel])).performAs(actor);
      },
    ),
};

/**
 * «مقدار تاخیر تعویض روغن اکسترودر 1 برای موعد «…» در برنامه کلی تعمیرات و نگهداری «…» باشد» —
 * one occurrence's delay amount in the overview («N روز», or «-»): off the page the actor is
 * looking at (its «مقدار تاخیر» column), or over the API (`daysLate`) by an observer.
 */
export const EnsureOccurrenceDelayAmount = {
  onThePage: (
    maintenanceTask: string,
    dueDate: string,
    delayAmount: string,
  ): Task =>
    Task.where(
      d`#actor ensures the overview shows ${maintenanceTask} due ${dueDate} as ${delayAmount} late`,
      Ensure.that(
        Question.about(
          d`the overview delay amount of ${maintenanceTask} due ${dueDate}`,
          async (actor) => {
            const task = theMaintenanceTaskNamed(maintenanceTask);
            return (await actor.answer(TheOverviewRows()))
              .filter(isRowOf(task))
              .filter((row) => row[Column.dueDate] === dueDate)
              .map((row) => row[Column.delayAmount]);
          },
        ),
        equals([delayAmount]),
      ),
    ),

  viaApi: (
    maintenanceTask: string,
    dueDate: string,
    delayAmount: string,
  ): Interaction =>
    Interaction.where(
      d`#actor ensures the overview has ${maintenanceTask} due ${dueDate} as ${delayAmount} late`,
      async (actor) => {
        const { activityName, equipmentName } =
          theMaintenanceTaskNamed(maintenanceTask);
        const amounts = (await readPmOverview(actor, theDayOf(dueDate)))
          .filter(
            (occurrence) =>
              occurrence.equipmentName === equipmentName &&
              occurrence.activityName === activityName &&
              occurrence.dueDate === jalaliDateToIsoDate(dueDate),
          )
          .map((occurrence) => delayAmountLabel(occurrence.daysLate));
        await Ensure.that(amounts, equals([delayAmount])).performAs(actor);
      },
    ),
};

/**
 * «تعویض روغن اکسترودر 1 در برنامه روزانه «…» نباشد» — read over the API by an observer whose
 * system clock has been moved to that day first (`maintenance-records.ts#asTheSystemAdminOn`).
 */
export const EnsureNotInDailyPmScheduleViaApi = (
  maintenanceTask: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${maintenanceTask} is not in today's daily PM schedule`,
    async (actor) => {
      const { activityName, equipmentName } =
        theMaintenanceTaskNamed(maintenanceTask);
      const tasks = (await readDailyPmSchedule(actor)).filter(
        (task) =>
          task.equipmentName === equipmentName &&
          task.activityName === activityName,
      );
      await Ensure.that(tasks, equals([])).performAs(actor);
    },
  );

/**
 * «تعویض روغن اکسترودر 2 در برنامه روزانه «…» باشد» — the positive twin: that day's list (the clock
 * moved there first) holds the task.
 */
export const EnsureInDailyPmScheduleViaApi = (
  maintenanceTask: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${maintenanceTask} is in today's daily PM schedule`,
    async (actor) => {
      const { activityName, equipmentName } =
        theMaintenanceTaskNamed(maintenanceTask);
      const tasks = (await readDailyPmSchedule(actor)).filter(
        (task) =>
          task.equipmentName === equipmentName &&
          task.activityName === activityName,
      );
      await Ensure.that(tasks.length, isGreaterThan(0)).performAs(actor);
    },
  );

/** «هیچ کاری از اکسترودر 1 در برنامه روزانه «…» نباشد» — likewise, for any of its activities. */
export const EnsureNothingOfEquipmentInDailyPmScheduleViaApi = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures nothing of ${equipmentName} is in today's daily PM schedule`,
    async (actor) => {
      const tasks = (await readDailyPmSchedule(actor)).filter(
        (task) => task.equipmentName === equipmentName,
      );
      await Ensure.that(tasks, equals([])).performAs(actor);
    },
  );
