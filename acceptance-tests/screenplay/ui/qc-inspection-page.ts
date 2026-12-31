import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { errorOfFieldLabelled } from './form-field';

/**
 * One equipment's `mat-expansion-panel` — the one whose header's `.qc-equipment__title` reads
 * exactly the name. Found structurally rather than by role, so it is still reachable while an open
 * dialog marks the page behind it `aria-hidden`. Equipment names in the specs never hold an
 * apostrophe, so the name is a plain XPath string literal. Structural, **not gated**.
 */
const equipmentPanel = (equipmentName: string) =>
  PageElement.located(
    By.xpath(
      `//app-data-sheet//mat-expansion-panel[.//*[contains(concat(' ', normalize-space(@class), ' '), ' qc-equipment__title ')][normalize-space(.)='${equipmentName}']]`,
    ),
  ).describedAs(`the QC panel of "${equipmentName}"`);

/**
 * The table of one equipment's activities, inside its panel — drawn only while the panel is open,
 * so a closed equipment has none. Structural, **not gated**.
 */
const activitiesTableOf = (equipmentName: string) =>
  PageElement.located(By.css('table'))
    .of(equipmentPanel(equipmentName))
    .describedAs(`QC activities table of "${equipmentName}"`);

/**
 * Lean Page Object for `/qc-inspection` («بازرسی حین تولید» under «کنترل کیفیت حین تولید» — issue #119): the
 * «اسکن QR تجهیز» button, and below it every in-service equipment with QC activities, which the
 * inspector schedules their next inspections from. **The list is view only** (the scan-only rule,
 * `docs/superpowers/specs/2026-11-24-qc-scan-only-recording-design.md`): nothing on it records —
 * recording starts from a scan, in `QcRecordingDialog` below. Locates elements and reports what
 * they say — nothing else; the behaviour lives in `screenplay/quality-control/qc-inspection.ts` and
 * `qc-submission.ts`.
 *
 * Structure (design `docs/superpowers/specs/2026-12-21-collapse-qc-inspection-by-equipment-design.md`):
 * an `<h1>` «بازرسی حین تولید»; inside `app-data-sheet` one `mat-accordion.qc-equipment-list` with
 * one `mat-expansion-panel` per equipment, in the API's order, **all closed when the page opens**,
 * several may be open at once. A panel's header (`mat-expansion-panel-header`, role `button` with
 * `aria-expanded`) holds `.qc-equipment__title` (exactly the name) and `.qc-equipment__last-visit`
 * (a decorative SVG icon, so no text of its own, and the time since the equipment's last visit:
 * «همین الان», «۲۵ دقیقه پیش», «۲ ساعت پیش», «۳ روز پیش», or «بدون بازدید»). Its content — a
 * `mat-table` whose header cells read «فعالیت» and «آخرین انجام», each last execution written the
 * same relative way or «بدون سابقه» — is **drawn only once the panel is opened**. There is no
 * `<section>` or `h3` any more. Every relative text is in **Persian digits**; the domain layer reads
 * it back as the Gherkin writes it (`maintenance-pages.ts#asTheGherkinWritesIt`). A `role=
 * "progressbar"` only while the list loads, `app-empty-state` when there is no equipment. Header
 * text, classes and table structure are **not gated** by the accessibility check. ASSUMPTION: the
 * panel markup follows the plan's interface, not yet a rendered page.
 */
export const QcInspectionPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: 'بازرسی حین تولید', level: 1, exact: true }),
    ).describedAs('QC inspection page heading'),

  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'QC inspection loading indicator',
    ),

  /** The «no equipment» message the sheet shows instead of a list. Structural, ungated. */
  emptyState: () =>
    PageElement.located(By.css('app-data-sheet app-empty-state')).describedAs(
      'QC inspection empty state',
    ),

  /** Every equipment panel, in the page's order. Structural, **not gated**. */
  equipmentPanels: () =>
    PageElements.located(
      By.css('app-data-sheet mat-expansion-panel'),
    ).describedAs('QC inspection equipment panels'),

  equipmentPanel,

  /**
   * A panel's header — the `button` that opens and closes it; whether it is open is its
   * `aria-expanded`. Structural anchor, ungated.
   */
  equipmentHeaderOf: (panel: Answerable<PageElement>) =>
    PageElement.located(By.css('mat-expansion-panel-header'))
      .of(panel)
      .describedAs('QC equipment panel header'),

  /** The equipment's name in a panel's header. Structural, ungated. */
  equipmentNameOf: (panel: Answerable<PageElement>) =>
    PageElement.located(By.css('.qc-equipment__title'))
      .of(panel)
      .describedAs('QC equipment panel title'),

  /** The time since the equipment's last visit, in a panel's header. Structural, ungated. */
  lastVisitOf: (panel: Answerable<PageElement>) =>
    PageElement.located(By.css('.qc-equipment__last-visit'))
      .of(panel)
      .describedAs('QC equipment panel last visit'),

  activitiesTableOf,

  /** The header cells of one equipment's table. Structural, ungated. */
  columnHeadersOf: (equipmentName: string) =>
    PageElements.located(By.css('thead th'))
      .of(activitiesTableOf(equipmentName))
      .describedAs(`QC activity column headers of "${equipmentName}"`),

  /** One body row per assigned activity. Structural, ungated. */
  rowsOf: (equipmentName: string) =>
    PageElements.located(By.css('tbody tr'))
      .of(activitiesTableOf(equipmentName))
      .describedAs(`QC activity rows of "${equipmentName}"`),

  /** The cells of one row — scope with `.of(row)`. Structural, ungated. */
  rowCells: () =>
    PageElements.located(By.css('td')).describedAs('QC activity row cells'),

  /**
   * «اسکن QR تجهیز», the filled button that opens the camera dialog: in the page header, and on a
   * phone pinned to the bottom of the screen (issue #160) — one button at every width. ASSUMPTION
   * until a suite run confirms it.
   */
  scanButton: () =>
    PageElement.located(
      By.role('button', { name: 'اسکن QR تجهیز', exact: true }),
    ).describedAs('the scan button of the QC inspection page'),

  /**
   * The last equipment panel in the list — the end of the list (issue #160). The list is not paged,
   * so this is the last equipment there is. Structural, **not gated**.
   */
  lastEquipmentPanel: () =>
    PageElement.located(
      By.xpath('(//app-data-sheet//mat-expansion-panel)[last()]'),
    ).describedAs('the last equipment panel of the QC inspection list'),

  /** Every dialog open over the page, whichever it is. */
  openDialogs: () =>
    PageElements.located(By.role('dialog')).describedAs(
      'dialogs open over the QC inspection page',
    ),

  /**
   * Anything that chooses what to record — a result toggle or its group, or a checkbox, hidden from
   * assistive technology or not. Scope with `.of(panel)`; the view-only list draws none.
   * Structural, ungated.
   */
  recordingChoices: () =>
    PageElements.located(
      By.css(
        'mat-button-toggle-group, mat-button-toggle, [role="radio"], input[type="checkbox"], [role="checkbox"]',
      ),
    ).describedAs('controls that choose what to record'),

  /**
   * Any button reading «ثبت انجام» — scope with `.of(panel)`; the view-only list draws none. By
   * text rather than role for the same reason as `equipmentPanel`. Structural, ungated.
   */
  recordButtons: () =>
    PageElements.located(
      By.xpath(`.//button[normalize-space(.)='ثبت انجام']`),
    ).describedAs('«ثبت انجام» buttons'),
};

/**
 * The scan dialog «اسکن QR تجهیز» opens (`QcScanDialog`): the camera's picture, and «انصراف».
 * ASSUMPTION: a `role="dialog"` named by its head, «اسکن QR تجهیز».
 */
export const QcScanDialog = {
  dialog: () =>
    PageElement.located(
      By.role('dialog', { name: 'اسکن QR تجهیز', exact: true }),
    ).describedAs('the QR scan dialog'),
};

const choiceOf = (activityName: string) =>
  PageElement.located(
    By.role('radiogroup', { name: activityName, exact: true }),
  );

const notesLabelOf = (activityName: string) => `توضیحات ${activityName}`;

/**
 * The recording dialog a scan opens (`QcRecordingDialog`, the scan-only rule): `role="dialog"`
 * named exactly by the scanned equipment, a three-way result toggle per assigned activity (a
 * `radiogroup` named by it), «توضیحات <activity>» under «ایراد داشت» only, «ثبت انجام» and the
 * footer's «پایان». Every locator is an ASSUMPTION until a suite run confirms it against the
 * frontend's markup. The toggles and notes are not scoped to the dialog: nothing else on the screen
 * is named by an activity, and a `Then` naming only the activity has no equipment to scope by.
 *
 * The submission dialog «ثبت انجام» opens over it carries the **same** accessible name (its head is
 * the equipment's name too), so this is the *first* dialog of that name — the one opened earlier.
 */
const recordingDialogOf = (equipmentName: string) =>
  PageElements.located(By.role('dialog', { name: equipmentName, exact: true }))
    .first()
    .describedAs(`the QC recording dialog of "${equipmentName}"`);

export const QcRecordingDialog = {
  dialogOf: recordingDialogOf,

  /** Every open dialog named by the equipment — none, when its recording is not offered. */
  dialogsNamed: (equipmentName: string) =>
    PageElements.located(
      By.role('dialog', { name: equipmentName, exact: true }),
    ).describedAs(`dialogs named "${equipmentName}"`),

  /**
   * ASSUMPTION: a `mat-button-toggle-group` per assigned activity — a `radiogroup` named exactly by
   * the activity.
   */
  activityChoice: (equipmentName: string, activityName: string) =>
    choiceOf(activityName)
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the "${activityName}" choice of "${equipmentName}"`),

  /** Every choice in the dialog — their accessible names are the activities it offers. */
  activityChoices: (equipmentName: string) =>
    PageElements.located(By.role('radiogroup'))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the activity choices of "${equipmentName}"`),

  /** ASSUMPTION: one toggle of an activity's group, a `radio` named exactly by its text. */
  resultToggle: (activityName: string, label: string) =>
    PageElement.located(By.role('radio', { name: label, exact: true }))
      .of(choiceOf(activityName))
      .describedAs(`the «${label}» toggle of "${activityName}"`),

  /** ASSUMPTION: the notes textbox of an activity on «ایراد داشت», labelled «توضیحات <activity>». */
  activityNotesField: (activityName: string) =>
    PageElement.located(
      By.role('textbox', { name: notesLabelOf(activityName), exact: true }),
    ).describedAs(`the notes of "${activityName}"`),

  /** Every textbox of the open dialog, to count: none unless an activity is on «ایراد داشت». */
  textboxes: () =>
    PageElements.located(By.role('textbox'))
      .of(PageElement.located(By.role('dialog')))
      .describedAs('the textboxes of the QC recording dialog'),

  /** ASSUMPTION: the `mat-error` of an activity's notes field. */
  activityNotesError: (activityName: string) =>
    errorOfFieldLabelled(notesLabelOf(activityName)),

  /** Every `mat-error` of the dialog — what a refused «ثبت انجام» shows. Structural, ungated. */
  fieldErrors: (equipmentName: string) =>
    PageElements.located(By.css('mat-error'))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the field errors of "${equipmentName}"`),

  /** ASSUMPTION: «ثبت انجام», which opens the submission dialog. */
  recordButton: (equipmentName: string) =>
    PageElement.located(By.role('button', { name: 'ثبت انجام', exact: true }))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the record button of "${equipmentName}"`),

  /** ASSUMPTION: «پایان», the footer button that closes the recording dialog. */
  finishButton: (equipmentName: string) =>
    PageElement.located(By.role('button', { name: 'پایان', exact: true }))
      .of(recordingDialogOf(equipmentName))
      .describedAs(`the finish button of "${equipmentName}"`),
};

/**
 * The submission dialog «ثبت انجام» opens (issue #132, unchanged by the scan-only rule): it asks
 * for the tracking number once, then shows each activity's outcome («ثبت شد» / «ثبت نشد — …») in
 * place, with «بستن». It is stacked over the recording dialog, so it is the **last** dialog open.
 * Every locator is an ASSUMPTION until a suite run confirms it.
 */
const submissionDialog = () =>
  PageElements.located(By.role('dialog'))
    .last()
    .describedAs('the QC submission dialog');

export const QcSubmissionDialog = {
  /**
   * ASSUMPTION: a textbox labelled «شماره ردیابی». Not `exact`, since a required Material field's
   * accessible name may carry its asterisk. Present exactly while the submission asks for it.
   */
  trackingNumberField: () =>
    PageElement.located(By.role('textbox', { name: 'شماره ردیابی' }))
      .of(submissionDialog())
      .describedAs('the tracking number field of the QC submission dialog'),

  /** ASSUMPTION: the submit button, exactly «ثبت». */
  submitButton: () =>
    PageElement.located(By.role('button', { name: 'ثبت', exact: true }))
      .of(submissionDialog())
      .describedAs('the submit button of the QC submission dialog'),

  /**
   * ASSUMPTION: «بستن», shown with the per-activity result. Unscoped on purpose: no other dialog
   * that can be open has a button of that name (the recording dialog's footer is «پایان»).
   */
  closeButton: () =>
    PageElement.located(
      By.role('button', { name: 'بستن', exact: true }),
    ).describedAs('the close button of the QC submission dialog'),
};
