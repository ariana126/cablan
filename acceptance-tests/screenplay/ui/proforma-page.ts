import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';
import { xpathLiteral } from './form-field';
import {
  JalaliDateTimeField,
  JalaliDateTimeFieldElements,
} from './jalali-datetime-field';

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

// ---------------------------------------------------------------------------------------------
// Area 2 — settlement terms, delivery schedule, obligations (markup contract pinned in
// `docs/superpowers/plans/2026-12-21-finance-settlement-terms.md`, "UI markup contract").
//
// Every locator below is confirmed against the frontend's source (`features/finance/proforma-page.ts`,
// `proforma-terms-dialog.ts`, `proforma-deliveries-dialog.ts`, `settlement-labels.ts`), not yet by a
// suite run. The sections are `app-data-sheet`s (a `<section>` labelled by its `<h2>`); the rows are
// `<fieldset>`s named by their `<legend>`; row and delivery numbers keep Latin digits («ردیف 1»,
// «تحویل 2»); the dialogs are named by their `app-dialog-head` title.

const TERMS = 'شرایط تسویه';
const DELIVERIES = 'برنامه تحویل';
const TERMS_DIALOG = 'ویرایش شرایط تسویه';
const DELIVERIES_DIALOG = 'ویرایش برنامه تحویل';

const sectionNamed = (name: string) =>
  PageElement.located(By.role('region', { name, exact: true })).describedAs(
    `«${name}» section`,
  );

const tableNamed = (name: string) =>
  PageElement.located(By.role('table', { name, exact: true }))
    .of(sectionNamed(name))
    .describedAs(`«${name}» table`);

const termsDialog = () =>
  PageElement.located(
    By.role('dialog', { name: TERMS_DIALOG, exact: true }),
  ).describedAs('settlement terms dialog');

const deliveriesDialog = () =>
  PageElement.located(
    By.role('dialog', { name: DELIVERIES_DIALOG, exact: true }),
  ).describedAs('delivery schedule dialog');

export const groupNamed = (scope: Answerable<PageElement>, name: string) =>
  PageElement.located(By.role('group', { name, exact: true }))
    .of(scope)
    .describedAs(`group «${name}»`);

const termRow = (position: number) =>
  groupNamed(termsDialog(), `ردیف ${position}`);

const deliveryRow = (number: number) =>
  groupNamed(deliveriesDialog(), `تحویل ${number}`);

/**
 * A `mat-select` inside `scope`, an ARIA `combobox` named by its `mat-label` and then, once it holds
 * one, by its value. `values` lists what it may hold, where another label in the same row starts
 * with this one («نوع» / «نوع مبلغ»); otherwise any value follows the label.
 */
export const selectIn = (
  scope: Answerable<PageElement>,
  label: string,
  values?: readonly string[],
) =>
  PageElement.located(
    By.role('combobox', {
      name: new RegExp(
        `^${escapedForARegExp(label)}( ${
          values ? `(${values.map(escapedForARegExp).join('|')})` : '.*'
        })?$`,
      ),
    }),
  )
    .of(scope)
    .describedAs(`«${label}» select`);

/**
 * The `<input>` / `<textarea>` of the `mat-form-field` labelled exactly `label` inside `scope`,
 * whatever its role (`type="number"` is a spinbutton). The `mat-form-field` / `mat-label` anchors
 * are structural and ungated; the label text is gated.
 */
export const inputIn = (scope: Answerable<PageElement>, label: string) =>
  PageElement.located(
    By.xpath(
      `.//mat-form-field[.//mat-label[${[label, `${label}*`, `${label} *`]
        .map((accepted) => `normalize-space(.)=${xpathLiteral(accepted)}`)
        .join(' or ')}]]//*[self::input or self::textarea]`,
    ),
  )
    .of(scope)
    .describedAs(`«${label}» field`);

/**
 * The shared Jalali date control inside one row: its textbox and calendar toggle scoped to the row
 * (every row has one of the same name), its calendar popup — drawn outside the dialog, one open at
 * a time — found by the label as everywhere else.
 */
export const jalaliDateIn = (
  scope: Answerable<PageElement>,
  label: string,
): JalaliDateTimeFieldElements => {
  const field = JalaliDateTimeField.labelled({
    dateLabel: label,
    timeLabel: `ساعت ${label}`,
    boundName: label,
  });
  return {
    ...field,
    dateInput: () => field.dateInput().of(scope),
    openCalendarButton: () => field.openCalendarButton().of(scope),
  };
};

export const buttonIn = (scope: Answerable<PageElement>, name: string) =>
  PageElement.located(By.role('button', { name, exact: true }))
    .of(scope)
    .describedAs(`«${name}» button`);

/** Area 2's parts of the pro-forma page and its two dialogs. */
export const ProformaSettlement = {
  /** a `<section>` region named by its `<h2>`: «شرایط تسویه», «برنامه تحویل», «تعهدات». */
  section: sectionNamed,

  /** the «شرایط تسویه» section's `<dl>`, read pairwise. Structural, ungated. */
  termsFactTerms: () =>
    PageElements.located(By.css('dl dt'))
      .of(sectionNamed(TERMS))
      .describedAs('settlement terms fact terms'),

  termsFactValues: () =>
    PageElements.located(By.css('dl dd'))
      .of(sectionNamed(TERMS))
      .describedAs('settlement terms fact values'),

  /**
   * the tables «شرایط تسویه», «برنامه تحویل», «تعهدات», each a native `<table mat-table>`
   * named by `aria-label`, inside the section of the same name; absent while there is nothing in it.
   */
  table: tableNamed,

  tables: (name: string) =>
    PageElements.located(By.role('table', { name, exact: true }))
      .of(sectionNamed(name))
      .describedAs(`«${name}» tables`),

  /** a table's header cells (`<th>`). Structural, ungated. */
  headers: (name: string) =>
    PageElements.located(By.css('thead th'))
      .of(tableNamed(name))
      .describedAs(`«${name}» headers`),

  /** a table's body rows. Structural, ungated. */
  rows: (name: string) =>
    PageElements.located(By.css('tbody tr'))
      .of(tableNamed(name))
      .describedAs(`«${name}» rows`),

  /** a row's cells — scope with `.of(row)`. Structural, ungated. */
  cells: () => PageElements.located(By.css('td')).describedAs('table cells'),

  /** «ویرایش شرایط تسویه» / «ویرایش برنامه تحویل», present while awaiting or approved. */
  editTermsButton: () => buttonIn(sectionNamed(TERMS), TERMS_DIALOG),
  editDeliveriesButton: () =>
    buttonIn(sectionNamed(DELIVERIES), DELIVERIES_DIALOG),

  termsDialog,
  deliveriesDialog,

  /** one `role="group"` per term row, named «ردیف N» (N from 1). */
  termRow,
  termRows: () =>
    PageElements.located(By.role('group', { name: /^ردیف \d+$/ }))
      .of(termsDialog())
      .describedAs('term rows'),

  /** `mat-select` «نوع» — «پیش‌پرداخت» / «قسط». */
  termTypeSelect: (position: number) =>
    selectIn(termRow(position), 'نوع', ['پیش‌پرداخت', 'قسط']),

  /** `mat-select` «نوع مبلغ» — «مبلغ ثابت» / «درصد» / «الباقی». */
  amountKindSelect: (position: number) =>
    selectIn(termRow(position), 'نوع مبلغ'),

  /** input «مبلغ (ریال)» (fixed) or «درصد» (percentage); none for «الباقی». */
  amountField: (position: number, label: 'مبلغ (ریال)' | 'درصد') =>
    inputIn(termRow(position), label),

  /**
   * multiple `mat-select` «روش پرداخت»; its trigger writes the chosen methods joined by «، », so its
   * name is the label, then that text.
   */
  methodsSelect: (position: number) =>
    selectIn(termRow(position), 'روش پرداخت'),

  /** `mat-select` «مبنای سررسید» — «تاریخ ثابت» / «پس از تأیید» / «پس از تحویل» / «پس از فاکتور تحویل». */
  dueBasisSelect: (position: number) =>
    selectIn(termRow(position), 'مبنای سررسید'),

  /**
   * the shared Jalali date field «تاریخ سررسید» (`[withTime]="false"`, bound name = label, so the
   * toggle is «باز کردن تقویم تاریخ سررسید»); its input shows the date in Latin digits.
   */
  dueDateField: (position: number) =>
    jalaliDateIn(termRow(position), 'تاریخ سررسید'),

  /** input «تعداد روز». */
  dueDaysField: (position: number) => inputIn(termRow(position), 'تعداد روز'),

  /** `mat-select` «تحویل», options «تحویل K». */
  dueDeliverySelect: (position: number) => selectIn(termRow(position), 'تحویل'),

  /** «حذف ردیف N» inside the row; «افزودن ردیف» below the rows. */
  removeTermRowButton: (position: number) =>
    buttonIn(termRow(position), `حذف ردیف ${position}`),
  addTermRowButton: () => buttonIn(termsDialog(), 'افزودن ردیف'),

  /** one `role="group"` per delivery, named «تحویل K». */
  deliveryRow,
  deliveryRows: () =>
    PageElements.located(By.role('group', { name: /^تحویل \d+$/ }))
      .of(deliveriesDialog())
      .describedAs('delivery rows'),

  /** the shared Jalali date field «تاریخ تحویل». */
  deliveryDateField: (number: number) =>
    jalaliDateIn(deliveryRow(number), 'تاریخ تحویل'),

  /** checkbox «تاریخ نامشخص» (disables the date). */
  unknownDateCheckbox: (number: number) =>
    PageElement.located(
      By.role('checkbox', { name: 'تاریخ نامشخص', exact: true }),
    )
      .of(deliveryRow(number))
      .describedAs(`«تاریخ نامشخص» of delivery ${number}`),

  /** input «توضیح». */
  deliveryNoteField: (number: number) => inputIn(deliveryRow(number), 'توضیح'),

  /** «حذف تحویل K» inside the group; «افزودن تحویل» below the groups. */
  removeDeliveryButton: (number: number) =>
    buttonIn(deliveryRow(number), `حذف تحویل ${number}`),
  addDeliveryButton: () => buttonIn(deliveriesDialog(), 'افزودن تحویل'),

  /** textarea «دلیل», only while approved. */
  reasonFieldOf: (dialog: Answerable<PageElement>) =>
    PageElement.located(By.role('textbox', { name: REASON, exact: true }))
      .of(dialog)
      .describedAs('reason field'),

  /** the dialog's «ثبت». */
  submitButtonOf: (dialog: Answerable<PageElement>) => buttonIn(dialog, SUBMIT),

  /** field errors are `mat-error`s. Structural, ungated. */
  fieldErrorsOf: (dialog: Answerable<PageElement>) =>
    PageElements.located(By.css('mat-error'))
      .of(dialog)
      .describedAs('dialog field errors'),

  /** a refusal shows in the dialog's `role="alert"` banner. */
  alertOf: (dialog: Answerable<PageElement>) =>
    PageElement.located(By.role('alert'))
      .of(dialog)
      .describedAs('dialog alert'),
};

// ---------------------------------------------------------------------------------------------
// Area 3 — invoices and their conversion (markup contract pinned in
// `docs/superpowers/plans/2026-12-21-finance-invoice-conversion.md`, "UI markup contract").
//
// ASSUMPTION — the frontend is built in parallel to this file, so every locator below is the pinned
// contract read the way area 2's markup turned out (sections are `app-data-sheet`s named by their
// `<h2>`, rows `<fieldset>`s named by their `<legend>`, dialogs named by their head's title), not
// yet confirmed against source or a suite run.

const INVOICES = 'فاکتورها';
const FIRM_ROW = 'تعهد قطعی';
const SHRINK_ROW = 'کاهش پیش‌بینی';

const conversionName = (invoiceNumber: string) =>
  `تبدیل فاکتور ${invoiceNumber} به تعهد قطعی`;
const undoName = (invoiceNumber: string) =>
  `برگشت تبدیل فاکتور ${invoiceNumber}`;

const conversionDialog = (invoiceNumber: string) =>
  PageElement.located(
    By.role('dialog', { name: conversionName(invoiceNumber), exact: true }),
  ).describedAs(`conversion dialog of invoice ${invoiceNumber}`);

const undoDialog = (invoiceNumber: string) =>
  PageElement.located(
    By.role('dialog', { name: undoName(invoiceNumber), exact: true }),
  ).describedAs(`undo dialog of invoice ${invoiceNumber}`);

/** Area 3's parts of the pro-forma page and its two dialogs. */
export const ProformaInvoices = {
  /**
   * The «فاکتورها» section and its table «فاکتورها» are read through `ProformaSettlement.section`
   * / `.table` / `.headers` / `.rows` / `.cells` with that name, like area 2's tables.
   */
  sectionName: INVOICES,

  /** «تبدیل فاکتور <number> به تعهد قطعی», in the invoice's row, only when it can be converted. */
  convertButton: (invoiceNumber: string) =>
    buttonIn(sectionNamed(INVOICES), conversionName(invoiceNumber)),

  /** «برگشت تبدیل فاکتور <number>», in the invoice's row, only when it can be undone. */
  undoButton: (invoiceNumber: string) =>
    buttonIn(sectionNamed(INVOICES), undoName(invoiceNumber)),

  conversionDialog,
  undoDialog,

  /** the conversion dialog's `<dl>` («سهم پیش‌پرداخت (ریال)», …), read pairwise. Structural, ungated. */
  conversionFactTerms: (invoiceNumber: string) =>
    PageElements.located(By.css('dl dt'))
      .of(conversionDialog(invoiceNumber))
      .describedAs('conversion fact terms'),

  conversionFactValues: (invoiceNumber: string) =>
    PageElements.located(By.css('dl dd'))
      .of(conversionDialog(invoiceNumber))
      .describedAs('conversion fact values'),

  /** one `role="group"` per firm row, named «تعهد قطعی <termTitle>». */
  firmRow: (invoiceNumber: string, termTitle: string) =>
    groupNamed(conversionDialog(invoiceNumber), `${FIRM_ROW} ${termTitle}`),

  firmRows: (invoiceNumber: string) =>
    PageElements.located(
      By.role('group', { name: new RegExp(`^${FIRM_ROW} `) }),
    )
      .of(conversionDialog(invoiceNumber))
      .describedAs('firm rows'),

  /** one `role="group"` per active forecast, named «کاهش پیش‌بینی <termTitle>». */
  shrinkRow: (invoiceNumber: string, termTitle: string) =>
    groupNamed(conversionDialog(invoiceNumber), `${SHRINK_ROW} ${termTitle}`),

  shrinkRows: (invoiceNumber: string) =>
    PageElements.located(
      By.role('group', { name: new RegExp(`^${SHRINK_ROW} `) }),
    )
      .of(conversionDialog(invoiceNumber))
      .describedAs('forecast shrink rows'),

  /** a row's `<legend>` — its name. Structural, ungated; scope with `.of(row)`. */
  rowLegend: () => PageElement.located(By.css('legend')).describedAs('legend'),

  /** a firm row's input «مبلغ (ریال)» and its Jalali date field «سررسید». */
  firmAmountField: (row: Answerable<PageElement>) =>
    inputIn(row, 'مبلغ (ریال)'),
  firmDueDateField: (row: Answerable<PageElement>) =>
    jalaliDateIn(row, 'سررسید'),

  /** a forecast row's input «کاهش (ریال)» and its Jalali date field «تاریخ مانده». */
  shrinkField: (row: Answerable<PageElement>) => inputIn(row, 'کاهش (ریال)'),
  remainderDateField: (row: Answerable<PageElement>) =>
    jalaliDateIn(row, 'تاریخ مانده'),

  /** «تبدیل» in the conversion dialog, «ثبت» in the undo dialog. */
  convertSubmitButton: (invoiceNumber: string) =>
    buttonIn(conversionDialog(invoiceNumber), 'تبدیل'),
  undoSubmitButton: (invoiceNumber: string) =>
    buttonIn(undoDialog(invoiceNumber), SUBMIT),
};

// ---------------------------------------------------------------------------------------------
// Area 4 — what settles each firm obligation (markup contract pinned in
// `docs/superpowers/plans/2026-12-21-finance-receipts-credit.md`, "UI markup contract"). The
// «تعهدات» table's new «تسویه‌شده» / «باقی‌مانده» columns are read through `ProformaSettlement`
// by header, like its other columns.
//
// ASSUMPTION — the frontend is built in parallel to this file: the pinned contract, not yet confirmed
// against source or a suite run.

const settlementsTableName = (obligationTitle: string) =>
  `تسویه‌های ${obligationTitle}`;

const settlementsTable = (obligationTitle: string) =>
  PageElement.located(
    By.role('table', {
      name: settlementsTableName(obligationTitle),
      exact: true,
    }),
  ).describedAs(`«${settlementsTableName(obligationTitle)}» table`);

/** Area 4's parts of the pro-forma page. */
export const ProformaSettlements = {
  /**
   * ASSUMPTION: after the «تعهدات» table, one native table per firm obligation with an active
   * settlement, named «تسویه‌های <title>» (`aria-label`), columns «از» and «مبلغ»; located anywhere
   * on the page, since the contract places it after the table rather than in a section of its own.
   */
  table: settlementsTable,

  /** its header cells. Structural, ungated. */
  headers: (obligationTitle: string) =>
    PageElements.located(By.css('thead th'))
      .of(settlementsTable(obligationTitle))
      .describedAs(`«${settlementsTableName(obligationTitle)}» headers`),

  /** its body rows, oldest settlement first. Structural, ungated. */
  rows: (obligationTitle: string) =>
    PageElements.located(By.css('tbody tr'))
      .of(settlementsTable(obligationTitle))
      .describedAs(`«${settlementsTableName(obligationTitle)}» rows`),

  /** a row's cells — scope with `.of(row)`. Structural, ungated. */
  cells: () => PageElements.located(By.css('td')).describedAs('table cells'),
};

// ---------------------------------------------------------------------------------------------
// Area 7b — links between pro-formas and what ending one does to its prepayment (markup contract
// pinned in `docs/superpowers/plans/2026-12-22-finance-agreement-changes.md`, "UI names").
//
// ASSUMPTION — the frontend is built in parallel to this file: the pinned contract, not yet confirmed
// against source or a suite run.

const LINKS = 'پیوندها';
const ENDING_EFFECT = 'اثر بر پیش‌پرداخت';

export type LinkDialog = 'ثبت جایگزینی' | 'ثبت الحاقیه';

const linkDialog = (name: LinkDialog) =>
  PageElement.located(By.role('dialog', { name, exact: true })).describedAs(
    `«${name}» dialog`,
  );

const endingTable = () =>
  PageElement.located(By.role('table', { name: ENDING_EFFECT, exact: true }))
    .of(openDialog())
    .describedAs(`«${ENDING_EFFECT}» table`);

/** Area 7b's parts of the pro-forma page and its dialogs. */
export const ProformaLinks = {
  /** «ثبت جایگزینی» / «ثبت الحاقیه», while the pro-forma can be linked. */
  recordButton: (name: LinkDialog) => buttonIn(sectionNamed(LINKS), name),

  /**
   * ASSUMPTION: one `listitem` per link inside the region «پیوندها» — what it is, the other
   * pro-forma's status, the reason if any, and its removal button.
   */
  items: () =>
    PageElements.located(By.role('listitem'))
      .of(sectionNamed(LINKS))
      .describedAs('links'),

  /**
   * «حذف پیوند <number>». Matched by its start: a pro-forma Nosa no longer holds is named by its
   * reference. The scenarios that remove a link have one on the page.
   */
  removeButton: () =>
    PageElement.located(By.role('button', { name: /^\s*حذف پیوند/ }))
      .of(sectionNamed(LINKS))
      .describedAs('«حذف پیوند» button'),

  dialog: linkDialog,

  /** `mat-select` «پیش‌فاکتور قبلی» (replacement) / «پیش‌فاکتور اصلی» (add-on). */
  otherProformaSelect: (name: LinkDialog) =>
    selectIn(
      linkDialog(name),
      name === 'ثبت جایگزینی' ? 'پیش‌فاکتور قبلی' : 'پیش‌فاکتور اصلی',
    ),

  /** ASSUMPTION: an option starts with the pro-forma's number; its amount and status follow. */
  otherProformaOption: (number: string) =>
    PageElement.located(
      By.role('option', { name: new RegExp(`^\\s*${number}(\\D|$)`) }),
    ).describedAs(`option of pro-forma ${number}`),

  /** The table «اثر بر پیش‌پرداخت» of the open void, close or replacement dialog. */
  endingHeaders: () =>
    PageElements.located(By.css('thead th'))
      .of(endingTable())
      .describedAs('ending effect headers'),
  endingRows: () =>
    PageElements.located(By.css('tbody tr'))
      .of(endingTable())
      .describedAs('ending effect rows'),
  endingCells: () =>
    PageElements.located(By.css('td')).describedAs('ending effect cells'),

  /** Everything the page says — for its sentences, which have no name of their own. */
  content: () =>
    PageElement.located(By.role('main')).describedAs('page content'),
};

// ---------------------------------------------------------------------------------------------
// «اقلام» — the pro-forma's lines as Nosa holds them (`frontend/src/app/features/finance/
// proforma-items.ts`): an `app-data-sheet` that reads on its own request, after the page's facts.

const ITEMS = 'اقلام';

const itemsCells = (css: string, description: string) =>
  PageElements.located(By.css(css))
    .of(tableNamed(ITEMS))
    .describedAs(description);

export const ProformaItemsSection = {
  /** a native `<table mat-table>` named «اقلام»; absent without lines and after a failed read. */
  table: () => tableNamed(ITEMS),

  /** Structural, ungated, as are the rows and the footer. */
  headers: () => itemsCells('thead th', '«اقلام» headers'),
  rows: () => itemsCells('tbody tr', '«اقلام» rows'),
  /** the one footer row: «جمع اقلام» first, the total last. */
  footerCells: () => itemsCells('tfoot td', '«اقلام» footer cells'),
  /** a row's cells — scope with `.of(row)`. */
  cells: () => PageElements.located(By.css('td')).describedAs('table cells'),

  /** a failed read: the section's `role="alert"`, its message and «تلاش دوباره». */
  alert: () =>
    PageElement.located(By.role('alert'))
      .of(sectionNamed(ITEMS))
      .describedAs('«اقلام» alert'),
};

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
   * ASSUMPTION: the facts are a `<dl>` — «تاریخ», «اعتبار تا», «مشتری», «کد تفصیلی», «مبلغ نهایی
   * (ریال)», «وضعیت», «تاریخ تأیید» — each `<dt>` followed by its `<dd>`. Read pairwise, by
   * position, across the page: since area 2 the «شرایط تسویه» section has a `<dl>` of its own, whose
   * terms differ from these, and every `<dt>` still has exactly one `<dd>` (frontend's report), so
   * the pairs stay aligned. Structural, ungated.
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
