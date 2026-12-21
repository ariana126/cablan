import { By, PageElement, PageElements } from '@serenity-js/web';

const CUSTOMER_ACCOUNTS = 'حساب‌های مشتریان';

/**
 * Lean Page Object for `/finance/customer-accounts` — «حساب‌های مشتریان» under «مالی» (finance area
 * 4; markup contract pinned in `docs/superpowers/plans/2026-12-21-finance-receipts-credit.md`, "UI
 * markup contract"). Locates elements and reports what they say — nothing else; the behaviour lives
 * in `screenplay/finance/receipts-and-credit.ts`.
 *
 * ASSUMPTION — the frontend is built in parallel to this file, so every locator below is the pinned
 * contract read the way areas 0–3's markup turned out, not yet confirmed against source or a suite
 * run. A timeout here is the first thing to check against the screenshot in the living
 * documentation.
 *
 * The table is read **by column header** — «کد تفصیلی», «مشتری», «دریافت تخصیص‌نیافته», «اعتبار
 * حساب», «تعهد قطعی باقی‌مانده», «هشدار» — so column order does not matter; header text is not gated.
 */
const table = () =>
  PageElement.located(
    By.role('table', { name: CUSTOMER_ACCOUNTS, exact: true }),
  ).describedAs('customer accounts table');

export const CustomerAccountsPage = {
  /** ASSUMPTION: the `<h1>` is the menu label, «حساب‌های مشتریان». */
  heading: () =>
    PageElement.located(
      By.role('heading', { name: CUSTOMER_ACCOUNTS, level: 1, exact: true }),
    ).describedAs('customer accounts heading'),

  /** ASSUMPTION: a native `<table mat-table>` named «حساب‌های مشتریان» (`aria-label`). */
  table,

  /** ASSUMPTION: the table's header cells (`<th>`). Structural, ungated. */
  columnHeaders: () =>
    PageElements.located(By.css('thead th'))
      .of(table())
      .describedAs('customer accounts column headers'),

  /** ASSUMPTION: one body row per account, by detail code. Structural, ungated. */
  rows: () =>
    PageElements.located(By.css('tbody tr'))
      .of(table())
      .describedAs('customer account rows'),

  /** ASSUMPTION: a row's cells (`<td>`) — scope with `.of(row)`. Structural, ungated. */
  rowCells: () =>
    PageElements.located(By.css('td')).describedAs('customer account cells'),

  /**
   * ASSUMPTION: the «مشتری» cell is a link to the account's page, its text the customer's name (the
   * detail code when Nosa has no name).
   */
  accountLink: (name: string) =>
    PageElement.located(By.role('link', { name, exact: true }))
      .of(table())
      .describedAs(`link to the account of ${name}`),

  /** ASSUMPTION: while the list loads the page shows a `role="progressbar"`. */
  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'customer accounts loading indicator',
    ),

  /** ASSUMPTION: an empty list reads «حسابی یافت نشد.», a paragraph rather than a row. */
  noAccountsMessage: () =>
    PageElement.located(
      By.cssContainingText('p', 'حسابی یافت نشد'),
    ).describedAs('no customer accounts message'),

  /** ASSUMPTION: a refusal or Nosa out of reach shows in a `role="alert"` instead of the table. */
  alert: () =>
    PageElement.located(By.role('alert')).describedAs(
      'customer accounts alert',
    ),
};
