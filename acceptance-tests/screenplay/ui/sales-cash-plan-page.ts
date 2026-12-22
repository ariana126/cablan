import { Answerable } from '@serenity-js/core';
import { By, PageElement } from '@serenity-js/web';
import {
  JalaliDateTimeField,
  JalaliDateTimeFieldElements,
} from './jalali-datetime-field';
import { escapedForARegExp } from '../common/text-patterns';

const SALES_CASH_PLAN = 'تراز فروش';
const DECISIONS = 'نیازمند تعیین تکلیف';
const DETAILS = 'جزئیات';

const PERSIAN_DIGITS = '۰۱۲۳۴۵۶۷۸۹';

/** `text` as a pattern, each digit matching its Latin and its Persian form. */
const inEitherDigits = (text: string): string =>
  escapedForARegExp(text).replace(/[0-9۰-۹]/g, (digit) => {
    const value = PERSIAN_DIGITS.includes(digit)
      ? PERSIAN_DIGITS.indexOf(digit)
      : Number(digit);
    return `[${value}${PERSIAN_DIGITS[value]}]`;
  });

/**
 * The texts of a table, to be read all at once (`common/texts-at-once.ts`): each locator matches
 * every cell of its part, row after row. Structural, ungated.
 */
const partsOf = (table: () => Answerable<PageElement>, name: string) => ({
  headers: () =>
    PageElement.located(By.css('thead th'))
      .of(table())
      .describedAs(`all «${name}» column headers`),
  cells: () =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(table())
      .describedAs(`all «${name}» cells`),
  footerCells: () =>
    PageElement.located(By.css('tfoot td, tfoot th'))
      .of(table())
      .describedAs(`all «${name}» footer cells`),
});

const tableNamed = (name: string) => () =>
  PageElement.located(By.role('table', { name, exact: true })).describedAs(
    `«${name}» table`,
  );

const dateField = (label: string): JalaliDateTimeFieldElements =>
  JalaliDateTimeField.labelled({
    dateLabel: label,
    timeLabel: `ساعت ${label}`,
    boundName: label,
  });

/**
 * Lean Page Object for `/finance/sales-plan`, «تراز فروش» under «مالی» (finance area 6), and the
 * dialog a figure opens. Locates elements and reports what they say — nothing else; the behaviour
 * lives in `screenplay/finance/sales-cash-plan.ts`.
 *
 * ASSUMPTION — the page is built in parallel to this file: every locator is the contract pinned in
 * `docs/superpowers/plans/2026-12-22-finance-sales-cash-plan.md` ("Pinned contract", UI), read the
 * way the existing pages' markup turned out, not yet confirmed by a suite run.
 */
export const SalesCashPlanPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: SALES_CASH_PLAN, level: 1, exact: true }),
    ).describedAs('sales cash plan heading'),

  /** ASSUMPTION: shown whenever an answer is awaited, the previous one still on screen under it. */
  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'sales cash plan loading indicator',
    ),

  alert: () =>
    PageElement.located(By.role('alert')).describedAs('sales cash plan alert'),

  /** «ماهانه» / «روزانه» — `radio`s of the `mat-button-toggle-group` «دوره گزارش». */
  periodUnitToggle: (name: string) =>
    PageElement.located(By.role('radio', { name, exact: true }))
      .of(
        PageElement.located(
          By.role('radiogroup', { name: 'دوره گزارش', exact: true }),
        ).describedAs('«دوره گزارش» toggle group'),
      )
      .describedAs(`«${name}» toggle`),

  /** ASSUMPTION: an `app-searchable-select`, so a typed-into `combobox` named by its label. */
  customerField: () =>
    PageElement.located(
      By.role('combobox', { name: 'مشتری', exact: true }),
    ).describedAs('«مشتری» field'),

  /** ASSUMPTION: an option starts with the customer's name; the detail code may follow it. */
  customerOption: (name: string) =>
    PageElement.located(
      By.role('option', {
        name: new RegExp(`^\\s*${escapedForARegExp(name)}(\\s|$)`),
      }),
    ).describedAs(`customer option «${name}»`),

  /** ASSUMPTION: `app-jalali-datetime-field`s without a time, bound name = label. */
  fromField: () => dateField('از تاریخ'),
  toField: () => dateField('تا تاریخ'),

  /** The rows by period; «جمع» is the table's `<tfoot>`. */
  plan: partsOf(tableNamed(SALES_CASH_PLAN), SALES_CASH_PLAN),

  /** Absent while nothing needs a decision. */
  decisions: partsOf(tableNamed(DECISIONS), DECISIONS),

  /** A figure's button, «<column> <period>: <amount> ریال», in Latin or Persian digits. */
  figureButton: (column: string, period: string) =>
    PageElement.located(
      By.role('button', {
        name: new RegExp(
          `^\\s*${escapedForARegExp(column)} ${inEitherDigits(period)}: ?[0-9۰-۹,٬]+ ریال\\s*$`,
        ),
      }),
    ).describedAs(`«${column} ${period}» figure`),

  /** The dialog that figure opens, titled «<column> · <period>». */
  figureDialog: (column: string, period: string) =>
    PageElement.located(
      By.role('dialog', {
        name: new RegExp(
          `^\\s*${escapedForARegExp(column)} · ${inEitherDigits(period)}\\s*$`,
        ),
      }),
    ).describedAs(`«${column} · ${period}» dialog`),

  details: (dialog: Answerable<PageElement>) =>
    partsOf(
      () =>
        PageElement.located(By.role('table', { name: DETAILS, exact: true }))
          .of(dialog)
          .describedAs(`«${DETAILS}» table`),
      DETAILS,
    ),

  /**
   * ASSUMPTION: the notice of invoices without terms holds a real link to their list, the only one
   * on the page to that address. Structural, ungated.
   */
  invoicesNoticeLink: () =>
    PageElement.located(By.css('a[href="/finance/invoices"]'))
      .of(
        PageElement.located(By.role('main')).describedAs(
          'sales cash plan page',
        ),
      )
      .describedAs('link to the invoices without terms'),

  /** Everything the page says — for its sentences and the decisions' counts, which have no name. */
  content: () =>
    PageElement.located(By.role('main')).describedAs('page content'),
};
