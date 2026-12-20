import { By, PageElement, PageElements } from '@serenity-js/web';
import { JalaliDateTimeField } from './jalali-datetime-field';

const PROFORMA = 'پیش‌فاکتور';
const WARNINGS = 'هشدارها';
const HISTORY = 'سابقه';
const APPROVAL_DIALOG = 'تأیید پیش‌فاکتور';
const APPROVAL_DATE = 'تاریخ تأیید';
const REASON = 'دلیل';
const SUBMIT = 'ثبت';

/**
 * Lean Page Object for one pro-forma's page, `/finance/proformas/:reference` (finance area 1,
 * pro-forma status; markup contract pinned in `docs/superpowers/plans/2026-12-20-finance-proforma-status.md`).
 * Locates elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/finance/proforma-status.ts`.
 *
 * ASSUMPTION — the page is written after this file, so every locator below is the pinned contract,
 * not something seen in a rendered page. A timeout here is the first thing to check against the
 * screenshot in the living documentation.
 */
const historyTable = () =>
  PageElement.located(
    By.role('table', { name: HISTORY, exact: true }),
  ).describedAs('pro-forma history table');

const warnings = () =>
  PageElement.located(
    By.role('region', { name: WARNINGS, exact: true }),
  ).describedAs('pro-forma warnings');

const openDialog = () =>
  PageElement.located(By.role('dialog')).describedAs('the open move dialog');

export const ProformaPage = {
  /** ASSUMPTION: the `<h1>` reads «پیش‌فاکتور <number>». */
  heading: (number: string) =>
    PageElement.located(
      By.role('heading', {
        name: `${PROFORMA} ${number}`,
        level: 1,
        exact: true,
      }),
    ).describedAs(`heading of pro-forma ${number}`),

  /**
   * ASSUMPTION: the facts are one `<dl>` — «تاریخ», «اعتبار تا», «مشتری», «کد تفصیلی», «مبلغ نهایی
   * (ریال)», «وضعیت», «تاریخ تأیید» — each `<dt>` followed by its `<dd>`. Read pairwise, by
   * position. Structural, ungated.
   */
  factTerms: () =>
    PageElements.located(By.css('dl dt')).describedAs('pro-forma fact terms'),

  factValues: () =>
    PageElements.located(By.css('dl dd')).describedAs('pro-forma fact values'),

  /**
   * ASSUMPTION: one button per allowed move, named exactly «تأیید», «برگشت به در انتظار تأیید»,
   * «ابطال», «مختومه کردن», «بازگشایی»; a move not allowed has no button at all.
   */
  moveButtons: (label: string) =>
    PageElements.located(
      By.role('button', { name: label, exact: true }),
    ).describedAs(`«${label}» move buttons`),

  moveButton: (label: string) =>
    PageElement.located(
      By.role('button', { name: label, exact: true }),
    ).describedAs(`«${label}» move button`),

  /** ASSUMPTION: a `region` named «هشدارها», present only when there is a flag. */
  warningsRegions: () =>
    PageElements.located(
      By.role('region', { name: WARNINGS, exact: true }),
    ).describedAs('pro-forma warnings regions'),

  /** ASSUMPTION: one `listitem` per flag inside «هشدارها» — its label, then its fix in Nosa. */
  warningItems: () =>
    PageElements.located(By.role('listitem'))
      .of(warnings())
      .describedAs('pro-forma warning items'),

  /** ASSUMPTION: the table «سابقه» (a native `<table mat-table>` named by `aria-label`). */
  historyTable,

  /** ASSUMPTION: the history's header cells (`<th>`). Structural, ungated. */
  historyHeaders: () =>
    PageElements.located(By.css('thead th'))
      .of(historyTable())
      .describedAs('pro-forma history headers'),

  /** ASSUMPTION: one body row per move, newest first. Structural, ungated. */
  historyRows: () =>
    PageElements.located(By.css('tbody tr'))
      .of(historyTable())
      .describedAs('pro-forma history rows'),

  /** ASSUMPTION: a history row's cells — scope with `.of(row)`. Structural, ungated. */
  historyCells: () =>
    PageElements.located(By.css('td')).describedAs('pro-forma history cells'),

  /** ASSUMPTION: while the page loads it shows a `role="progressbar"`. */
  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'pro-forma loading indicator',
    ),

  /** Every open dialog — a move's dialog is the only one the page opens. */
  dialogs: () =>
    PageElements.located(By.role('dialog')).describedAs('open dialogs'),

  /**
   * ASSUMPTION: a move's dialog is a `mat-dialog` (`role="dialog"`). Approve's is named «تأیید
   * پیش‌فاکتور»; the contract says the others are "titled by the move" without spelling the title,
   * so they are reached as *the* open dialog.
   */
  openDialog,

  approvalDialog: () =>
    PageElement.located(
      By.role('dialog', { name: APPROVAL_DIALOG, exact: true }),
    ).describedAs('approval dialog'),

  /**
   * ASSUMPTION: the approval date is the shared Jalali calendar control (`app-jalali-datetime-field`
   * with no clock): a read-only textbox labelled «تاریخ تأیید», defaulting to today, and the calendar
   * toggle «باز کردن تقویم تاریخ تأیید» — the toggle's name is the shared component's convention;
   * the contract names only the field.
   */
  approvalDateField: () =>
    JalaliDateTimeField.labelled({
      dateLabel: APPROVAL_DATE,
      timeLabel: `ساعت ${APPROVAL_DATE}`,
      boundName: APPROVAL_DATE,
    }),

  /** ASSUMPTION: the other moves' textarea, labelled «دلیل». */
  reasonField: () =>
    PageElement.located(By.role('textbox', { name: REASON, exact: true }))
      .of(openDialog())
      .describedAs('reason field'),

  /** ASSUMPTION: the dialog's «ثبت». */
  submitButton: () =>
    PageElement.located(By.role('button', { name: SUBMIT, exact: true }))
      .of(openDialog())
      .describedAs('move dialog submit button'),

  /** ASSUMPTION: field errors are `mat-error`s. Structural, ungated. */
  fieldErrors: () =>
    PageElements.located(By.css('mat-error'))
      .of(openDialog())
      .describedAs('move dialog field errors'),
};
