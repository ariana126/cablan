# Orders («سفارشات»)

For `specs/planning/`, its steps, `screenplay/planning/` and `screenplay/ui/orders-page.ts`. The header comment of each
module gives its doors and its requests. **Every daily BOM in the suite needs a defined order**: that rule, and the helper
that meets it, are in [the main file](../../CLAUDE.md#rules-every-area-shares).

- **UI** for the plain `When`s, **HTTP** for every «تلاش …», precondition and fact.
- **An order's MI codes name MIs, not standard BOMs**: a precondition makes sure of the MI only.
- **To take a code off an order over HTTP, send the list without it**: `miCodes` replaces the whole list.
- **Every «تلاش …» notes the orders first and sets two flags**: `common/order-door-context.ts`, which «پیغام خطای شماره
  سفارش تکراری …» reads, and `common/refusal-door-context.ts`, which «… استفاده شده است» reads. «شماره سفارش» of the
  order form or of the daily-BOM form is a third, `common/order-number-form-context.ts`.

## The page

- **An order's actions are in its details dialog, which hides the page**, the search box included. An action closes
  whatever details are open first.
- **The details reopen by themselves after a save or a cancel.** So "no dialog is open" never means answered: it is when
  no dialog but the details is open, or the open one shows an error (`orders-form.ts#theOrderDialogHasAnswered`).
- **Wait for the details to be gone before using an action's dialog**, or its «حذف» is confused with theirs.
- **Never press Escape in the MI code autocomplete**: with no list open it closes the dialog.
- **Wait for the search box, and for an action's button, by presence**: an empty box's label covers it, and a long list of
  codes pushes the buttons out of view.
- A renumbering onto a taken number confirms only if asked, because nothing pins which check comes first.
