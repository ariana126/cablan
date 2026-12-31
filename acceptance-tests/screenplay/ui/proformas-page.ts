import { By, PageElement, PageElements } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';

const PROFORMAS = 'پیش‌فاکتورها';

/**
 * Lean Page Object for `/finance/proformas` — «پیش‌فاکتورها» under «فروش» (finance area 0, ADR 0012,
 * `docs/superpowers/plans/2026-12-08-finance-shell.md`): the series-20 pro-formas read from Nosa,
 * newest first. Locates elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/finance/proforma-list.ts`.
 *
 * ASSUMPTION — the page is written after this file, so every locator below is a contract the
 * frontend is asked to meet, not something seen in a rendered page. A timeout here is the first
 * thing to check against the screenshot in the living documentation.
 *
 * The table is read **by column header** — «شماره», «تاریخ», «اعتبار تا», «مشتری», «کد تفصیلی»,
 * «مبلغ نهایی (ریال)», «فاکتورها» and, since area 1 (pro-forma status), «وضعیت» and «هشدار» — so
 * column order and any further column do not matter; header text is **not gated** by the
 * accessibility check.
 */
const table = () =>
  PageElement.located(
    By.role('table', { name: PROFORMAS, exact: true }),
  ).describedAs('pro-forma table');

export const ProformasPage = {
  /** ASSUMPTION: the page's `<h1>` is the menu label, «پیش‌فاکتورها». */
  heading: () =>
    PageElement.located(
      By.role('heading', { name: PROFORMAS, level: 1, exact: true }),
    ).describedAs('pro-formas heading'),

  /**
   * ASSUMPTION: a native `<table mat-table>` whose accessible name is «پیش‌فاکتورها» (an
   * `aria-label`, or a `<caption>`), as the plan pins it.
   */
  table,

  /** ASSUMPTION: the table's header cells (`<th>`). Structural, ungated. */
  columnHeaders: () =>
    PageElements.located(By.css('thead th'))
      .of(table())
      .describedAs('pro-forma column headers'),

  /** ASSUMPTION: one body row per pro-forma, in the order shown. Structural, ungated. */
  rows: () =>
    PageElements.located(By.css('tbody tr'))
      .of(table())
      .describedAs('pro-forma rows'),

  /** ASSUMPTION: a row's cells (`<td>`) — scope with `.of(row)`. Structural, ungated. */
  rowCells: () =>
    PageElements.located(By.css('td')).describedAs('pro-forma row cells'),

  /**
   * ASSUMPTION: while the list loads the page shows a `role="progressbar"` (`mat-progress-bar` or
   * `mat-spinner`) and removes it once the answer — rows, none, or a refusal — is in.
   */
  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'pro-forma loading indicator',
    ),

  /** ASSUMPTION: an empty list reads «پیش‌فاکتوری یافت نشد», a paragraph rather than a row. */
  noProformasMessage: () =>
    PageElement.located(
      By.cssContainingText('p', 'پیش‌فاکتوری یافت نشد'),
    ).describedAs('no pro-formas message'),

  /**
   * ASSUMPTION (area 1): a `mat-select` labelled «وضعیت» above the table — «باز» (default), «همه»,
   * «در انتظار تأیید», «تأییدشده», «باطل», «مختومه». A `combobox` named by its label, followed by its
   * value once it holds one, so the name is matched by its start.
   */
  statusFilter: () =>
    PageElement.located(
      By.role('combobox', {
        name: new RegExp(`^${escapedForARegExp('وضعیت')}( .*)?$`),
      }),
    ).describedAs('pro-forma status filter'),

  /** ASSUMPTION (area 1): the number cell is a link named by the number, to the pro-forma's page. */
  proformaLink: (number: string) =>
    PageElement.located(By.role('link', { name: number, exact: true }))
      .of(table())
      .describedAs(`link to pro-forma ${number}`),

  /**
   * ASSUMPTION: when Nosa cannot be read (503 `sales-data-unavailable`) the page says so in a
   * `role="alert"` — «اطلاعات نوسا در دسترس نیست» — instead of a table.
   */
  alert: () =>
    PageElement.located(By.role('alert')).describedAs('pro-formas alert'),
};
