import { randomUUID } from 'node:crypto';
import {
  Activity,
  actorCalled,
  Answerable,
  AnswersQuestions,
  d,
  Duration,
  Interaction,
  notes,
  Question,
  QuestionAdapter,
  Task,
  UsesAbilities,
  Wait,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  includes,
  isPresent,
  isTrue,
} from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import {
  Click,
  Enter,
  isVisible,
  Page,
  PageElement,
  Scroll,
  Text,
} from '@serenity-js/web';
import type { Locator } from 'playwright';
import { systemClock } from '../../support/system-clock';
import {
  InstallTheFakeCamera,
  ShowTheCameraTheQrOf,
} from '../common/fake-camera';
import { isGone } from '../common/is-gone';
import { tehranJalaliDateOf } from '../common/jalali-datetime';
import { NoteTheSubmissionKind } from '../common/last-submission';
import { readAsTheSystemAdmin } from '../common/observer';
import { LogInAsPersona } from '../common/personas';
import {
  POLLING_INTERVAL,
  POLLING_INTERVAL_MS,
  WaitUntil,
} from '../common/polling';
import { keepingTheSpotlight } from '../common/spotlight';
import { taskDependingOn } from '../common/task-depending-on';
import { qrPayloadOf } from '../quality-control/qc-api';
import { DailyPmSchedulePage } from '../ui/daily-pm-schedule-page';
import {
  PmRecordingDialog,
  PmScanDialog,
  PmSubmissionDialog,
} from '../ui/pm-recording-dialogs';
import { RegisterEquipmentUnlessRegistered } from './equipment';
import {
  asTheGherkinWritesIt,
  ListRow,
  LocateDailyPmSchedulePage,
  onlyTheColumnsOf,
  theNameOfTheDailyEquipment,
} from './maintenance-pages';
import { DailyPmTaskReadModel } from './maintenance-api';
import { theEquipmentNamed, thePlanItemFor } from './maintenance-records';
import { PutActivityInPmPlan } from './pm-plan';

/**
 * PM recording starts from a scan of the equipment's QR only (issue #161,
 * `docs/superpowers/specs/2026-12-19-pm-scan-only-recording-design.md`) — the last five rules of
 * recording-maintenance-execution.feature, and daily-pm-schedule's and role-based-home-page's
 * scan rules. The daily list (`/pm-schedule/daily`) and the technical dashboard only show the
 * work; the daily list's one «اسکن QR تجهیز» button opens the camera, and a recognised sticker
 * (`CABLAN-EQ:<equipment uuid>`, the one QC prints — `qc-api.ts#qrPayloadOf`) opens a recording
 * dialog of that equipment's due and overdue rows, exactly its rows of `GET pm-schedule/daily`.
 * The operator ticks what they did, each ticked row with its own notes and operating hours, and
 * «ثبت انجام» records them all at once; the submission dialog tells each item's outcome.
 *
 * Doors: every plain browser sentence goes through the scan with the fake camera
 * (`common/fake-camera.ts`) and the dialogs of `ui/pm-recording-dialogs.ts`. The passive «… پس از
 * اسکن با هم ثبت کرده باشد …» and the resend go to the group route over HTTP, `POST equipment/:id/
 * pm-executions` `{ submissionId, items: [{ planItemId, notes?, operatingHours? }] }` → 200
 * `{ results: [{ planItemId, activityName, outcome, executionId, dueDate, problemType }] }`, since a
 * lost answer can't be staged in a browser. Facts about the records are read over the API by the
 * system admin, with `pm-executions.ts`'s steps.
 */

/** How long a scan may take to be answered — see `quality-control/qc-inspection.ts#SCAN_TIMEOUT`. */
const SCAN_TIMEOUT = Duration.ofSeconds(15);

/** How long a sending may take to be answered by the dialogs. */
const ANSWER_DEADLINE_MS = 10_000;

/** «دست کم یک کار باید انتخاب شود» — what «ثبت انجام» says with nothing ticked. */
const A_WORK_MUST_BE_CHOSEN = 'دست کم یک کار باید انتخاب شود';

/** A page's text as the Gherkin writes it, with a ZWNJ read as the space the Gherkin writes. */
const asWritten = (text: string): string =>
  asTheGherkinWritesIt(text.replace(/‌/g, ' '));

/** Whether `element` is in the page now, without waiting — a missing parent counts as absent. */
const isThere = async (
  actor: AnswersQuestions & UsesAbilities,
  element: Answerable<PageElement>,
): Promise<boolean> => {
  try {
    return await (await actor.answer(element)).isPresent();
  } catch {
    return false;
  }
};

const pause = () =>
  new Promise((resolve) => setTimeout(resolve, POLLING_INTERVAL_MS));

// ---------------------------------------------------------------------------------------------
// The scan

/**
 * Whether the page has answered a scan of the equipment: its recording dialog is open, or the page
 * says it has nothing due, or the scan dialog has closed.
 */
const TheScanHasBeenAnswered = (equipmentName: string) =>
  Question.about(
    d`whether the scan of ${equipmentName} was answered`,
    async (actor) => {
      if (
        (await actor.answer(
          PmRecordingDialog.dialogsNamed(equipmentName).count(),
        )) > 0
      ) {
        return true;
      }
      if (await isThere(actor, PmScanDialog.nothingDueMessage())) {
        return true;
      }
      return !(await isThere(actor, PmScanDialog.dialog()));
    },
  );

export const ScanThePmQr = {
  /**
   * «… QR تجهیز «…» را در برنامه روزانه اسکن می کند» — on `/pm-schedule/daily`: «اسکن QR تجهیز»,
   * the equipment's QR held in front of the (fake) camera, and the page waited for until it has
   * answered — the recording dialog opened, or the page said nothing is due. An unread code fails
   * here.
   */
  using: (equipmentName: string): Task =>
    Task.where(
      d`#actor scans the QR of ${equipmentName} on the daily PM schedule`,
      InstallTheFakeCamera(),
      LocateDailyPmSchedulePage(),
      WaitUntil(DailyPmSchedulePage.scanButton(), isPresent()),
      Click.on(DailyPmSchedulePage.scanButton()),
      WaitUntil(PmScanDialog.dialog(), isPresent()),
      ShowTheCameraTheQrOf(
        Question.about(d`the QR of ${equipmentName}`, () =>
          qrPayloadOf(theEquipmentNamed(equipmentName).id),
        ),
      ),
      Wait.upTo(SCAN_TIMEOUT)
        .until(TheScanHasBeenAnswered(equipmentName), isTrue())
        .pollingEvery(POLLING_INTERVAL),
    ),
};

/**
 * «… QR تجهیز «…» را در برنامه روزانه اسکن کرده باشد» — the scan, and its recording dialog loaded
 * with its rows: what a following «پس از آن …» changes behind the operator's back.
 */
export const HaveScannedThePmQr = (equipmentName: string): Task =>
  Task.where(
    d`#actor has scanned the QR of ${equipmentName} on the daily PM schedule`,
    ScanThePmQr.using(equipmentName),
    WaitUntil(PmRecordingDialog.recordButton(equipmentName), isPresent()),
    WaitUntil(
      PmRecordingDialog.workCheckboxes(equipmentName).first(),
      isPresent(),
    ),
  );

/**
 * «برنامه روزانه با دوربین اسکن باز به او نشان داده شود» — the home page's shortcut opened
 * `/pm-schedule/daily` (the page drops its `?scan=true` once the scan has started) with the scan
 * dialog already open over it.
 */
export const EnsureShownTheDailyListWithTheScanOpen = (): Task =>
  Task.where(
    '#actor ensures they are shown the daily PM schedule with the scan open',
    WaitUntil(Page.current().url().pathname, equals('/pm-schedule/daily')),
    // Present, not the page heading: an open dialog marks the page behind it `aria-hidden`.
    WaitUntil(PmScanDialog.dialog(), isPresent()),
  );

// ---------------------------------------------------------------------------------------------
// What a scan offers

/**
 * Every row the recording dialog offers, as the Gherkin writes it: «فعالیت» and «موعد» from the
 * row's checkbox label («{activity} {dueDate}»), «وضعیت» from the row around it. ASSUMPTION: a row
 * is the outermost element around its `mat-checkbox` that holds no other one, and its text names
 * the status as the daily list does («سررسیده» / «عقب افتاده»). Read in one pass in the browser.
 */
export const ThePmRecordableRows = (
  equipmentName: string,
): QuestionAdapter<ListRow[]> =>
  Question.about(d`the work offered for ${equipmentName}`, async (actor) => {
    const dialog = await actor.answer(
      PmRecordingDialog.dialogOf(equipmentName),
    );
    const native = (await dialog.nativeElement()) as Locator;
    const read = await native.evaluate((node) =>
      Array.from(node.querySelectorAll('mat-checkbox')).map((box) => {
        let row: Element = box;
        while (
          row.parentElement !== null &&
          row.parentElement !== node &&
          row.parentElement.querySelectorAll('mat-checkbox').length === 1
        ) {
          row = row.parentElement;
        }
        return { label: box.textContent ?? '', row: row.textContent ?? '' };
      }),
    );
    return read.map(({ label, row }): ListRow => {
      const written = asWritten(label);
      const dueDate = /\d{4}\/\d{2}\/\d{2}/.exec(written)?.[0] ?? '';
      const rowText = asWritten(row);
      return {
        فعالیت: written.replace(dueDate, '').trim(),
        موعد: dueDate,
        وضعیت: rowText.includes('عقب افتاده')
          ? 'عقب افتاده'
          : rowText.includes('سررسیده')
            ? 'سررسیده'
            : '',
      };
    });
  });

/**
 * «کارهای قابل ثبت اکسترودر 1 به صورت زیر باشد» — the recording dialog offers exactly these rows,
 * in this order (the daily list's: overdue first), on the columns the Gherkin names.
 */
export const EnsureTheRecordableWorkIs = (
  equipmentName: string,
  expected: ListRow[],
): Task =>
  Task.where(
    d`#actor ensures the work offered for ${equipmentName} is ${expected}`,
    WaitUntil(PmRecordingDialog.dialogOf(equipmentName), isVisible()),
    Ensure.that(
      Question.about(
        d`the work offered for ${equipmentName}, as the Gherkin reads it`,
        async (actor) =>
          onlyTheColumnsOf(
            expected,
            await actor.answer(ThePmRecordableRows(equipmentName)),
          ),
      ),
      equals(expected),
    ),
  );

/**
 * «تعویض روغن در کارهای قابل ثبت اکسترودر 1 نباشد» — either the recording dialog is open and does
 * not offer that activity, or (nothing else due) no dialog opened and the page said so.
 */
export const EnsureNotRecordable = (
  activityName: string,
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${activityName} is not offered for ${equipmentName}`,
    async (actor) => {
      const opened = async () =>
        (await actor.answer(
          PmRecordingDialog.dialogsNamed(equipmentName).count(),
        )) > 0;
      await WaitUntil(
        Question.about(
          'whether the scan opened a dialog or said nothing is due',
          async (reader) =>
            (await opened()) ||
            (await isThere(reader, PmScanDialog.nothingDueMessage())),
        ),
        isTrue(),
      ).performAs(actor);
      if (!(await opened())) {
        return;
      }
      const activities = (
        await actor.answer(ThePmRecordableRows(equipmentName))
      ).map((row) => row['فعالیت']);
      await Ensure.that(
        activities.includes(activityName),
        equals(false),
      ).performAs(actor);
    },
  );

/** The rows of `GET pm-schedule/daily` for one equipment — what its scan must offer. */
const dueRowsOf = async (
  equipmentName: string,
): Promise<DailyPmTaskReadModel[]> =>
  (
    await readAsTheSystemAdmin<DailyPmTaskReadModel[]>('pm-schedule/daily')
  ).filter((row) => row.equipmentId === theEquipmentNamed(equipmentName).id);

/**
 * «امکان ثبت انجام کارهای تجهیز «…» به او داده شود» — the recording dialog of that equipment is
 * open, with a checkbox for each of its due and overdue rows (and no other) and «ثبت انجام».
 */
export const EnsureOfferedToRecordThePmWorkOf = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures they are offered to record the PM work of ${equipmentName}`,
    async (actor) => {
      await WaitUntil(
        PmRecordingDialog.dialogOf(equipmentName),
        isVisible(),
      ).performAs(actor);
      const due = await dueRowsOf(equipmentName);
      await Ensure.that(due.length > 0, isTrue()).performAs(actor);
      for (const row of due) {
        await Ensure.that(
          PmRecordingDialog.workCheckbox(equipmentName, row.activityName),
          isPresent(),
        ).performAs(actor);
      }
      await Ensure.that(
        PmRecordingDialog.workCheckboxes(equipmentName).count(),
        equals(due.length),
      ).performAs(actor);
      await Ensure.that(
        PmRecordingDialog.recordButton(equipmentName),
        isPresent(),
      ).performAs(actor);
    },
  );

/**
 * «امکان ثبت انجام کارهای تجهیز «…» به او داده نشود» — no dialog of that equipment is open, and its
 * panel on the daily list, if the list shows it, holds no checkbox and no «ثبت انجام …». Read
 * structurally, so the check holds under another equipment's open dialog. After «… بدون اسکن QR …
 * را در برنامه روزانه انتخاب می کند» the panel is open, so its rows are drawn and the check is about
 * something.
 */
export const EnsureNotOfferedToRecordThePmWorkOf = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures they are not offered to record the PM work of ${equipmentName}`,
    async (actor) => {
      await Ensure.that(
        PmRecordingDialog.dialogsNamed(equipmentName).count(),
        equals(0),
      ).performAs(actor);
      for (const section of await actor.answer(
        DailyPmSchedulePage.equipmentSections(),
      )) {
        if (
          (await theNameOfTheDailyEquipment(actor, section)) !== equipmentName
        ) {
          continue;
        }
        await Ensure.that(
          DailyPmSchedulePage.recordButtonsOf(section).count(),
          equals(0),
        ).performAs(actor);
        await Ensure.that(
          DailyPmSchedulePage.checkboxesOf(section).count(),
          equals(0),
        ).performAs(actor);
      }
    },
  );

// ---------------------------------------------------------------------------------------------
// Recording through the dialogs

/** One row ticked in a recording, with what is written beside it — nothing when absent. */
export interface PmWorkDone {
  activityName: string;
  notes?: string;
  /** As the Gherkin writes it («1250», «abc»), typed as is. */
  operatingHours?: string;
}

interface PmRecordingNotes {
  /** The row whose operating hours the last recording typed, for «پیغام خطای ساعت کارکرد …». */
  activityWithOperatingHours: string;
}

/** Notes which ticked row carries operating hours, so its error can be found afterwards. */
const NoteTheRowWithOperatingHours = (work: PmWorkDone[]): Activity[] => {
  const withHours = work.find((item) => item.operatingHours !== undefined);
  return withHours === undefined
    ? []
    : [
        notes<PmRecordingNotes>().set(
          'activityWithOperatingHours',
          withHours.activityName,
        ),
      ];
};

/**
 * Ticks one row and writes its notes and operating hours. Fields are waited for as *present*: an
 * empty, unfocused Material field never passes `isVisible`'s hit-test, and `Enter` scrolls and
 * checks the rest.
 */
const TickTheRow = (
  equipmentName: string,
  { activityName, notes: text, operatingHours }: PmWorkDone,
): Activity[] => [
  Click.on(PmRecordingDialog.workCheckbox(equipmentName, activityName)),
  ...(text === undefined
    ? []
    : [
        WaitUntil(
          PmRecordingDialog.notesField(equipmentName, activityName),
          isPresent(),
        ),
        Enter.theValue(text).into(
          PmRecordingDialog.notesField(equipmentName, activityName),
        ),
      ]),
  ...(operatingHours === undefined
    ? []
    : [
        WaitUntil(
          PmRecordingDialog.operatingHoursField(activityName),
          isPresent(),
        ),
        Enter.theValue(operatingHours).into(
          PmRecordingDialog.operatingHoursField(activityName),
        ),
      ]),
];

/**
 * Leaves the dialogs once a sending was answered: «بستن» on the result, then «پایان» on the
 * recording dialog unless closing the result closed it too.
 */
const LeaveTheDialogs = async (
  actor: AnswersQuestions & UsesAbilities,
  equipmentName: string,
): Promise<void> => {
  await WaitUntil(PmSubmissionDialog.closeButton(), isVisible()).performAs(
    actor,
  );
  await Click.on(PmSubmissionDialog.closeButton()).performAs(actor);
  await WaitUntil(PmSubmissionDialog.closeButton(), isGone()).performAs(actor);
  const deadline = Date.now() + 2_000;
  while (Date.now() < deadline) {
    if (
      (await actor.answer(
        PmRecordingDialog.dialogsNamed(equipmentName).count(),
      )) === 0
    ) {
      return;
    }
    if (
      await (
        await actor.answer(PmRecordingDialog.finishButton(equipmentName))
      ).isVisible()
    ) {
      await Click.on(PmRecordingDialog.finishButton(equipmentName)).performAs(
        actor,
      );
      await WaitUntil(
        PmRecordingDialog.dialogsNamed(equipmentName).count(),
        equals(0),
      ).performAs(actor);
      return;
    }
    await pause();
  }
};

/**
 * The page's answer to «ثبت انجام»: the submission dialog's result («بستن» shown), or the recording
 * dialog telling what was wrong — a field error, an alert, or «دست کم یک کار …» — which leaves it
 * open for the step that reads it. With `leave`, a result is closed and the recording dialog left
 * with «پایان». Throws when neither comes in time, so no following step judges a sending whose
 * answer never came.
 */
const WaitForTheRecordingToBeAnswered = (
  equipmentName: string,
  { leave }: { leave: boolean },
): Interaction =>
  Interaction.where(
    d`#actor waits for the PM recording of ${equipmentName} to be answered`,
    async (actor) => {
      const deadline = Date.now() + ANSWER_DEADLINE_MS;
      do {
        if (await isThere(actor, PmSubmissionDialog.closeButton())) {
          if (leave) {
            await LeaveTheDialogs(actor, equipmentName);
          }
          return;
        }
        if (
          (await isThere(actor, PmRecordingDialog.dialogOf(equipmentName))) &&
          ((await actor.answer(
            PmRecordingDialog.problems(equipmentName).count(),
          )) > 0 ||
            asWritten(
              await actor.answer(
                Text.of(PmRecordingDialog.dialogOf(equipmentName)),
              ),
            ).includes(A_WORK_MUST_BE_CHOSEN))
        ) {
          return;
        }
        await pause();
      } while (Date.now() < deadline);
      throw new Error(
        `The PM recording of "${equipmentName}" was not answered within ${ANSWER_DEADLINE_MS / 1000} s: no result and no error.`,
      );
    },
  );

export const RecordPmWorkTogether = {
  /**
   * «… پس از اسکن QR تجهیز «…» انجام کارهای زیر را با هم ثبت می کند» / «… فقط انجام «…» را ثبت می
   * کند», and every older «… انجام … را (با توضیحات / ساعت کارکرد …) ثبت می کند» about *how* — the
   * scan, each row ticked with its notes and operating hours, «ثبت انجام», and once the result is
   * in, «بستن» and «پایان». A form refusal (invalid operating hours) leaves the dialog open.
   */
  using: (equipmentName: string, work: PmWorkDone[]): Task =>
    Task.where(
      d`#actor records ${work.map((item) => item.activityName)} on ${equipmentName} after scanning its QR`,
      ...NoteTheRowWithOperatingHours(work),
      ScanThePmQr.using(equipmentName),
      WaitUntil(PmRecordingDialog.recordButton(equipmentName), isPresent()),
      ...work.flatMap((item) => TickTheRow(equipmentName, item)),
      Click.on(PmRecordingDialog.recordButton(equipmentName)),
      WaitForTheRecordingToBeAnswered(equipmentName, { leave: true }),
    ),

  /**
   * «… تلاش می کند انجام «A» و «B» … را با هم ثبت کند» — in the recording dialog the actor already
   * has open: tick, «ثبت انجام», and the result left on screen for «به او گفته شود …».
   */
  inTheOpenDialog: (equipmentName: string, work: PmWorkDone[]): Task =>
    Task.where(
      d`#actor tries to record ${work.map((item) => item.activityName)} on ${equipmentName} together`,
      WaitUntil(PmRecordingDialog.recordButton(equipmentName), isPresent()),
      ...work.flatMap((item) => TickTheRow(equipmentName, item)),
      Click.on(PmRecordingDialog.recordButton(equipmentName)),
      WaitForTheRecordingToBeAnswered(equipmentName, { leave: false }),
    ),

  /**
   * «… پس از اسکن QR تجهیز «…» تلاش می کند بدون انتخاب هیچ کاری انجام کارها را ثبت کند» — the scan,
   * then «ثبت انجام» with nothing ticked; the dialog's answer is left on screen.
   */
  choosingNothing: (equipmentName: string): Task =>
    Task.where(
      d`#actor tries to record the work of ${equipmentName} with nothing chosen`,
      ScanThePmQr.using(equipmentName),
      WaitUntil(PmRecordingDialog.recordButton(equipmentName), isPresent()),
      Click.on(PmRecordingDialog.recordButton(equipmentName)),
      WaitForTheRecordingToBeAnswered(equipmentName, { leave: false }),
    ),
};

/** The Gherkin's work table: «فعالیت», «توضیحات» and «ساعت کارکرد», where «-» means none. */
export const pmWorkFrom = (rows: Record<string, string>[]): PmWorkDone[] =>
  rows.map((row) => {
    const given = (column: string): string | undefined => {
      const text = (row[column] ?? '-').trim();
      return text === '-' || text === '' ? undefined : text;
    };
    const text = given('توضیحات');
    const operatingHours = given('ساعت کارکرد');
    return {
      activityName: (row['فعالیت'] ?? '').trim(),
      ...(text === undefined ? {} : { notes: text }),
      ...(operatingHours === undefined ? {} : { operatingHours }),
    };
  });

// ---------------------------------------------------------------------------------------------
// What the operator is told — on screen

/**
 * «به او گفته شود که دست کم یک کار باید انتخاب شود» — the dialog on top, the recording dialog
 * still open, says so. Compared with ZWNJ read as a space and whitespace collapsed.
 */
export const EnsureToldAWorkMustBeChosen = (): Task =>
  Task.where(
    '#actor ensures they were told to choose at least one work',
    WaitUntil(
      Text.of(PmRecordingDialog.topmost()).as(asWritten),
      includes(A_WORK_MUST_BE_CHOSEN),
    ),
  );

/**
 * The submission dialog's per-item results, each read as: which of `activities` it names, «ثبت
 * شد» or «ثبت نشد», and whether its reason says the row is not active («غیرفعال» / «فعال نیست»).
 */
const TheReportedOutcomes = (activities: string[]) =>
  Question.about('the outcome shown for each item', async (actor) =>
    (await actor.answer(Text.ofAll(PmSubmissionDialog.results()))).map(
      (raw) => {
        const text = asWritten(raw);
        const refused = text.includes('ثبت نشد');
        return {
          activityName: activities.find((name) => text.includes(name)) ?? text,
          outcome: refused
            ? 'ثبت نشد'
            : text.includes('ثبت شد')
              ? 'ثبت شد'
              : text,
          notActive: refused && text.includes('فعال'),
        };
      },
    ),
  );

/**
 * «به او گفته شود که «A» ثبت شد و «B» ثبت نشد چون در برنامه «…» فعال نیست» — the submission
 * dialog lists A recorded and B refused, its reason that the row is not active in the plan, in the
 * order sent. ASSUMPTION: the reason's wording follows the single-record dialog's («این فعالیت در
 * برنامهٔ تجهیز غیرفعال شده است.»), so it is matched on «فعال».
 */
export const EnsureToldTheOutcomeOfEachItem = (
  recorded: string,
  refused: string,
): Task =>
  Task.where(
    d`#actor ensures they were told ${recorded} was recorded and ${refused} was not, as it is not active`,
    WaitUntil(PmSubmissionDialog.closeButton(), isVisible()),
    Ensure.that(
      TheReportedOutcomes([recorded, refused]),
      equals([
        { activityName: recorded, outcome: 'ثبت شد', notActive: false },
        { activityName: refused, outcome: 'ثبت نشد', notActive: true },
      ]),
    ),
  );

/**
 * «پیغام خطای ساعت کارکرد نشان داده شود» — the recording dialog, still open, shows the error of the
 * operating-hours field the recording typed into.
 */
export const EnsureOperatingHoursErrorShown = (): Task =>
  taskDependingOn(
    '#actor ensures the recording dialog shows the operating hours error',
    notes<PmRecordingNotes>().get('activityWithOperatingHours'),
    (activityName) => [
      WaitUntil(
        PmRecordingDialog.operatingHoursError(activityName),
        isVisible(),
      ),
    ],
  );

// ---------------------------------------------------------------------------------------------
// Submissions over HTTP — the passive Givens and the resend

interface PmSubmissionBody {
  submissionId: string;
  items: Array<{ planItemId: string; notes?: string; operatingHours?: number }>;
}

interface PmSubmission {
  resource: string;
  body: PmSubmissionBody;
}

export interface PmItemResultReadModel {
  planItemId: string;
  activityName: string | null;
  outcome: 'recorded' | 'refused';
  executionId: string | null;
  dueDate: string | null;
  problemType: string | null;
}

interface PmSubmissionReadModel {
  results: PmItemResultReadModel[];
}

interface PmSubmissionNotes {
  /** The submission as the resend must send it — every item, under the same `submissionId`. */
  lastPmSubmission: PmSubmission;
  /** What the first sending made of each item it carried, as the system answered. */
  firstPmSendingResults: PmItemResultReadModel[];
}

/** A fresh submission of the equipment's rows of these activities, under a new `submissionId`. */
const aNewPmSubmission = (
  equipmentName: string,
  activities: string[],
): PmSubmission => ({
  resource: `equipment/${theEquipmentNamed(equipmentName).id}/pm-executions`,
  body: {
    submissionId: randomUUID(),
    items: activities.map((activityName) => ({
      planItemId: thePlanItemFor(equipmentName, activityName).id,
    })),
  },
});

/**
 * Sends `sent` (the response left as it came) and notes `toResend` as the submission a resend
 * sends — the same one, unless a precondition stages a first sending that carried only part of it.
 */
const SendThePmSubmission = (
  sent: PmSubmission,
  toResend: PmSubmission = sent,
): Task =>
  Task.where(
    d`#actor submits ${sent.body} (via API)`,
    notes<PmSubmissionNotes>().set('lastPmSubmission', toResend),
    NoteTheSubmissionKind('pm'),
    Send.a(PostRequest.to(sent.resource).with(sent.body)),
  );

/** The outcome of each item, as the last response reports it, in the order sent. */
const TheItemOutcomes = () =>
  Question.about('the outcome reported for each PM item', async (actor) =>
    (
      await actor.answer(LastResponse.body<PmSubmissionReadModel>())
    ).results.map(({ activityName, outcome }) => ({ activityName, outcome })),
  );

const NoteWhatTheFirstSendingRecorded = (): Interaction =>
  Interaction.where(
    '#actor notes what the first sending of the PM submission recorded',
    async (actor) => {
      const { results } = await actor.answer(
        LastResponse.body<PmSubmissionReadModel>(),
      );
      await notes<PmSubmissionNotes>()
        .set('firstPmSendingResults', results)
        .performAs(actor);
    },
  );

/**
 * «{persona} انجام «A» و «B» اکسترودر 1 را پس از اسکن با هم ثبت کرده باشد اما نتیجه آن به او نرسیده
 * باشد» (both recorded) / «… و فقط «A» ثبت شده باشد» (`onlyRecorded`) — the persona sends the group
 * route a submission, and it is noted on their notepad for the resend. A PM row has no
 * reactivation route, so a first sending that recorded only A is staged as a first sending that
 * carried only A, under the same `submissionId` the noted submission of both items has — which is
 * what the system holds after a partly accepted one. The answer is checked (200, every item sent
 * `recorded`), or a submission that silently failed would let the resend make the records and the
 * scenario pass without proving anything. The spotlight stays where it was.
 */
export const pmSubmittedTogetherAsAPrecondition = async (
  personaName: string,
  equipmentName: string,
  activities: string[],
  onlyRecorded?: string,
): Promise<void> => {
  const whole = aNewPmSubmission(equipmentName, activities);
  const sent: PmSubmission =
    onlyRecorded === undefined
      ? whole
      : {
          resource: whole.resource,
          body: {
            submissionId: whole.body.submissionId,
            items: [
              { planItemId: thePlanItemFor(equipmentName, onlyRecorded).id },
            ],
          },
        };
  const sentActivities =
    onlyRecorded === undefined ? activities : [onlyRecorded];
  await keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      LogInAsPersona(personaName),
      SendThePmSubmission(sent, whole),
      Ensure.that(LastResponse.status(), equals(200)),
      Ensure.that(
        TheItemOutcomes(),
        equals(
          sentActivities.map((activityName) => ({
            activityName,
            outcome: 'recorded',
          })),
        ),
      ),
      NoteWhatTheFirstSendingRecorded(),
    ),
  );
};

/**
 * The resend's own answer: 200, every item now `recorded`, each item the first sending recorded
 * reported with **that** record's `executionId` — found, not made again — and every other item with
 * a record of its own, different from every earlier one. Without this a refused or failed resend
 * would still leave the record counts the `Then`s read.
 */
const EnsureTheResendKeptWhatWasAlreadyRecorded = (): Interaction =>
  Interaction.where(
    '#actor ensures the resend recorded every item without recording any twice',
    async (actor) => {
      await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
      const first = await actor.answer(
        notes<PmSubmissionNotes>().get('firstPmSendingResults'),
      );
      const submission = await actor.answer(
        notes<PmSubmissionNotes>().get('lastPmSubmission'),
      );
      const { results } = await actor.answer(
        LastResponse.body<PmSubmissionReadModel>(),
      );
      await Ensure.that(
        results.map(({ planItemId, outcome }) => ({ planItemId, outcome })),
        equals(
          submission.body.items.map(({ planItemId }) => ({
            planItemId,
            outcome: 'recorded',
          })),
        ),
      ).performAs(actor);
      const earlierIds = first
        .map((result) => result.executionId)
        .filter((id): id is string => id !== null);
      for (const result of results) {
        const earlier =
          first.find((each) => each.planItemId === result.planItemId)
            ?.executionId ?? null;
        if (earlier === null) {
          await Ensure.that(
            result.executionId !== null &&
              !earlierIds.includes(result.executionId),
            isTrue(),
          ).performAs(actor);
        } else {
          await Ensure.that(result.executionId, equals(earlier)).performAs(
            actor,
          );
        }
      }
    },
  );

export const ResendThePmSubmission = {
  /** The noted PM submission, unchanged, same `submissionId`, its answer held to the first's. */
  viaApi: (): Task =>
    Task.where(
      '#actor resends the same PM submission (via API)',
      Send.a(
        PostRequest.to(
          notes<PmSubmissionNotes>()
            .get('lastPmSubmission')
            .as((submission) => submission.resource),
        ).with(
          notes<PmSubmissionNotes>()
            .get('lastPmSubmission')
            .as((submission) => submission.body),
        ),
      ),
      EnsureTheResendKeptWhatWasAlreadyRecorded(),
    ),
};

// ---------------------------------------------------------------------------------------------
// The scan button always within reach (daily-pm-schedule's last rule)

/** The fixture equipment's names: «دستگاه 1» … «دستگاه N», none of them a name the specs use. */
const fixtureEquipmentName = (index: number) => `دستگاه ${index + 1}`;

/** The activity every fixture equipment has due. */
const FIXTURE_ACTIVITY = 'بازدید دوره ای';

/**
 * «اینکه N تجهیز با کار سررسیده در سیستم ثبت شده باشد» — N equipment, each with one activity first
 * due on the system's today (the Tehran date of its clock, which this scenario does not move), so
 * the daily list shows N panels: several screens' worth on a phone. Over the API, each equipment
 * registered only unless it already is.
 */
export const RegisterEquipmentWithWorkDueToday = (count: number): Task => {
  const today = tehranJalaliDateOf(systemClock.now());
  return Task.where(
    d`#actor registers ${count} equipment, each with work due today`,
    ...Array.from({ length: count }, (_, index) => [
      RegisterEquipmentUnlessRegistered(fixtureEquipmentName(index)),
      PutActivityInPmPlan({
        equipmentName: fixtureEquipmentName(index),
        activityName: FIXTURE_ACTIVITY,
        intervalDays: '30',
        firstDueDate: today,
      }),
    ]).flat(),
  );
};

/**
 * «… در برنامه روزانه تا انتهای فهرست تجهیزات پایین می رود» — `/pm-schedule/daily`, the list
 * loaded, then scrolled until its last equipment panel is on screen. `Scroll.to` brings it into
 * view through whichever ancestor scrolls (the document, on a phone).
 */
export const ScrollToTheEndOfTheDailyPmList = (): Task =>
  Task.where(
    '#actor scrolls to the end of the daily PM list',
    LocateDailyPmSchedulePage(),
    WaitUntil(DailyPmSchedulePage.lastEquipmentSection(), isPresent()),
    Scroll.to(DailyPmSchedulePage.lastEquipmentSection()),
  );
