import { equals } from '@serenity-js/assertions';
import { By, PageElement, PageElements, Text } from '@serenity-js/web';
import { JalaliDateTimeField } from './jalali-datetime-field';

/**
 * Lean Page Object for the daily-BOM list's *reporting* surface
 * (`frontend/src/app/features/boms/boms-page.ts`, route `/boms`) and its two dialogs
 * (`ui/checkbox-filter-dialog`, `bom-report-detail-dialog.ts`). Locates elements and reports what
 * they say — nothing else; the behaviour that uses them lives in
 * `screenplay/bom-reporting/bom-report-list.ts` and `bom-report-details.ts`.
 *
 * **`ui/boms-page.ts` describes the same page**, from the bom-registration feature's side. The two
 * are kept apart because each serves its own feature's domain layer, not because there are two
 * pages: `/boms` is one screen carrying both the report and the register/edit/delete actions. Only
 * the heading is shared between them, and it has to stay in step in both files.
 *
 * Reconciled against the real frontend markup — five things worth knowing that the ASSUMPTION-only
 * first pass got wrong or had to guess at:
 * - **The checkbox-filter buttons are located by name alone** (`فیلتر {field}`), not by container:
 *   the list's own columns (`columnHeaders` below) don't 1:1 match the filterable fields (`نام جز`
 *   filters but is never a column), and the buttons have lived in the data sheet's bar
 *   (`app-data-sheet`) rather than in column headers. Where they sit is a layout decision the
 *   frontend is free to revisit; the accessible name is the contract.
 * - **"تاریخ و زمان ثبت" carries NO checkbox filter panel** — `columnFilterButton('تاریخ و زمان
 *   ثبت')` matches nothing; only the persistent range control below exists for it. The domain layer
 *   (`bom-report-list.ts`) routes that field's "single value selected" step through the range
 *   control instead (from = to = the one value), never through `columnFilterButton`.
 * - **The checkbox filter panel is a real `MatDialog`** (the shared `CheckboxFilterDialog`, the
 *   same one `/standard-boms`, the dashboard and `/audit-log` open since issue #113) — applying it
 *   really does close it, so `applyFilterButton`/`WaitForTheFilterPanelToClose` needed no change.
 * - **The date-range "اعمال بازه" button is a plain in-page `<button type="submit">`, not a dialog
 *   trigger** — it never disappears, applied or not, so waiting for it to vanish (as the filter
 *   dialog's own button legitimately does) never resolves. See `bom-report-list.ts`'s own
 *   `WaitForTheDateRangeToApply` for how it actually waits for the answer.
 * - **The list carries a trailing "عملیات" column** (sticky to the inline end), holding the
 *   "جزئیات" detail button —
 *   `columnHeaders` below excludes it (`:not(.mat-column-actions)`, the class Angular Material's
 *   `matColumnDef="actions"` puts on that one `<th>`), since the feature's own "فقط شامل ستون های
 *   زیر باشد" rule enumerates only the seven *business* columns and knows nothing about a UI
 *   affordance column.
 *
 * The detail dialog's own composition table needed no reconciliation: `bom-report-detail-dialog.ts`
 * renders `<table mat-table aria-label="اجزا و مواد اولیه">` with real `<tbody>`/`<tr>`/`<td>`
 * markup underneath (Angular Material's native-table mode), so `detailComponentNameCells` and its
 * two siblings, unchanged, already locate the real thing.
 */
export const BomReportsPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', {
        name: 'آنالیز های روزانه',
        level: 1,
        exact: true,
      }),
    ).describedAs('page heading'),

  /** One button per checkbox-filterable field, wherever the page puts it (see this module's
   * class-level comment): شماره سفارش, شماره ردیابی, کنترلگر, کد MI, برند, نام محصول, نام جز (never a
   * list column), وضعیت تایید and تایید/رد کننده — the reporting-bom Scenario Outline's «فیلد» values,
   * verbatim. "تاریخ و زمان ثبت" and "وزن مواد اولیه" never get one — see the feature's own "قانون:
   * وزن مواد اولیه در بین فیلدهای قابل فیلتر نیست". */
  columnFilterButton: (column: string) =>
    PageElement.located(
      // The name is «فیلتر {column}», or «فیلتر {column}، N مقدار انتخاب شده» once the filter is
      // active, so a role locator with an exact name would lose the button the moment it works.
      By.css(`button[aria-label^="فیلتر ${column}"]`),
    ).describedAs(`filter button for column "${column}"`),

  /** One checkbox per distinct value inside whichever field's filter dialog is currently open,
   * labelled with the value's own display text. */
  filterValueCheckbox: (value: string) =>
    PageElement.located(
      By.role('checkbox', { name: value, exact: true }),
    ).describedAs(`filter checkbox for value "${value}"`),

  /** The open dialog's own master checkbox, toggling every individual value at once. Since issue
   * #113 an unfiltered field opens with nothing ticked, so it starts unchecked: one click ticks
   * every value (the "انتخاب دوباره همه مقادیر" rule's mechanism), a second empties the selection
   * on purpose (the "عدم انتخاب همه مقادیر" rule's — an emptied selection matches nothing, while an
   * untouched one applied as is means no filter). Indeterminate while some values are ticked, and
   * a click then ticks every value. */
  filterSelectAllCheckbox: () =>
    PageElement.located(
      By.role('checkbox', { name: 'انتخاب همه', exact: true }),
    ).describedAs('filter panel "select all" checkbox'),

  /** The open dialog's search box — an `<input type="search">` (implicit role `searchbox`) named by
   * its `mat-label`, «جستجو در مقادیر» (`app-checkbox-filter-list`'s default `searchLabel`). Typing
   * narrows the visible checkboxes (digit-insensitively); it does not change which values are
   * checked. Role and name confirmed against the frontend's markup; an accessible name, so the
   * accessibility gate keeps it honest. */
  filterSearchBox: () =>
    PageElement.located(
      By.role('searchbox', { name: 'جستجو در مقادیر', exact: true }),
    ).describedAs('filter dialog search box'),

  /** The master checkbox while a search is active — it reads «انتخاب همه N نتیجه جستجو» then (N
   * in Persian digits, e.g. «انتخاب همه ۱ نتیجه جستجو»), and toggles only the values the search
   * leaves showing (`filterSelectAllCheckbox` is the same checkbox under its no-search name). The
   * count is the dialog's to work out, so the name is matched with N left open. */
  filterSelectAllSearchResultsCheckbox: () =>
    PageElement.located(
      By.role('checkbox', { name: /^انتخاب همه [۰-۹0-9٬,]+ نتیجه جستجو$/ }),
    ).describedAs('filter panel "select all search results" checkbox'),

  applyFilterButton: () =>
    PageElement.located(
      By.role('button', { name: 'اعمال', exact: true }),
    ).describedAs('apply filter button'),

  /** The "تاریخ و زمان ثبت" field's own persistent range control — never behind a "فیلتر" button,
   * and never a checkbox panel; see this module's class-level comment. Each bound is one
   * `app-jalali-datetime-field` (`ui/jalali-datetime-field.ts`): a date textbox and a time
   * combobox, each with its own shorter label — "از تاریخ ثبت"/"از ساعت ثبت" here, not "از تاریخ و
   * زمان ثبت" — while the bound name its buttons carry ("آغاز بازه ثبت") has the fuller sense.
   * `screenplay/common/pick-jalali-date-time.ts` sets one from a Gherkin "YYYY/MM/DD HH:mm". */
  registeredAtFrom: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'از تاریخ ثبت',
      timeLabel: 'از ساعت ثبت',
      boundName: 'آغاز بازه ثبت',
    }),

  /** The to-side bound of the same range — see `registeredAtFrom`. */
  registeredAtTo: () =>
    JalaliDateTimeField.labelled({
      dateLabel: 'تا تاریخ ثبت',
      timeLabel: 'تا ساعت ثبت',
      boundName: 'پایان بازه ثبت',
    }),

  applyDateRangeButton: () =>
    PageElement.located(
      By.role('button', { name: 'اعمال بازه', exact: true }),
    ).describedAs('apply date range button'),

  /** The visible loading indicator while the report re-fetches — rendered only `@if (loading())`,
   * so its mere presence (not just visibility) is the signal `WaitForTheReportToSettle`
   * (`bom-report-list.ts`) polls on to know a filter/page/date-range change has been answered. */
  loadingIndicator: () =>
    PageElement.located(
      By.css(
        'mat-progress-bar[aria-label="در حال بارگذاری گزارش آنالیز های روزانه"]',
      ),
    ).describedAs('report loading indicator'),

  /** A `<th>` per column, implicitly `role="columnheader"` inside a table, read in rendered
   * (DOM) order for the "لیست فقط شامل ستون های زیر باشد" rule — excluding the two columns that
   * are UI affordances rather than business data, since the feature's own rule enumerates only the
   * nine *business* columns and makes no claim about the rest. Those are the
   * trailing "عملیات" actions column and the leading `copyId` column (a copy-the-row's-id button
   * with a screen-reader-only header); `.mat-column-*` is the class Angular Material's own
   * `matColumnDef` puts on every header cell. */
  columnHeaders: () =>
    PageElements.located(
      By.css(
        'th[role="columnheader"]:not(.mat-column-actions):not(.mat-column-copyId)',
      ),
    ).describedAs('report list column headers'),

  /**
   * Product tree: the row of the daily BOM with `orderNumber` — found by its «شماره سفارش» cell —
   * and its «نام محصول» (the product's full name) and «کد محصول» (its full code) cells. Structural
   * anchors, **not protected by the accessibility gate**: `.mat-column-productName` after the wire
   * field `productName` and `.mat-column-productCode` after `productCode` (`boms-page.ts`'s
   * `matColumnDef="productCode"`, header «کد محصول»). A renamed column def fails nothing before
   * the suite does.
   */
  rowOfOrderNumber: (orderNumber: string) =>
    PageElements.located(By.css('.mat-mdc-row'))
      .where(
        Text.of(PageElement.located(By.css('td.mat-column-orderNumber'))),
        equals(orderNumber),
      )
      .first()
      .describedAs(`row of daily BOM "${orderNumber}"`),

  productNameCellOf: (orderNumber: string) =>
    PageElement.located(By.css('td.mat-column-productName'))
      .of(BomReportsPage.rowOfOrderNumber(orderNumber))
      .describedAs(`product name of daily BOM "${orderNumber}"`),

  productCodeCellOf: (orderNumber: string) =>
    PageElement.located(By.css('td.mat-column-productCode'))
      .of(BomReportsPage.rowOfOrderNumber(orderNumber))
      .describedAs(`product code of daily BOM "${orderNumber}"`),

  /**
   * "شماره سفارش" has no stable per-row identity to hang a role-based lookup off, so its cell falls
   * back to a structural selector — the same "no other reliable identity" reasoning
   * `standard-boms-page.ts#weightField`'s own comment gives. Anchored on the column's own
   * `.mat-column-orderNumber` class rather than on `td:first-child`: which column comes first is a
   * layout decision the frontend is free to revisit (it did, when a leading copy-id column was
   * added), while the column's name is part of the contract this suite already reads elsewhere
   * (`productNameCells` below). Read in rendered (top-to-bottom) order, which is what both the
   * "شماره سفارش را از جدیدترین به قدیمی ترین نمایش داده شود" ordering rule and the plain
   * "کدام آنالیز ها نمایش داده شود" set-membership rules need.
   */
  orderNumberCells: () =>
    PageElements.located(
      By.css('.mat-mdc-row td.mat-column-orderNumber'),
    ).describedAs('order number cells, in rendered order'),

  /**
   * The «وضعیت تایید» cells, one per row in rendered order — «در انتظار تایید» / «تایید» /
   * «عدم تایید».
   *
   * The column's `matColumnDef` is named after its wire field, `approvalStatus`, the same way
   * `orderNumberCells` relies on `orderNumber` — so Angular Material puts
   * `.mat-column-approvalStatus` on each cell. **Not protected by the accessibility gate**: a
   * `td.mat-column-*` class is a structural anchor `make lint-accessibility` never grades, so a
   * renamed column def fails nothing before the suite does (root `CLAUDE.md`, the markup contract).
   *
   * The two approval columns' Excel-style filters need no new locator: `columnFilterButton` and the
   * dialog's checkboxes are already addressed by field and value name, and the frontend gives them
   * the same «فیلتر وضعیت تایید» / «فیلتر تایید/رد کننده» buttons and value checkboxes
   * (`در انتظار تایید`, `تایید`, `عدم تایید`, the reviewers' names) the other filterable fields
   * have. The reviewer filter matches a reviewer's approvals and rejections alike.
   */
  approvalStatusCells: () =>
    PageElements.located(
      By.css('.mat-mdc-row td.mat-column-approvalStatus'),
    ).describedAs('approval status cells, in rendered order'),

  /** The «تایید/رد کننده» cells, one per row in rendered order — a name, or «-» while pending.
   * `.mat-column-reviewedBy`, after the wire field `reviewedBy`, for the reason
   * `approvalStatusCells` gives — and equally ungated. ASSUMPTION: the column def is renamed with
   * the field (it was `approvedBy`). */
  reviewerCells: () =>
    PageElements.located(
      By.css('.mat-mdc-row td.mat-column-reviewedBy'),
    ).describedAs('reviewer cells, in rendered order'),

  /** Opens the detail view for the daily BOM with this order number — a dialog, mirroring
   * this suite's established `*-form-dialog.ts` convention for every other "open a form/detail over
   * the list" interaction (`boms-page.ts`, `standard-boms-page.ts`). */
  detailButton: (orderNumber: string) =>
    PageElement.located(
      By.role('button', { name: `جزئیات ${orderNumber}`, exact: true }),
    ).describedAs(`detail button for "${orderNumber}"`),

  /**
   * The two write actions the *open detail card* carries, alongside the ones the list row carries
   * (`BomsPage.editButton`/`deleteButton`). Their accessible names are scoped to the daily BOM
   * (`ویرایش آنالیز روزانه 1001`) rather than bare verbs, precisely so all three surfaces stay
   * tellable apart while the card sits over the list: the row's own buttons read `ویرایش 1001`, and
   * the delete confirmation's reads `حذف`.
   *
   * No task drives these yet — no scenario in `reporting-bom.feature` acts from the card. They are
   * here as the markup contract the page has to keep, the same way this repo writes Gherkin ahead of
   * its automation.
   */
  detailEditButton: (orderNumber: string) =>
    PageElement.located(
      By.role('button', {
        name: `ویرایش آنالیز روزانه ${orderNumber}`,
        exact: true,
      }),
    ).describedAs(`detail card's edit button for "${orderNumber}"`),

  detailDeleteButton: (orderNumber: string) =>
    PageElement.located(
      By.role('button', {
        name: `حذف آنالیز روزانه ${orderNumber}`,
        exact: true,
      }),
    ).describedAs(`detail card's delete button for "${orderNumber}"`),

  /** The open detail dialog's own components/materials breakdown, rendered as a real
   * `<table><tbody><tr><td>` (Angular Material's native-table mode) — scoped to find its three
   * columns positionally (`detailComponentNameCells`/`detailMaterialNameCells`/`detailWeightCells`
   * below), the same "no other stable per-row identity" reasoning `orderNumberCells` above already
   * relies on. */
  detailComponentNameCells: () =>
    PageElements.located(
      By.css('[aria-label="اجزا و مواد اولیه"] tbody tr td:nth-child(1)'),
    ).describedAs('detail component-name cells, in rendered order'),

  detailMaterialNameCells: () =>
    PageElements.located(
      By.css('[aria-label="اجزا و مواد اولیه"] tbody tr td:nth-child(2)'),
    ).describedAs('detail material-name cells, in rendered order'),

  detailWeightCells: () =>
    PageElements.located(
      By.css('[aria-label="اجزا و مواد اولیه"] tbody tr td:nth-child(3)'),
    ).describedAs('detail weight cells, in rendered order'),

  /** The three scalar detail fields render as a `<dl>` description list — `<dt>`/`<dd>` pairs are a
   * legitimate, accessible way to present labelled read-only values with no natural ARIA role of
   * their own, the same reason `login-page.ts` anchors its own fields on an xpath rather than a
   * role. */
  detailStandardLength: () =>
    PageElement.located(
      By.xpath(
        '//dt[normalize-space(text())="متراژ استاندارد"]/following-sibling::dd[1]',
      ),
    ).describedAs('detail standard length value'),

  detailDescription: () =>
    PageElement.located(
      By.xpath(
        '//dt[normalize-space(text())="توضیحات"]/following-sibling::dd[1]',
      ),
    ).describedAs('detail description value'),

  detailTotalWeight: () =>
    PageElement.located(
      By.xpath(
        // The label carries its unit now: «جمع وزن مواد اولیه (گرم)».
        '//dt[starts-with(normalize-space(text()), "جمع وزن مواد اولیه")]/following-sibling::dd[1]',
      ),
    ).describedAs('detail total weight value'),

  /**
   * ASSUMPTION: export is offered through a single "خروجی اکسل" trigger button that opens a menu
   * of format choices — mirrors the checkbox-filter dialog's own trigger-then-panel shape
   * (`bom-report-list.ts#SelectOnlyTheseValuesFor`'s `columnFilterButton`/`filterValueCheckbox`
   * pair). `exporting-bom.feature` names exactly two formats ("هر مواد اولیه یک ردیف" / "هر
   * آنالیز روزانه یک ردیف"), each becoming one `exportFormatMenuItem` below. No frontend markup
   * exists yet to confirm this against — reconcile both locators here, the same way this module's
   * own class-level comment already records reconciliation for the report page's other controls,
   * once the real export UI lands.
   */
  exportButton: () =>
    PageElement.located(
      By.role('button', { name: 'خروجی اکسل', exact: true }),
    ).describedAs('export to Excel button'),

  /** ASSUMPTION: one menu item per export format, labelled with the format's own literal string —
   * see this module's `exportButton` comment. */
  exportFormatMenuItem: (format: string) =>
    PageElement.located(
      By.role('menuitem', { name: format, exact: true }),
    ).describedAs(`export format menu item "${format}"`),
};
