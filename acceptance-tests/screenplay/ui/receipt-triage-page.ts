import { Answerable } from '@serenity-js/core';
import { By, PageElement } from '@serenity-js/web';
import { JalaliDateTimeField } from './jalali-datetime-field';
import { selectIn } from './proforma-page';

const TITLE = 'دریافت پرداخت';
const HISTORY = 'سابقه دریافت';

const content = () =>
  PageElement.located(By.role('main')).describedAs('receipt triage page');

const table = () =>
  PageElement.located(
    By.role('table', { name: 'دریافت‌ها', exact: true }),
  ).describedAs('receipt triage table');

const historyTable = () =>
  PageElement.located(
    By.role('table', { name: HISTORY, exact: true }),
  ).describedAs('receipt history table');

/**
 * Lean Page Object for `/finance/receipt-triage`, «دریافت پرداخت» under «خزانه», and its dialogs.
 * Locates elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/finance/receipt-triage.ts`.
 */
export const ReceiptTriagePage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: TITLE, level: 1, exact: true }),
    ).describedAs('receipt triage heading'),

  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'receipt triage loading indicator',
    ),

  alert: () =>
    PageElement.located(By.role('alert')).describedAs('receipt triage alert'),

  /** Shown when no receipt answers the filters. */
  noReceiptsMessage: () =>
    PageElement.located(By.cssContainingText('p', 'دریافتی')).describedAs(
      'no receipts message',
    ),

  /** A `mat-select`, on «منتظر تصمیم» as the page opens. */
  stateSelect: () => selectIn(content(), 'وضعیت'),

  /** One day; it has no time, so its `timeLabel` is never looked for. */
  dayField: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'تاریخ دریافت',
      timeLabel: 'ساعت دریافت',
      boundName: 'روز دریافت',
    }),

  /** The pending rows' count and sum: the page's only `<dl>`. Structural, ungated. */
  pendingTotal: () =>
    PageElement.located(By.css('dl dd'))
      .of(content())
      .describedAs('pending receipts total'),

  /** Every header and cell of the list, to be read at once. Structural, ungated. */
  everyHeader: () =>
    PageElement.located(By.css('thead th'))
      .of(table())
      .describedAs('all receipt triage column headers'),

  everyCell: () =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(table())
      .describedAs('all receipt triage cells'),

  /** A row's button, named by its word and its receipt: «سابقه: دریافت سند 520». */
  rowButton: (word: string, receipt: string) =>
    PageElement.located(
      By.role('button', { name: `${word}: ${receipt}`, exact: true }),
    ).describedAs(`«${word}: ${receipt}» button`),

  dialog: (title: string) =>
    PageElement.located(
      By.role('dialog', { name: title, exact: true }),
    ).describedAs(`«${title}» dialog`),

  /** The textarea «دلیل» of the two dialogs that ask for one. */
  reasonField: (dialog: Answerable<PageElement>) =>
    PageElement.located(By.role('textbox', { name: 'دلیل', exact: true }))
      .of(dialog)
      .describedAs('reason field'),

  historyDialog: () => ReceiptTriagePage.dialog(HISTORY),

  everyHistoryHeader: () =>
    PageElement.located(By.css('thead th'))
      .of(historyTable())
      .describedAs('all receipt history column headers'),

  everyHistoryCell: () =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(historyTable())
      .describedAs('all receipt history cells'),
};
