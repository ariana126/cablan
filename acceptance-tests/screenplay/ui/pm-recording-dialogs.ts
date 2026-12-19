import { By, PageElement, PageElements } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';
import { formFieldLabelled } from './form-field';

/**
 * Lean Page Objects for the dialogs PM recording goes through since issue #161 — recording starts
 * from a scan of the equipment's QR on `/pm-schedule/daily` only
 * (`docs/superpowers/specs/2026-12-19-pm-scan-only-recording-design.md`). Locate elements and
 * report what they say — nothing else; the behaviour lives in
 * `screenplay/maintenance-management/pm-scan.ts`.
 *
 * Every locator is the markup contract of the plan of the same date ("Task 3 → Interfaces"), an
 * ASSUMPTION until a suite run confirms it against the frontend's markup. A timeout here is the
 * first thing to check against the screenshot in the living documentation.
 */

/**
 * The scan dialog «اسکن QR تجهیز» opens (`PmScanDialog`), the same mechanism as QC's: the camera's
 * picture. ASSUMPTION: a `role="dialog"` named by its head, «اسکن QR تجهیز».
 */
export const PmScanDialog = {
  dialog: () =>
    PageElement.located(
      By.role('dialog', { name: 'اسکن QR تجهیز', exact: true }),
    ).describedAs('the PM QR scan dialog'),

  /**
   * «برای این تجهیز کار سررسیده یا عقب افتاده ای نیست» — what a scan of equipment with nothing due
   * says instead of opening a recording dialog. Wherever it is shown (the scan dialog, or a
   * snackbar): the innermost element holding its opening words, which carry no ZWNJ whatever the
   * rest is spelled with. Structural, **not gated**.
   */
  nothingDueMessage: () =>
    PageElement.located(
      By.xpath(
        `//*[contains(normalize-space(.), '${NOTHING_DUE_OPENING}')][not(.//*[contains(normalize-space(.), '${NOTHING_DUE_OPENING}')])]`,
      ),
    ).describedAs('the nothing-due message of the PM scan'),
};

const NOTHING_DUE_OPENING = 'برای این تجهیز کار سررسیده';

/**
 * The recording dialog a scan opens (`PmRecordingDialog`): `role="dialog"` named exactly by the
 * scanned equipment, one `mat-checkbox` per due or overdue row, named «{activity} {dueDate}», a ticked
 * row's «توضیحات {activity}» and «ساعت کارکرد {activity}», «ثبت انجام» and the footer's «پایان».
 *
 * A submission dialog opened over it may carry the same name, so this is the *first* dialog of that
 * name — the one opened earlier, as for QC.
 */
const recordingDialogOf = (equipmentName: string) =>
  PageElements.located(By.role('dialog', { name: equipmentName, exact: true }))
    .first()
    .describedAs(`the PM recording dialog of "${equipmentName}"`);

const OPERATING_HOURS = (activityName: string) => `ساعت کارکرد ${activityName}`;

export const PmRecordingDialog = {
  dialogOf: recordingDialogOf,

  /** Every open dialog named by the equipment — none, when its recording is not offered. */
  dialogsNamed: (equipmentName: string) =>
    PageElements.located(
      By.role('dialog', { name: equipmentName, exact: true }),
    ).describedAs(`dialogs named "${equipmentName}"`),

  /**
   * A row's checkbox, named «{activity} {dueDate}» — matched on the activity and the space after
   * it, whatever digits the due date is written in.
   */
  workCheckbox: (equipmentName: string, activityName: string) =>
    PageElement.located(
      By.role('checkbox', {
        name: new RegExp(`^\\s*${escapedForARegExp(activityName)}(\\s|$)`),
      }),
    )
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the "${activityName}" checkbox of "${equipmentName}"`),

  /** Every checkbox in the dialog — one per row it offers. */
  workCheckboxes: (equipmentName: string) =>
    PageElements.located(By.role('checkbox'))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the work checkboxes of "${equipmentName}"`),

  /** A ticked row's notes, a textbox labelled «توضیحات {activity}». */
  notesField: (equipmentName: string, activityName: string) =>
    PageElement.located(
      By.role('textbox', { name: `توضیحات ${activityName}`, exact: true }),
    )
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the notes of "${activityName}" on "${equipmentName}"`),

  /**
   * A ticked row's operating hours, the `mat-form-field` labelled «ساعت کارکرد {activity}» — a
   * **text** input, since the Gherkin types «دوازده» and «abc» into it. Found through its label
   * whatever its role.
   */
  operatingHoursField: (activityName: string) =>
    PageElement.located(By.css('input, textarea'))
      .of(formFieldLabelled(OPERATING_HOURS(activityName)))
      .describedAs(`the operating hours of "${activityName}"`),

  /** The `<mat-error>` of that field. Structural anchor, **not gated**. */
  operatingHoursError: (activityName: string) =>
    PageElement.located(By.css('mat-error'))
      .of(formFieldLabelled(OPERATING_HOURS(activityName)))
      .describedAs(`the operating hours error of "${activityName}"`),

  /** Any field error or alert in the dialog — how it says what was wrong. Structural, ungated. */
  problems: (equipmentName: string) =>
    PageElements.located(By.css('mat-error, [role="alert"]'))
      .of(recordingDialogOf(equipmentName))
      .describedAs(
        `the problems shown in the PM recording dialog of "${equipmentName}"`,
      ),

  /** The dialog on top — the recording dialog while nothing is stacked over it. */
  topmost: () =>
    PageElements.located(By.role('dialog'))
      .last()
      .describedAs('the dialog on top'),

  /** «ثبت انجام», which sends the ticked rows. */
  recordButton: (equipmentName: string) =>
    PageElement.located(By.role('button', { name: 'ثبت انجام', exact: true }))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the record button of "${equipmentName}"`),

  /** «پایان», the footer button that closes the recording dialog. */
  finishButton: (equipmentName: string) =>
    PageElement.located(By.role('button', { name: 'پایان', exact: true }))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the finish button of "${equipmentName}"`),
};

/**
 * The submission dialog «ثبت انجام» opens: each item's outcome, and «بستن». It is stacked over the
 * recording dialog, so it is the **last** dialog open. ASSUMPTION, following QC's submission
 * dialog: the answer is a `role="status"` holding one list item per item sent — its activity's
 * name, then «ثبت شد», or «ثبت نشد» and why.
 */
const submissionDialog = () =>
  PageElements.located(By.role('dialog'))
    .last()
    .describedAs('the PM submission dialog');

export const PmSubmissionDialog = {
  /** One list item per item sent, inside the dialog's answer. */
  results: () =>
    PageElements.located(By.css('[role="status"] li'))
      .of(submissionDialog())
      .describedAs('the per-item results of the PM submission'),

  /**
   * «بستن», shown with the result. Unscoped on purpose: no other dialog that can be open has a
   * button of that name (the recording dialog's footer is «پایان»).
   */
  closeButton: () =>
    PageElement.located(
      By.role('button', { name: 'بستن', exact: true }),
    ).describedAs('the close button of the PM submission dialog'),
};
