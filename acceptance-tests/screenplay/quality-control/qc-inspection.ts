import {
  AnswersQuestions,
  d,
  Duration,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
  UsesAbilities,
  Wait,
} from '@serenity-js/core';
import { POLLING_INTERVAL, WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import {
  Ensure,
  equals,
  isGreaterThan,
  isPresent,
  isTrue,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import {
  Attribute,
  Click,
  isVisible,
  Page,
  PageElement,
  Scroll,
  Text,
} from '@serenity-js/web';
import {
  InstallTheFakeCamera,
  ShowTheCameraTheQrOf,
} from '../common/fake-camera';
import { tehranJalaliDateTimeOf } from '../common/jalali-datetime';
import { readAsTheSystemAdmin } from '../common/observer';
import { taskDependingOn } from '../common/task-depending-on';
import {
  asTheGherkinWritesIt,
  ListRow,
  onlyTheColumnsOf,
  TheRowsOf,
} from '../maintenance-management/maintenance-pages';
import { theEquipmentNamed } from '../maintenance-management/maintenance-records';
import {
  QcInspectionPage,
  QcRecordingDialog,
  QcScanDialog,
} from '../ui/qc-inspection-page';
import {
  equipmentIdInQrPayload,
  QcEquipmentReadModel,
  QcInstant,
  qrPayloadOf,
  readQcEquipment,
} from './qc-api';
import { LocateQcInspectionPage } from './qc-pages';
import { rememberThePrintedQr, theEquipmentIdNamed } from './qc-records';

/**
 * The inspector's side of QC — recording-qc-execution.feature's last executions and its QR rule.
 *
 * **The QR code.** Its payload is the plain text `CABLAN-EQ:<equipment uuid>` (the design's "QR
 * code" section); the PDF «دانلود QR تجهیز» produces on `/equipment` and the camera scanner on
 * `/qc-inspection` are both frontend-only adapters around it, and the backend only ever sees the
 * equipment id. So "printing" a QR here means taking down the payload of the equipment as it is
 * then. Scanning has two doors: «… QR چاپ شده قبلی را اسکن می کند» asks `GET qc-inspections/
 * :equipmentId` for the id it names — what the scanner does once it has decoded the image — while
 * «… QR تجهیز «…» را اسکن می کند» (the scan-only rule) holds the code in front of the page's real
 * scanner through a fake camera (`common/fake-camera.ts`), drawn from the same payload.
 * ASSUMPTION: the PDF carries exactly that payload; the suite neither downloads the PDF nor decodes
 * its image.
 *
 * **Recording starts from a scan only** (`docs/superpowers/specs/2026-11-24-qc-scan-only-
 * recording-design.md`). `/qc-inspection` lists every in-service equipment's activities with their
 * last execution and offers no way to record; a scan of an equipment's QR opens the recording
 * dialog for that equipment, and only that one.
 *
 * **Closed equipment cards** (design `docs/superpowers/specs/2026-12-21-collapse-qc-inspection-by-
 * equipment-design.md`). The page opens as one closed panel per equipment, each header saying how
 * long ago the equipment was last visited; an equipment's activities are drawn only once its panel
 * is opened (`OpenQcEquipment`). Every time on the page is relative («۲ ساعت پیش»), computed by the
 * browser from its own clock, which the login put on the system's (`common/clock.ts`).
 *
 * **Last executions.** «… فعالیت های QC تجهیز … را مشاهده می کند» (with or without «بدون اسکن QR»)
 * is the inspector opening that equipment on `/qc-inspection` — «آخرین انجام فعالیت های QC تجهیز …
 * به صورت زیر باشد» / «… به او نشان داده شود» read its table. «آخرین انجام «…» روی «…» «…» باشد»
 * reads `GET qc-equipment/:id`, an exact time.
 */

/** The payload «دانلود QR تجهیز» puts on the equipment's sticker, for its current id. */
const DownloadTheQrOf = (
  equipmentName: string,
  keep: (payload: string) => void,
): Interaction =>
  Interaction.where(
    d`#actor downloads the QR of ${equipmentName}`,
    async (actor) => {
      keep(qrPayloadOf(await theEquipmentIdNamed(actor, equipmentName)));
    },
  );

/** «QR تجهیز «…» چاپ شده باشد». */
export const PrintTheQrOf = (equipmentName: string): Interaction =>
  DownloadTheQrOf(equipmentName, rememberThePrintedQr);

/** «… و QR آن را دوباره دریافت کرده باشد» — a new sticker; the printed one stays on the machine. */
export const DownloadTheQrAgain = (equipmentName: string): Interaction =>
  DownloadTheQrOf(equipmentName, () => undefined);

/**
 * How long a scan may take to be answered: the decoder is loaded only when the camera opens, reads
 * a frame about every half second, and the equipment is then looked up — longer than the suite's
 * default 5 s on a cold frontend.
 */
const SCAN_TIMEOUT = Duration.ofSeconds(15);

export const ScanTheQr = {
  /**
   * «… QR تجهیز «…» را اسکن می کند» — on `/qc-inspection`: «اسکن QR تجهیز», the equipment's QR
   * held in front of the (fake) camera, and the scan dialog waited for until it has closed — a
   * recognised code of recordable equipment closes it, so a refusal or an unread code fails here.
   */
  using: (equipmentName: string): Task =>
    Task.where(
      d`#actor scans the QR of ${equipmentName}`,
      InstallTheFakeCamera(),
      LocateQcInspectionPage(),
      WaitUntil(QcInspectionPage.loadingIndicator(), isGone()),
      Click.on(QcInspectionPage.scanButton()),
      WaitUntil(QcScanDialog.dialog(), isPresent()),
      ShowTheCameraTheQrOf(
        Question.about(d`the QR of ${equipmentName}`, () =>
          qrPayloadOf(theEquipmentNamed(equipmentName).id),
        ),
      ),
      Wait.upTo(SCAN_TIMEOUT)
        .until(QcScanDialog.dialog(), isGone())
        .pollingEvery(POLLING_INTERVAL),
    ),

  /**
   * «… QR چاپ شده قبلی را اسکن می کند» — the scanner decodes the payload and opens the inspection
   * view of the equipment it names. The response is left for the step that judges it.
   */
  viaApiUsing: (payload: string): Task =>
    Task.where(
      d`#actor scans the QR ${payload}`,
      Send.a(
        GetRequest.to(`qc-inspections/${equipmentIdInQrPayload(payload)}`),
      ),
    ),
};

/**
 * «فعالیت های QC تجهیز «…» به او نشان داده شود» — the scan opened the equipment by that (current)
 * name, with the activities assigned to it now.
 */
export const EnsureShownTheQcActivitiesOf = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures they were shown the QC activities of ${equipmentName}`,
    async (actor) => {
      await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
      const shown = await actor.answer(
        LastResponse.body<QcEquipmentReadModel>(),
      );
      await Ensure.that(shown.name, equals(equipmentName)).performAs(actor);
      const assigned = await readAsTheSystemAdmin<QcEquipmentReadModel>(
        `qc-equipment/${shown.id}`,
      );
      await Ensure.that(
        shown.activities.map((activity) => activity.activityName).sort(),
        equals(
          assigned.activities.map((activity) => activity.activityName).sort(),
        ),
      ).performAs(actor);
      await Ensure.that(shown.activities.length, isGreaterThan(0)).performAs(
        actor,
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// The inspection page

/**
 * «… صفحه بازرسی حین تولید را باز می کند» — `/qc-inspection`, loaded: nothing loading, and either
 * its equipment (one closed panel each) or its "no equipment" message, which is what tells "empty"
 * from "not loaded yet". It opens no equipment.
 */
export const LocateTheQcInspectionList = (): Task =>
  Task.where(
    '#actor locates the QC inspection list',
    LocateQcInspectionPage(),
    WaitUntil(
      Question.about(
        'whether the QC inspection list has loaded',
        async (actor) => {
          const loading = await actor.answer(
            QcInspectionPage.loadingIndicator(),
          );
          if (await loading.isPresent()) {
            return false;
          }
          if (
            (await actor.answer(QcInspectionPage.equipmentPanels().count())) > 0
          ) {
            return true;
          }
          const empty = await actor.answer(QcInspectionPage.emptyState());
          return empty.isPresent();
        },
      ),
      isTrue(),
    ),
  );

/** Whether an equipment's panel is open — its header's `aria-expanded`. */
const isTheQcEquipmentOpen = async (
  actor: AnswersQuestions & UsesAbilities,
  panel: PageElement,
): Promise<boolean> =>
  (await actor.answer(
    Attribute.called('aria-expanded').of(
      QcInspectionPage.equipmentHeaderOf(panel),
    ),
  )) === 'true';

/** The name a panel's header carries, as the Gherkin writes it. */
const theNameOfTheQcEquipment = async (
  actor: AnswersQuestions & UsesAbilities,
  panel: PageElement,
): Promise<string> =>
  asTheGherkinWritesIt(
    await actor.answer(Text.of(QcInspectionPage.equipmentNameOf(panel))),
  );

/** Clicks the equipment's header unless its panel is open already — never a click that closes it. */
const ClickTheQcEquipmentUnlessOpen = (equipmentName: string): Interaction =>
  Interaction.where(
    d`#actor clicks ${equipmentName} unless it is open`,
    async (actor) => {
      const panel = await actor.answer(
        QcInspectionPage.equipmentPanel(equipmentName),
      );
      if (!(await isTheQcEquipmentOpen(actor, panel))) {
        await Click.on(QcInspectionPage.equipmentHeaderOf(panel)).performAs(
          actor,
        );
      }
    },
  );

/**
 * «… تجهیز «…» را در بازرسی حین تولید انتخاب می کند» — on the inspection list the actor is looking
 * at, opens that equipment's panel unless it is open, leaving every other panel as it is, and waits
 * for its table, which is drawn only once the panel opens.
 */
export const OpenQcEquipment = (equipmentName: string): Task =>
  Task.where(
    d`#actor opens the QC activities of ${equipmentName}`,
    WaitUntil(QcInspectionPage.equipmentPanel(equipmentName), isPresent()),
    ClickTheQcEquipmentUnlessOpen(equipmentName),
    WaitUntil(QcInspectionPage.activitiesTableOf(equipmentName), isPresent()),
    Scroll.to(QcInspectionPage.activitiesTableOf(equipmentName)),
  );

/**
 * «… (بدون اسکن QR) فعالیت های QC تجهیز «…» را مشاهده می کند» — `/qc-inspection`, nothing scanned,
 * the equipment opened and its table loaded.
 */
export const ViewTheQcActivitiesOf = {
  using: (equipmentName: string): Task =>
    Task.where(
      d`#actor looks at the QC activities of ${equipmentName}`,
      LocateTheQcInspectionList(),
      OpenQcEquipment(equipmentName),
      WaitUntil(
        QcInspectionPage.rowsOf(equipmentName).count(),
        isGreaterThan(0),
      ),
    ),
};

const EQUIPMENT = 'تجهیز';
const LAST_VISIT = 'آخرین بازدید';

/** Every equipment of the inspection list, in page order: its name and its last visit. */
const TheQcInspectionEquipment = (): QuestionAdapter<ListRow[]> =>
  Question.about('the equipment of the QC inspection list', async (actor) => {
    const read: ListRow[] = [];
    for (const panel of await actor.answer(
      QcInspectionPage.equipmentPanels(),
    )) {
      read.push({
        [EQUIPMENT]: await theNameOfTheQcEquipment(actor, panel),
        [LAST_VISIT]: asTheGherkinWritesIt(
          await actor.answer(Text.of(QcInspectionPage.lastVisitOf(panel))),
        ),
      });
    }
    return read;
  });

/** The names of the equipment whose activities are open on the inspection list, in page order. */
const TheOpenQcEquipment = (): QuestionAdapter<string[]> =>
  Question.about(
    'the open equipment of the QC inspection list',
    async (actor) => {
      const open: string[] = [];
      for (const panel of await actor.answer(
        QcInspectionPage.equipmentPanels(),
      )) {
        if (await isTheQcEquipmentOpen(actor, panel)) {
          open.push(await theNameOfTheQcEquipment(actor, panel));
        }
      }
      return open;
    },
  );

/**
 * «تجهیزات بازرسی حین تولید به صورت زیر باشند» — exactly these equipment, in this order, each with
 * the last visit its header writes («تجهیز» | «آخرین بازدید»). Read as the page opened: nothing is
 * opened for it.
 */
export const EnsureTheQcInspectionEquipmentIs = (expected: ListRow[]): Task =>
  Task.where(
    d`#actor ensures the QC inspection list shows the equipment ${expected}`,
    Ensure.that(
      Question.about(
        'the equipment of the QC inspection list, as the Gherkin names it',
        async (actor) =>
          onlyTheColumnsOf(
            expected,
            await actor.answer(TheQcInspectionEquipment()),
          ),
      ),
      equals(expected),
    ),
  );

/**
 * «فعالیت های هیچ تجهیزی در بازرسی حین تولید باز نباشد» — some equipment is listed, so the check is
 * about something, and none of it is open.
 */
export const EnsureNoQcEquipmentIsOpen = (): Task =>
  Task.where(
    '#actor ensures no equipment is open on the QC inspection list',
    Ensure.that(QcInspectionPage.equipmentPanels().count(), isGreaterThan(0)),
    Ensure.that(TheOpenQcEquipment(), equals([])),
  );

/**
 * «فقط فعالیت های تجهیز «…» در بازرسی حین تولید باز باشد» — that equipment is the one open, and its
 * activities are drawn.
 */
export const EnsureOnlyTheQcEquipmentOpenIs = (equipmentName: string): Task =>
  Task.where(
    d`#actor ensures only ${equipmentName} is open on the QC inspection list`,
    Ensure.that(TheOpenQcEquipment(), equals([equipmentName])),
    WaitUntil(QcInspectionPage.rowsOf(equipmentName).count(), isGreaterThan(0)),
  );

/**
 * «آخرین بازدید «…» در بازرسی حین تولید «…» باشد» — the time since the equipment's last visit its
 * header writes, as the Gherkin writes it («2 ساعت پیش», «بدون بازدید»).
 */
export const EnsureTheLastVisitShownFor = (
  equipmentName: string,
  expected: string,
): Task =>
  Task.where(
    d`#actor ensures the QC inspection list shows the last visit of ${equipmentName} as ${expected}`,
    WaitUntil(QcInspectionPage.equipmentPanel(equipmentName), isPresent()),
    Ensure.that(
      Question.about(
        d`the last visit shown for ${equipmentName}`,
        async (actor) =>
          asTheGherkinWritesIt(
            await actor.answer(
              Text.of(
                QcInspectionPage.lastVisitOf(
                  QcInspectionPage.equipmentPanel(equipmentName),
                ),
              ),
            ),
          ),
      ),
      equals(expected),
    ),
  );

const ACTIVITY = 'فعالیت';

const byActivity = (rows: ListRow[]): ListRow[] =>
  [...rows].sort((a, b) =>
    (a[ACTIVITY] ?? '').localeCompare(b[ACTIVITY] ?? ''),
  );

/**
 * «آخرین انجام فعالیت های QC تجهیز «…» به صورت زیر باشد» — the equipment's table on the page shows
 * exactly these activities with these last executions, compared on the Gherkin's columns in
 * whatever order the page lists them.
 */
export const EnsureTheLastQcExecutionsShownFor = (
  equipmentName: string,
  expected: ListRow[],
): Task =>
  Task.where(
    d`#actor ensures the page shows the last QC executions of ${equipmentName} as ${expected}`,
    Ensure.that(
      Question.about(
        d`the last QC executions shown for ${equipmentName}`,
        async (actor) =>
          byActivity(
            onlyTheColumnsOf(
              expected,
              await actor.answer(
                TheRowsOf(d`the QC activities of ${equipmentName}`, {
                  columnHeaders: () =>
                    QcInspectionPage.columnHeadersOf(equipmentName),
                  rows: () => QcInspectionPage.rowsOf(equipmentName),
                  rowCells: QcInspectionPage.rowCells,
                }),
              ),
            ),
          ),
      ),
      equals(byActivity(expected)),
    ),
  );

/** «آخرین انجام «…» روی «…» «1405/07/01 11:30» باشد» — over every record of the pair, ever. */
export const EnsureTheLastQcExecutionOf = (
  activityName: string,
  equipmentName: string,
  at: QcInstant,
): Interaction =>
  Interaction.where(
    d`#actor ensures ${activityName} on ${equipmentName} was last done at ${at}`,
    async (actor) => {
      const folder = await readQcEquipment(
        actor,
        await theEquipmentIdNamed(actor, equipmentName),
      );
      const status = folder.activities.find(
        (activity) => activity.activityName === activityName,
      );
      await Ensure.that(
        status?.lastPerformedAt
          ? tehranJalaliDateTimeOf(status.lastPerformedAt)
          : null,
        equals(`${at.date} ${at.time}`),
      ).performAs(actor);
    },
  );

/** The names of the activities assigned to the equipment now, read as the System Admin. */
const assignedActivitiesOf = async (equipmentName: string): Promise<string[]> =>
  (
    await readAsTheSystemAdmin<QcEquipmentReadModel>(
      `qc-equipment/${theEquipmentNamed(equipmentName).id}`,
    )
  ).activities
    .map((activity) => activity.activityName)
    .sort((a, b) => a.localeCompare(b));

const LAST_EXECUTION = 'آخرین انجام';

/**
 * «آخرین انجام فعالیت های QC تجهیز «…» به او نشان داده شود» — the equipment's table lists exactly
 * its assigned activities, each with a last execution (a time, or «بدون سابقه»).
 */
export const EnsureShownTheLastQcExecutionsOf = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures the page shows the last QC execution of every activity of ${equipmentName}`,
    async (actor) => {
      const rows = await actor.answer(
        TheRowsOf(d`the QC activities of ${equipmentName}`, {
          columnHeaders: () => QcInspectionPage.columnHeadersOf(equipmentName),
          rows: () => QcInspectionPage.rowsOf(equipmentName),
          rowCells: QcInspectionPage.rowCells,
        }),
      );
      await Ensure.that(
        rows
          .map((row) => row[ACTIVITY] ?? '')
          .sort((a, b) => a.localeCompare(b)),
        equals(await assignedActivitiesOf(equipmentName)),
      ).performAs(actor);
      await Ensure.that(
        rows.every((row) => (row[LAST_EXECUTION] ?? '').trim() !== ''),
        isTrue(),
      ).performAs(actor);
    },
  );

/**
 * «امکان ثبت انجام فعالیت های تجهیز «…» به او داده شود» — the recording dialog of that equipment is
 * open, with a result choice for each activity assigned to it (and no other) and «ثبت انجام».
 */
export const EnsureOfferedToRecordTheQcActivitiesOf = (
  equipmentName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures they are offered to record the QC activities of ${equipmentName}`,
    async (actor) => {
      await WaitUntil(
        QcRecordingDialog.dialogOf(equipmentName),
        isVisible(),
      ).performAs(actor);
      const assigned = await assignedActivitiesOf(equipmentName);
      for (const activityName of assigned) {
        await Ensure.that(
          QcRecordingDialog.activityChoice(equipmentName, activityName),
          isPresent(),
        ).performAs(actor);
      }
      await Ensure.that(
        QcRecordingDialog.activityChoices(equipmentName).count(),
        equals(assigned.length),
      ).performAs(actor);
      await Ensure.that(
        QcRecordingDialog.recordButton(equipmentName),
        isPresent(),
      ).performAs(actor);
    },
  );

/**
 * «امکان ثبت انجام فعالیت های تجهیز «…» به او داده نشود» — no dialog of that equipment is open,
 * and its panel on the list (which must be there) holds no result choice and no «ثبت انجام». A closed
 * panel draws nothing, so the panel is opened first whenever the page can be used — no dialog
 * open over it — and the check is then about its activities. Under another equipment's open dialog
 * the page can't be used at all; the panel is read structurally as it stands.
 */
export const EnsureNotOfferedToRecordTheQcActivitiesOf = (
  equipmentName: string,
): Task =>
  Task.where(
    d`#actor ensures they are not offered to record the QC activities of ${equipmentName}`,
    Ensure.that(
      QcRecordingDialog.dialogsNamed(equipmentName).count(),
      equals(0),
    ),
    Ensure.that(QcInspectionPage.equipmentPanel(equipmentName), isPresent()),
    taskDependingOn(
      d`#actor opens ${equipmentName} unless a dialog covers the page`,
      QcInspectionPage.openDialogs().count(),
      (openDialogs) =>
        openDialogs === 0 ? [OpenQcEquipment(equipmentName)] : [],
    ),
    Ensure.that(
      QcInspectionPage.recordingChoices()
        .of(QcInspectionPage.equipmentPanel(equipmentName))
        .count(),
      equals(0),
    ),
    Ensure.that(
      QcInspectionPage.recordButtons()
        .of(QcInspectionPage.equipmentPanel(equipmentName))
        .count(),
      equals(0),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The scan button always within reach (issue #160)

/**
 * «… در صفحه بازرسی حین تولید تا انتهای فهرست تجهیزات پایین می رود» — `/qc-inspection`, the list
 * loaded, then scrolled until its last equipment's (closed) panel is on screen. `Scroll.to` brings the element into
 * view through whichever ancestor scrolls (the document, in a real browser at phone width), so the
 * task assumes nothing about which one it is.
 */
export const ScrollToTheEndOfTheQcInspectionList = (): Task =>
  Task.where(
    '#actor scrolls to the end of the QC inspection list',
    LocateTheQcInspectionList(),
    WaitUntil(QcInspectionPage.lastEquipmentPanel(), isPresent()),
    Scroll.to(QcInspectionPage.lastEquipmentPanel()),
  );

/**
 * «صفحه بازرسی حین تولید با دوربین اسکن باز به او نشان داده شود» — the home page's shortcut opened
 * `/qc-inspection` (the page drops its `?scan=true` once the scan has started, issue #130) with the
 * scan dialog already open over it.
 */
export const EnsureShownTheQcInspectionPageWithTheScanOpen = (): Task =>
  Task.where(
    '#actor ensures they are shown the QC inspection page with the scan open',
    WaitUntil(Page.current().url().pathname, equals('/qc-inspection')),
    // Present, not the page heading: an open dialog marks the page behind it `aria-hidden`, so no
    // role locator finds the heading while the scan is open.
    WaitUntil(QcScanDialog.dialog(), isPresent()),
  );
