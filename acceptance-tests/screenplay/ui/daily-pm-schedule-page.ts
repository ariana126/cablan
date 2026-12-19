import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { errorOfFieldLabelled, inputOfFieldLabelled } from './form-field';

const OPERATING_HOURS_LABEL = 'ساعت کارکرد دستگاه';

/**
 * Lean Page Object for `/pm-schedule/daily` («برنامه روزانه PM» under «فنی» — issue #69): today's
 * due and overdue work, each row with its own «ثبت انجام» action that opens a dialog with optional
 * notes. Locates elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/maintenance-management/pm-schedule.ts` and `pm-executions.ts`.
 *
 * Every locator is confirmed against the source (`frontend/src/app/features/pm-schedule/`: the page
 * and its record dialog), not yet against a rendered page. An empty day draws no panel, only the
 * «no work today» paragraph.
 *
 * Issue #112 grouped the list **by equipment**, and issue #158 folds it: one `mat-expansion-panel`
 * per equipment inside the page's `app-data-sheet`, all closed when the page opens, equipment with
 * overdue work first. Its header (`mat-expansion-panel-header`, role `button` with
 * `aria-expanded`) holds the equipment's name (`.equipment-tasks__title`), «N فعالیت برای انجام»
 * (`.equipment-tasks__count`) and «M عقب افتاده» (`.equipment-tasks__overdue`, always there, also
 * `.equipment-tasks__overdue--any` with an icon when M > 0). Its content — one specialty group per
 * specialty (`app-specialty-group`, an `h3`: «مکانیک», «برق», «تخصص تعیین نشده», in that order),
 * each its own native `<table mat-table>` — is **drawn only once the panel is opened**, so a closed
 * equipment has no table and no «ثبت انجام» for any locator to find. The tables have **no «تجهیز»
 * column**: a row's equipment is its panel's title. They are read **by column header** — «فعالیت»,
 * «موعد», «وضعیت», «روزهای تاخیر» — so column order and the actions column do not matter; header
 * text is **not gated** by the accessibility check. ASSUMPTION (issue #158): the panel markup
 * follows the plan's interface, not yet a rendered page.
 */
export const DailyPmSchedulePage = {
  /** The page's `<h1>` is the menu label. */
  heading: () =>
    PageElement.located(
      By.role('heading', { name: 'برنامه روزانه PM', level: 1, exact: true }),
    ).describedAs('daily PM schedule heading'),

  /**
   * While the list loads the page shows a `role="progressbar"` (`mat-progress-bar` or
   * `mat-spinner`), and removes it once the rows — possibly none — are in. Without such a signal
   * an empty list cannot be told from one not loaded yet.
   */
  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'daily PM loading indicator',
    ),

  /**
   * One expansion panel per equipment with work today (issue #158), in the page's order. Anchored
   * on the data sheet and Material's element — a role locator does not see a closed panel's
   * content, and the header's accessible name runs the title and both counts together.
   * Structural, **not gated**.
   */
  equipmentSections: () =>
    PageElements.located(
      By.css('app-data-sheet mat-expansion-panel'),
    ).describedAs('daily PM equipment panels'),

  /** The equipment's name in a panel's header. Structural, ungated. */
  equipmentNameOf: (section: Answerable<PageElement>) =>
    PageElement.located(By.css('.equipment-tasks__title'))
      .of(section)
      .describedAs('equipment panel title'),

  /**
   * A panel's header — the `button` that opens and closes it; whether it is open is its
   * `aria-expanded`. Structural anchor, ungated.
   */
  equipmentHeaderOf: (section: Answerable<PageElement>) =>
    PageElement.located(By.css('mat-expansion-panel-header'))
      .of(section)
      .describedAs('equipment panel header'),

  /** «N فعالیت برای انجام» in a panel's header. Structural, ungated. */
  dueCountOf: (section: Answerable<PageElement>) =>
    PageElement.located(By.css('.equipment-tasks__count'))
      .of(section)
      .describedAs('equipment panel count of activities'),

  /**
   * «M عقب افتاده» in a panel's header, written also when M is zero; with an icon when it is not, so
   * its text may carry the icon's ligature too. Structural, ungated.
   */
  overdueCountOf: (section: Answerable<PageElement>) =>
    PageElement.located(By.css('.equipment-tasks__overdue'))
      .of(section)
      .describedAs('equipment panel count of overdue activities'),

  /** The tables of one equipment panel, one per specialty group — none while it is closed. */
  tablesOf: (section: Answerable<PageElement>) =>
    PageElements.located(By.css('table'))
      .of(section)
      .describedAs('equipment panel tables'),

  /** One table's header cells. Structural, ungated. */
  columnHeadersOf: (table: PageElement) =>
    PageElements.located(By.css('thead th'))
      .of(table)
      .describedAs('daily PM group column headers'),

  /**
   * One table's header cells as a single element matching them all, to read in one go
   * (`common/texts-at-once.ts`). Structural, ungated.
   */
  headerCellsOf: (table: Answerable<PageElement>) =>
    PageElement.located(By.css('thead th'))
      .of(table)
      .describedAs('daily PM group header cells'),

  /**
   * Every body cell of one table, row after row — read in one go (`common/texts-at-once.ts`) where
   * the rows may shrink under the reader. Structural, ungated.
   */
  bodyCellsOf: (table: Answerable<PageElement>) =>
    PageElement.located(By.css('tbody tr.mat-mdc-row td'))
      .of(table)
      .describedAs('daily PM group body cells'),

  /** One table's body rows, one per due/overdue task. Structural, ungated. */
  rowsOf: (table: PageElement) =>
    PageElements.located(By.css('tbody tr.mat-mdc-row'))
      .of(table)
      .describedAs('daily PM group rows'),

  /**
   * The «no work today» message, «امروز کار سررسیده یا عقب افتاده‌ای نیست.» — a paragraph, not a
   * table row. Matched on its opening words. ASSUMPTION: kept as is when the list is grouped.
   */
  noWorkMessage: () =>
    PageElement.located(
      By.cssContainingText('p', 'امروز کار سررسیده یا عقب افتاده'),
    ).describedAs('no work today message'),

  /** The cells of one row — scope with `.of(row)`. Structural, ungated. */
  rowCells: () =>
    PageElements.located(By.css('td')).describedAs('daily PM row cells'),

  /**
   * Each row's record button, named for its activity and equipment so identical
   * buttons stay distinguishable — «ثبت انجام تعویض روغن اکسترودر 1».
   */
  recordButton: (activityName: string, equipmentName: string) =>
    PageElement.located(
      By.role('button', {
        name: `ثبت انجام ${activityName} ${equipmentName}`,
        exact: true,
      }),
    ).describedAs(`record button for "${activityName} ${equipmentName}"`),

  /**
   * The record button of an activity in the open equipment — «ثبت انجام تعویض روغن …», matched on
   * its opening words, for a step that names the activity alone. Only an open panel draws its
   * buttons.
   */
  recordButtonOf: (activityName: string) =>
    PageElement.located(
      By.role('button', { name: `ثبت انجام ${activityName}` }),
    ).describedAs(`record button for "${activityName}"`),

  /** The record dialog's optional notes, a textarea labelled «توضیحات». */
  notesField: () =>
    PageElement.located(
      By.role('textbox', { name: 'توضیحات', exact: true }),
    ).describedAs('execution notes field'),

  /**
   * ASSUMPTION (issue #108): the record dialog's optional operating hours, a `mat-form-field`
   * labelled «ساعت کارکرد دستگاه» (unit «ساعت» as a suffix or hint). It must be a **text** input
   * (`type="text"`, `inputmode="decimal"`), not `type="number"`: the Gherkin types «دوازده» and
   * «abc» into it, which a number input silently discards (and Playwright refuses to fill), so
   * the visitor would never be told what was wrong. Found through its label whatever its role.
   */
  operatingHoursField: () => inputOfFieldLabelled(OPERATING_HOURS_LABEL),

  /**
   * ASSUMPTION: a negative or non-numeric value keeps the dialog open on submit — the submit button
   * stays enabled — and shows the field's `<mat-error>`. Structural anchor, **not gated**.
   */
  operatingHoursError: () => errorOfFieldLabelled(OPERATING_HOURS_LABEL),

  /** The record dialog's submit button. */
  submitRecordButton: () =>
    PageElement.located(
      By.role('button', { name: 'ثبت انجام', exact: true }),
    ).describedAs('submit execution button'),

  /** A refused recording is shown in the dialog as a `role="alert"`. */
  recordDialogAlert: () =>
    PageElement.located(
      By.css('mat-dialog-container [role="alert"]'),
    ).describedAs('record dialog error message'),
};
