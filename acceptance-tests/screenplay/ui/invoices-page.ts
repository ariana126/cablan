import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import {
  buttonIn,
  groupNamed,
  inputIn,
  jalaliDateIn,
  selectIn,
} from './proforma-page';

const INVOICES = 'فاکتورهای بدون پیش‌فاکتور';
const INVOICES_PATH = '/finance/invoices';

/**
 * Lean Page Objects for finance area 3b: the list `/finance/invoices`, an invoice's page
 * `/finance/invoices/:reference` and its two dialogs. They locate elements and report what they say;
 * the behaviour lives in `screenplay/finance/invoices-without-proforma.ts`.
 *
 * ASSUMPTION: the pages are built in parallel to this file, so every locator is the contract pinned
 * in `docs/superpowers/plans/2026-12-22-finance-invoices-without-proforma.md` ("UI"), read the way
 * the existing finance pages' markup turned out, and not yet confirmed by a suite run.
 */
const tableNamed = (name: string) =>
  PageElement.located(By.role('table', { name, exact: true })).describedAs(
    `«${name}» table`,
  );

const loadingIndicator = () =>
  PageElement.located(By.css('[role="progressbar"]')).describedAs(
    'loading indicator',
  );

/** Every header and every cell of a table, to be read at once. Structural, ungated. */
const everyHeaderOf = (name: string) =>
  PageElement.located(By.css('thead th'))
    .of(tableNamed(name))
    .describedAs(`all «${name}» column headers`);

const everyCellOf = (name: string) =>
  PageElement.located(By.css('tbody td, tbody th'))
    .of(tableNamed(name))
    .describedAs(`all «${name}» cells`);

const linkSelector = (reference: string) =>
  `a[href$="${INVOICES_PATH}/${encodeURIComponent(reference)}"]`;

export const InvoicesPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: INVOICES, level: 1, exact: true }),
    ).describedAs('invoices without a pro-forma heading'),

  loadingIndicator,

  rows: () =>
    PageElements.located(By.css('tbody tr'))
      .of(tableNamed(INVOICES))
      .describedAs('invoice rows'),

  everyColumnHeader: () => everyHeaderOf(INVOICES),
  everyCell: () => everyCellOf(INVOICES),

  /** ASSUMPTION: an empty list says «فاکتوری یافت نشد.» in a paragraph. */
  noInvoicesMessage: () =>
    PageElement.located(
      By.cssContainingText('p', 'فاکتوری یافت نشد'),
    ).describedAs('no invoices message'),

  alert: () =>
    PageElement.located(By.role('alert')).describedAs('invoices alert'),

  /** `mat-select` «وضعیت»: «بدون شرایط تسویه» (default), «دارای شرایط تسویه», «همه». */
  statusFilter: () =>
    selectIn(
      PageElement.located(By.role('main')).describedAs('page content'),
      'وضعیت',
    ),

  /**
   * ASSUMPTION: a row links to its invoice with a real `<a href>`. It is found by address, not by
   * name: an invoice Nosa no longer holds shows «-» for its number. Structural, ungated.
   */
  invoiceLink: (reference: string) =>
    PageElement.located(By.css(linkSelector(reference)))
      .of(tableNamed(INVOICES))
      .describedAs(`link to invoice ${reference}`),

  invoiceLinks: (reference: string) =>
    PageElements.located(By.css(linkSelector(reference)))
      .of(tableNamed(INVOICES))
      .describedAs(`links to invoice ${reference}`),

  /** Every cell of that invoice's row. */
  everyCellOfTheRow: (reference: string) =>
    PageElement.located(
      By.css(`tbody tr:has(${linkSelector(reference)}) :is(td, th)`),
    )
      .of(tableNamed(INVOICES))
      .describedAs(`all cells of invoice ${reference}`),

  /** Everything the page says, for its summary sentence, which has no name. */
  content: () =>
    PageElement.located(By.role('main')).describedAs('page content'),
};

export const InvoicePage = {
  /** ASSUMPTION: «فاکتور <number>», or «فاکتور <reference>» once Nosa no longer holds it. */
  heading: (numberOrReference: string) =>
    PageElement.located(
      By.role('heading', {
        name: `فاکتور ${numberOrReference}`,
        level: 1,
        exact: true,
      }),
    ).describedAs(`heading of invoice ${numberOrReference}`),

  loadingIndicator,

  /** ASSUMPTION: the facts are a `<dl>`, there once the invoice is read. Structural, ungated. */
  factTerms: () =>
    PageElement.located(By.css('dl dt')).describedAs('invoice fact terms'),

  button: (name: string) =>
    PageElement.located(By.role('button', { name, exact: true })).describedAs(
      `«${name}» button`,
    ),

  /** ASSUMPTION: a `region` named «هشدارها», present only when the invoice has a warning. */
  warningsRegions: () =>
    PageElements.located(
      By.role('region', { name: 'هشدارها', exact: true }),
    ).describedAs('invoice warnings'),

  /** «شرایط تسویه», «تعهدات», «سابقه»; a table with nothing in it may be absent. */
  everyHeader: everyHeaderOf,
  everyCell: everyCellOf,
};

const termRow = (dialog: Answerable<PageElement>, position: number) =>
  groupNamed(dialog, `ردیف ${position}`);

/** The two dialogs of an invoice's page, each titled as the button that opens it. */
export const InvoiceDialog = {
  named: (name: string) =>
    PageElement.located(By.role('dialog', { name, exact: true })).describedAs(
      `«${name}» dialog`,
    ),

  termRow,
  termRows: (dialog: Answerable<PageElement>) =>
    PageElements.located(By.role('group', { name: /^ردیف \d+$/ }))
      .of(dialog)
      .describedAs('term rows'),

  /** «مبلغ ثابت» / «درصد» / «الباقی». */
  amountKindSelect: (dialog: Answerable<PageElement>, position: number) =>
    selectIn(termRow(dialog, position), 'نوع مبلغ'),

  /** None for «الباقی». */
  amountField: (
    dialog: Answerable<PageElement>,
    position: number,
    label: 'مبلغ (ریال)' | 'درصد',
  ) => inputIn(termRow(dialog, position), label),

  /** A multiple `mat-select`. */
  methodsSelect: (dialog: Answerable<PageElement>, position: number) =>
    selectIn(termRow(dialog, position), 'روش پرداخت'),

  /** «تاریخ مشخص» / «پس از فاکتور». */
  dueBasisSelect: (dialog: Answerable<PageElement>, position: number) =>
    selectIn(termRow(dialog, position), 'مبنای سررسید'),

  dueDateField: (dialog: Answerable<PageElement>, position: number) =>
    jalaliDateIn(termRow(dialog, position), 'تاریخ سررسید'),

  dueDaysField: (dialog: Answerable<PageElement>, position: number) =>
    inputIn(termRow(dialog, position), 'تعداد روز'),

  addRowButton: (dialog: Answerable<PageElement>) =>
    buttonIn(dialog, 'افزودن ردیف'),
  removeRowButton: (dialog: Answerable<PageElement>, position: number) =>
    buttonIn(termRow(dialog, position), `حذف ردیف ${position}`),

  wholeAmountButton: (dialog: Answerable<PageElement>) =>
    buttonIn(dialog, 'کل مبلغ در تاریخ فاکتور'),
};
