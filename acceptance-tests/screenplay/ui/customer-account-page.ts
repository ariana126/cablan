import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { xpathLiteral } from './form-field';
import { buttonIn, groupNamed, jalaliDateIn } from './proforma-page';

const REASON = 'دلیل';
const SUBMIT = 'ثبت';
const WARNINGS = 'هشدارها';

/**
 * Lean Page Object for one customer's account page, `/finance/customer-accounts/:detailCode`
 * (finance area 4; markup contract pinned in
 * `docs/superpowers/plans/2026-12-21-finance-receipts-credit.md`, "UI markup contract"), and its
 * dialogs: allocate, move to credit, spend credit, the undos, opening credit.
 * Locates elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/finance/receipts-and-credit.ts`.
 *
 * ASSUMPTION — the frontend is built in parallel to this file, so every locator below is the pinned
 * contract read the way areas 2–3's markup turned out (sections are `app-data-sheet`s, a `<section>`
 * region named by its `<h2>`; tables native `<table mat-table>` named by `aria-label`; dialogs named
 * by their head's title; a refusal in the dialog's `role="alert"`), not yet confirmed against source
 * or a suite run.
 */
const sectionNamed = (name: string) =>
  PageElement.located(By.role('region', { name, exact: true })).describedAs(
    `«${name}» section`,
  );

const tableNamed = (name: string) =>
  PageElement.located(By.role('table', { name, exact: true }))
    .of(sectionNamed(name))
    .describedAs(`«${name}» table`);

const totalsTable = () =>
  PageElement.located(
    By.role('table', { name: 'جمع تعهدات', exact: true }),
  ).describedAs('«جمع تعهدات» table');

const dialogNamed = (name: string) =>
  PageElement.located(By.role('dialog', { name, exact: true })).describedAs(
    `«${name}» dialog`,
  );

const ALLOCATABLE = 'تعهدات قابل تخصیص';

const openingRow = (dialog: Answerable<PageElement>, position: number) =>
  groupNamed(dialog, `ردیف ${position}`);

const allocatableTable = (dialog: Answerable<PageElement>) =>
  PageElement.located(By.role('table', { name: ALLOCATABLE, exact: true }))
    .of(dialog)
    .describedAs(`«${ALLOCATABLE}» table`);

export const CustomerAccountPage = {
  /** ASSUMPTION: the `<h1>` reads «حساب مشتری <name> (<detailCode>)». */
  heading: (name: string, detailCode: string) =>
    PageElement.located(
      By.role('heading', {
        name: `حساب مشتری ${name} (${detailCode})`,
        level: 1,
        exact: true,
      }),
    ).describedAs(`heading of the account of ${name}`),

  /**
   * ASSUMPTION: the facts are a `<dl>` — «اعتبار حساب (ریال)», «اعتبار اولیه (ریال)», «دریافت
   * تخصیص‌نیافته (ریال)», «تعهد قطعی باقی‌مانده (ریال)» — each `<dt>` followed by its `<dd>`, read
   * pairwise across the page (read only while no dialog with a `<dl>` of its own is open).
   * Structural, ungated.
   */
  factTerms: () =>
    PageElements.located(By.css('dl dt')).describedAs('account fact terms'),

  factValues: () =>
    PageElements.located(By.css('dl dd')).describedAs('account fact values'),

  /** ASSUMPTION: while the page loads it shows a `role="progressbar"`. */
  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'account loading indicator',
    ),

  /** ASSUMPTION: a `region` named «هشدارها», present only when the account is flagged. */
  warningsRegion: () =>
    PageElement.located(
      By.role('region', { name: WARNINGS, exact: true }),
    ).describedAs('account warnings'),

  /**
   * ASSUMPTION: the `<section>`s «دریافت‌ها», «صورت‌حساب تعهدات» (area 8; it took the place of
   * «تعهدات قطعی»), «تسویه‌های فعال», «سابقه», each holding the table of the same name — absent while there is nothing in it (an empty message instead).
   */
  section: sectionNamed,
  table: tableNamed,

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

  /** Every header and cell of a section's table, to be read at once. Structural, ungated. */
  everyHeader: (name: string) =>
    PageElement.located(By.css('thead th'))
      .of(tableNamed(name))
      .describedAs(`all «${name}» column headers`),

  everyCell: (name: string) =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(tableNamed(name))
      .describedAs(`all «${name}» cells`),

  /**
   * ASSUMPTION (area 8, `docs/superpowers/plans/2026-12-22-finance-follow-up.md`): the table «جمع
   * تعهدات», wherever it stands on the page, its rows «قطعی» and «پیش‌بینی» under a column «نوع».
   */
  everyTotalsHeader: () =>
    PageElement.located(By.css('thead th'))
      .of(totalsTable())
      .describedAs('all «جمع تعهدات» column headers'),

  everyTotalsCell: () =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(totalsTable())
      .describedAs('all «جمع تعهدات» cells'),

  /** Everything the page says — for its sentences, which have no name. */
  content: () =>
    PageElement.located(By.role('main')).describedAs('account page content'),

  /** a row's cells — scope with `.of(row)`. Structural, ungated. */
  cells: () => PageElements.located(By.css('td')).describedAs('table cells'),

  /**
   * ASSUMPTION: every action is a button named exactly — a receipt row's «تخصیص <label>», «انتقال
   * <label> به اعتبار»; an active settlement's «برگشت <settlement>»; the page's «تسویه از اعتبار» and
   * (System Admin only) «ثبت اعتبار اولیه». An action not allowed has no button.
   *
   * ASSUMPTION (area 5, `docs/superpowers/plans/2026-12-22-finance-cheques.md`): a bounced cheque's
   * row adds «برگشت <label> به پرداخت‌نشده» and «در انتظار وصول <label>».
   */
  button: (name: string) =>
    PageElement.located(By.role('button', { name, exact: true })).describedAs(
      `«${name}» button`,
    ),

  buttons: (name: string) =>
    PageElements.located(By.role('button', { name, exact: true })).describedAs(
      `«${name}» buttons`,
    ),

  /** ASSUMPTION: each action's dialog is named as its button. */
  dialog: dialogNamed,

  /** Every open dialog. */
  dialogs: () =>
    PageElements.located(By.role('dialog')).describedAs('open dialogs'),

  /**
   * ASSUMPTION: an amount input of a dialog — «مبلغ (ریال)», «اعتبار اولیه (ریال)», or an allocatable
   * row's «مبلغ <title> پیش‌فاکتور <n>» — either labelled by its `mat-form-field`'s `mat-label` or,
   * inside a table row, by `aria-label`. The `mat-form-field` / `mat-label` anchors are structural
   * and ungated; the label text is gated.
   */
  amountField: (dialog: Answerable<PageElement>, label: string) =>
    PageElement.located(
      By.xpath(
        `.//input[@aria-label=${xpathLiteral(label)}] | ` +
          `.//mat-form-field[.//mat-label[${[label, `${label}*`, `${label} *`]
            .map((accepted) => `normalize-space(.)=${xpathLiteral(accepted)}`)
            .join(' or ')}]]//input`,
      ),
    )
      .of(dialog)
      .describedAs(`«${label}» field`),

  /** ASSUMPTION: the textarea «دلیل» of the undo and opening-credit dialogs. */
  reasonField: (dialog: Answerable<PageElement>) =>
    PageElement.located(By.role('textbox', { name: REASON, exact: true }))
      .of(dialog)
      .describedAs('reason field'),

  /** ASSUMPTION: the dialog's «ثبت». */
  submitButton: (dialog: Answerable<PageElement>) =>
    PageElement.located(By.role('button', { name: SUBMIT, exact: true }))
      .of(dialog)
      .describedAs('dialog submit button'),

  /**
   * ASSUMPTION: the allocate and spend-credit dialogs' table «تعهدات قابل تخصیص» — «پیش‌فاکتور»,
   * «تعهد», «سررسید», «باقی‌مانده», «روش پرداخت», «مبلغ» — read by column header. Structural, ungated.
   */
  allocatableTable,

  allocatableHeaders: (dialog: Answerable<PageElement>) =>
    PageElements.located(By.css('thead th'))
      .of(allocatableTable(dialog))
      .describedAs(`«${ALLOCATABLE}» headers`),

  allocatableRows: (dialog: Answerable<PageElement>) =>
    PageElements.located(By.css('tbody tr'))
      .of(allocatableTable(dialog))
      .describedAs(`«${ALLOCATABLE}» rows`),

  /**
   * The amount input of one allocatable row, found by the row: two opening obligations share their
   * pro-forma and title cells, so no label tells them apart. Structural, ungated.
   */
  amountFieldOfTheRow: (row: Answerable<PageElement>) =>
    PageElement.located(By.css('input'))
      .of(row)
      .describedAs('amount field of the row'),

  /**
   * ASSUMPTION (`docs/superpowers/plans/2026-12-28-finance-opening-obligations.md`): the dialog «ثبت
   * تعهد اولیه» opens with one row; each is a group «ردیف N» holding «مبلغ (ریال)» and the shared
   * Jalali date field «سررسید», and «افزودن ردیف» adds the next.
   */
  openingAmountField: (dialog: Answerable<PageElement>, position: number) =>
    CustomerAccountPage.amountField(
      openingRow(dialog, position),
      'مبلغ (ریال)',
    ),

  openingDueDateField: (dialog: Answerable<PageElement>, position: number) =>
    jalaliDateIn(openingRow(dialog, position), 'سررسید'),

  addRowButton: (dialog: Answerable<PageElement>) =>
    buttonIn(dialog, 'افزودن ردیف'),

  /**
   * ASSUMPTION: the button of that name inside one row of a table — the statement's «برگشت تعهد
   * اولیه», which every opening obligation's row carries under the same name.
   */
  buttonOfTheRow: (row: Answerable<PageElement>, name: string) =>
    buttonIn(row, name),
};
