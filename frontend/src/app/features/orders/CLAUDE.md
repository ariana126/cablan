# Orders

For `core/orders/` and this feature. An order is a number with the MI codes assigned to it, and a daily BOM is
registered only for a defined order, with one of its codes. That form is in [boms](../boms/CLAUDE.md).

## Rules

- **The QC Inspector doesn't reach this page, but their daily-BOM form finds an order** through `findByNumber`, which
  stays open to them. Don't withhold both together.
- **One dialog at a time.** An action closes the details with `{ action, order }`, and the page opens that action's
  dialog, then reopens the details on the same order, cancelled or not. After a delete focus goes to «تعریف سفارش».
- **The details read the order by id through the page's list**, so they show it as it now is, and close themselves if it
  is gone.
- **Focus is restored by hand** (`restoreFocus: false`): a reopened dialog would hand it to a button that went with the
  previous one. It goes to the row's button, or the search box if an edit took the row out of the results.
- **The in-use rule shows before the attempt.** For anyone but the System Admin, an order with daily BOMs has «ویرایش»
  and «حذف» disabled with `disabledInteractive`, and described by the visible reason. They still take a click, so the
  handlers check.
- **«افزودن روش تولید (MI)» stays open on such an order**: adding a code breaks nothing.
- **An edit sends the whole list of codes.** On an order with daily BOMs, which only the System Admin edits, the codes
  are locked and the number alone may change.
- **The System Admin's delete of an order takes its daily BOMs too**, so the confirmation counts them.
- **Every MI is offered, one without a standard BOM included**, and named by its product («1001 — کابل 2.5»).
- **The dialog takes no `maxWidth`.** `dialog--full-on-phone` lifts the width caps through tokens; an inline one would
  lift the desktop's as well.
- **A reader gets no `.pinned-actions`**, or a phone reserves room for an empty bar.
- A dialog spec drives the autocompletes with `testing/autocomplete.ts`: jsdom opens the panel only after a focus and
  then typing.

## Markup that must not change

Browser tests outside this project find these by role, name and position.

- **The order number's button is named «جزئیات سفارش <n>», and its cell's text is exactly the number.** It has no icon,
  by the stakeholder's call.
- **The row opens through that button, whose hit area is stretched over it.** Never a `(click)` on the `tr`: a keyboard
  couldn't reach it. The phone card's arrow is beside the button, not inside, where Material's padding for an icon
  would shift the button on a desktop; it takes no pointer events.
- The search is «جست‌وجوی سفارش». The list has no row actions and no daily-BOM column.
- The dialog is named «جزئیات سفارش <n>» and its list «روش‌های تولید (MI)», each code beside its product. The footer's
  buttons are named by their text alone.
- In the form, a chosen code is a chip with the button «برداشتن <code>».
- **The menu group is «برنامه ریزی» with a plain space**, not a ZWNJ. That is the approved wording.
