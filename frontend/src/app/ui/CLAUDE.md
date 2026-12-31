# ui/: the shell, pages, dialogs and shared fields

Shared components without a route or a gateway of their own; reach for one before writing markup. This file also
holds the traps of building any page or dialog in `features/`. The look is the `cablan-design-system` skill's, and
"Phones" is in the [project file](../../../CLAUDE.md).

Designs in `docs/superpowers/specs/`: `2026-12-21-phone-top-bar-returns-on-scroll-up-design.md`,
`2026-12-21-desktop-fixed-top-bar-and-menu-design.md`,
`2026-12-22-desktop-sticky-page-actions-and-filters-design.md`.

## Pages and lists

- **A list page** is `app-page-header`, then `app-data-sheet` around the search, the filters, the table and the paginator.
- **Project one element per `@if` into `[pageHeaderActions]`.** A control-flow block with two root elements isn't
  projected and renders nothing; `ngProjectAs` on a wrapper works too.
- **Never `*matNoDataRow` for an empty message.** Material gives that row the class `mat-mdc-row`, so whatever counts rows
  counts it. The message is an `app-empty-state` or a `<p>` outside the table.
- **`.cell-end` goes on an end-aligned column's header too**, or a value reads as the next column's.
  `endAlignedColumns` (`testing/end-aligned-columns.ts`) pins it in a spec.
- **A row that opens something does it through one button or link** whose hit area is stretched over it. Never a
  `(click)` on the `tr`, which a keyboard can't reach.
- **A table's footer cell with nothing in it still shows its column's label in the phone's cards.** Hide
  `td[mat-footer-cell]:empty` below 40rem (`proforma-items.scss`).
- **`PagedRows` takes the filtered rows and the signal of what filtered them** (`restartOn`). A new search then starts at
  the first page, while an edit keeps the page. Counts and empty states stay on the whole list. A list that keeps its
  rows on screen after a failed read hides the paginator itself.
- **An in-row icon button's 48px touch target overhangs it by 8px a side.** Flush with the edge of a scrolling box, it
  makes the box scroll sideways on a phone. Inset the row by `--cablan-space-2`.
- **`app-table-search` is a searchbox**, unless `type="text"` makes it a textbox where the page's markup is relied on.
- **`app-specialty-group` and `app-equipment-folder-card` have exact accessible names**, which must stay: the specialty's
  word, and the equipment's name alone. Their class comments say how.

## Dialogs

- **Every dialog `<form>` carries `[appRevealFormErrors]`.** After a refused submit it focuses the first alert, or the
  first field with an error. So a notice that isn't the refusal is a `.dialog-notice`, never `role="alert"`.
- **Trap: a scrolling `mat-dialog-content` with nothing focusable in it needs `tabindex="0"`**, or a keyboard can't
  scroll it.
- **Trap: a dialog opened from a row's menu passes `restoreFocus` the menu's trigger**, because the menu item is gone by
  the time the dialog closes. The materials, components and users pages still lack it.
- **After a delete, focus goes to the page's add button**: the row's own button went with it.
- **A dialog that holds router links closes itself on `NavigationStart`.** Material closes it on Back only.
- **`disabledInteractive` doesn't stop a click.** The button stays focusable, so its handler must check for itself.
- **Never `matTabContent` where a tab's section holds state.** Material only detaches a closed tab with ordinary content,
  so its filters and page survive; lazy content is destroyed.

## Fields

- **`[formField]` refuses a static `min` or `readonly` (NG8022)**: it claims them. Bounds go in the form's schema.
- **`app-jalali-datetime-field`**: dates are picked, never typed. `[withTime]="false"` makes a calendar day.
  `[notBefore]` and `[notAfter]` make a closed day invalid without a word, so the schema needs the same rule, with
  its message. A spec provides `provideJalaliDateAdapter()`.
- **Trap: a date picked in the popup isn't touched until focus leaves the field**, so its error stays hidden.
  `pm-overview-page.ts` marks it with an `effect`.
- **`app-searchable-select` opens its list on focus.** The list is anchored below the field's error, or it would cover
  the error a refused submit has just focused. In a filter bar it takes `floatLabel="always"` and
  `subscriptSizing="dynamic"`.
- **A resting label can cover an empty select's centre in a narrow column**, and take the click. Use
  `floatLabel="always"` there.
- **`appRialAmount` goes on a Rial amount's `type="text"` input.** Bind it to `false` while the input holds something else,
  such as a percentage. Build the opening value with `formatPersianNumber`.

## The filter dialog and its chips

- **`undefined` is no filter; `[]` matches nothing.** Applying with nothing ever ticked, or with everything ticked, gives
  `undefined`. A selection the visitor emptied gives `[]`, and the list is then empty on purpose. `[]` keeps one
  «هیچ‌کدام» chip, or nobody could see or lift it.
- Removing the last value's chip lifts the filter (`withoutFilterValue`).
- «انتخاب همه» acts on what the search shows alone. Hidden values that were ticked stay ticked.

## The time filter

- **A new page opens `time-filter-dialog/` through `pickTimeFilter`**, and gives it the shift calendar to read. Every
  role may read that. The audit log and the two BOM pages still open the dialog themselves; don't copy them.
- **A selection outlives the 31 days shown.** Only a shift that a _shown_ day no longer has is dropped; those of other
  days are kept, listed and sent. So count and send `selected()`, never what the rows hold.
- **A picked time is a minute's start.** A read whose `to` is inclusive takes `inclusiveTimeCriteria`, or what happened
  in the last minute drops out.
- **A preset is resolved by the server, never here**: its clock and calendar say what «روز قبلی» is.
- **Bind a `mat-chip-listbox`'s `[value]`, never `[selected]` on its chips.** It keeps what was last tapped, and selects
  that again when its chips change.

## Icons

- **Every Material button, menu item and drawer entry has a leading icon**, new ones as `<mat-icon appIcon="…" />`. The
  exceptions are a button whose text is its cell's value (an order's number, a sales plan's figure) and the invoice
  terms' «کل مبلغ در تاریخ فاکتور». Keep the existing pairs («انصراف» `cancel`, «ثبت» `check`, «ذخیره» `save`).
- **A plain `<button>` styled from tokens needs none**: a step of the folder path, the calendar's «+N مورد دیگر», a chart's
  mark. Don't add one.
- **The glyphs are drawn for RTL already**: don't mirror one.
- **A new entry in `navigation.ts` needs a line in `navigation-icon/navigation-icon.ts`**, or its spec fails. Icons are
  unique there.

## The shell

- **The document is the scroller, on every width.** `mat-sidenav-content` clips without scrolling, which defeats
  `position: sticky` inside a page. So what must stay on screen in a page is `fixed`; the app bar can be sticky because
  it sits outside that box.
- **Give nothing around a data sheet a `transform`, `filter` or `contain`.** A list's stuck bar would then be placed
  against it instead of the screen.
- **`z-index` inside `mat-sidenav-content`**: 1 for what a page lifts, 2 for a stuck bar, 3 for the raised actions. Page
  content above 1 shows through the band.
- **The app bar's height is written twice**: `--cablan-app-bar-height` and `APP_BAR_HEIGHT_PX`. Keep them equal.
- **What is fixed to the bottom edge makes room for the back-to-top bar**, which is `--cablan-space-16` tall and marks its
  host `back-to-top--shown`.
- **The app bar's own controls have a negative `scroll-margin-block-start`.** Without it, focusing one scrolls the page by
  hundreds of pixels, because it lies in the document's scroll padding.
- **A navigation that changes only the query isn't a new page** (`opensAnotherPage` in `app.ts`): nothing is announced,
  and focus stays in the filter in use.
