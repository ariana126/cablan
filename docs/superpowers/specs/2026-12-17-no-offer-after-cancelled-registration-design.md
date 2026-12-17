# No next-step offer after a cancelled product or MI registration

**Status:** agreed with the stakeholder on 2026-12-17, not built yet.
**Task:** `no-offer-after-cancelled-registration`
**Plan:** [implementation plan](../plans/2026-12-17-no-offer-after-cancelled-registration.md)

## Why

When a user cancels the new product form, the system says the product was registered and asks whether
to define its MI («روش تولید»), although nothing was registered. The new MI form has the same fault
with its offer of a standard BOM («آنالیز استاندارد»). The message is false, and accepting it leads
into a form for a record that doesn't exist.

## Cause

Read from the code and from how Angular Material behaves; not reproduced in a browser.

«انصراف» in both forms, and the × of the shared
[dialog head](../../../frontend/src/app/ui/dialog-head/dialog-head.ts), are bare `mat-dialog-close`
attributes. Material closes such a dialog with the empty string `''`, while Escape and the backdrop
close it with `undefined`. Two consumers rule out only `undefined` and `true`, so they take `''` for a
registered record:

- `ProductActions.register` in
  [product-actions.ts](../../../frontend/src/app/features/products/product-actions.ts). It then calls
  `ProductListStore.reveal('')`, which also drops the chosen folder, search and filters. The products
  page re-reads its lists and makes the offer. A product's own page navigates to an undefined id.
- `registerMi` in
  [mi-offers.ts](../../../frontend/src/app/features/manufacturing-instructions/mi-offers.ts). It makes
  the standard BOM offer and answers `''` as the registered MI, so the calling page re-reads.

The unit tests missed it because they mock a cancelled dialog as `undefined`.

## Goals

- Closing the new product form or the new MI form with «انصراف» or × closes it and asks nothing.
- The page stays as it was before the form was opened: chosen folder, search, filters, list page, and
  the product's own page when the form was opened there.
- The same holds for «تعریف محصول مشابه» and «تعریف روش تولید مشابه», wherever they are opened.
- After a successful registration the offers appear exactly as before.

## Non-goals

- Other dialogs. Cancelling the daily BOM rejection dialog probably causes a needless re-read through
  the same `''` (`daily-bom-card.ts`, `if (outcome === undefined)`), but it tells the user nothing
  false. It was not discussed with the stakeholder and is left as it is.
- Any change to the offers' wording, to who receives them, or to what the forms ask.

## Anti-goals

- No "discard your changes?" question on cancel: the agreement is that nothing is asked.
- No change to the shared dialog head or to how other dialogs close.

## Constraints

- Frontend and acceptance tests only: no API, data or permission change.
- Escape and the backdrop already behave correctly and must keep doing so.
- `browsing-products.feature` shares the step «{actor} فرم ثبت محصول جدید را باز می کند»; its two
  examples must keep their meaning.

## Approaches

1. **Accept only a record where the result is consumed (chosen).** `ProductActions.register` and
   `registerMi` let only an object through, and both result types name `''`. Every way into the two
   forms passes through these two functions, so two small changes cover all pages. It is also how the
   report pages already treat `''` (`… | '' | undefined`). The cost is that a future consumer of
   another dialog can still make the same mistake.
2. **Make the buttons close with `undefined`.** This removes `''` at its source, but the × is shared by
   the application's dialogs, so the change reaches far beyond the agreed behaviour, and each form's
   «انصراف» would need it too.
3. **A shared operator for dialog results.** One place to get it right, but only two call sites need
   it today, and it adds a concept to learn for a one-line check.

## Technical decisions

| Decision | Reason |
|---|---|
| Test for a record (`typeof result === 'object'`) instead of listing what isn't one | It stays right whatever a cancelled dialog closes with, and TypeScript narrows to the record type. |
| Add `''` to `ProductFormDialogResult` and `MiFormDialogResult` | The types claimed that a cancel is `undefined`, which hid the fault. |
| Unit tests mock a cancel as both `''` and `undefined` | These are the two values the real dialog gives; the missing one let the fault through. |
| The unit tests cover "the page stays as it was"; the scenarios cover "no offer, nothing registered" | Folder, search and navigation are page state that Vitest checks quickly. The scenarios use the real dialog, which is the only proof of what the buttons close with. |
| Opening the new product form in a scenario notes the registered products first, and «محصول جدیدی ثبت نشده باشد» compares with them when they were noted | The existing check counts products with the attempted name, and a form that was only opened has none. Without this the step throws. |
| The same step defines a product family when the system has none | The background of `registring-product.feature` defines none, and the form then shows a notice instead of the family select that the step waits for. Where a family exists, nothing is added. |

## Decided by the technical person

None

## Left to the builder

- Names of the new test helpers, and the exact place of the new tests in their files.
- Wording of code comments and of the note in `frontend/CLAUDE.md`.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/bom-registration/registring-product.feature | scenario | "انصراف از فرم ثبت محصول، تعریف روش تولید را پیشنهاد نمی دهد" | new | "پس از ثبت موفق محصول جدید، تعریف روش تولید همان محصول به کاربر پیشنهاد می شود" | - |
| acceptance-tests/specs/bom-registration/registring-product.feature | scenario | "بستن فرم ثبت محصول بدون ذخیره، تعریف روش تولید را پیشنهاد نمی دهد" | new | "پس از ثبت موفق محصول جدید، تعریف روش تولید همان محصول به کاربر پیشنهاد می شود" | - |
| acceptance-tests/specs/bom-registration/registring-product.feature | scenario | "انصراف از تعریف محصول مشابه، تعریف روش تولید را پیشنهاد نمی دهد" | new | "پس از ثبت موفق محصول جدید، تعریف روش تولید همان محصول به کاربر پیشنهاد می شود" | - |
| acceptance-tests/specs/bom-registration/registring-mi.feature | scenario | "انصراف از فرم ثبت روش تولید، تعریف آنالیز استاندارد را پیشنهاد نمی دهد" | new | "پس از ثبت موفق روش تولید جدید، تعریف آنالیز استاندارد همان روش تولید به کاربر پیشنهاد می شود" | - |
| acceptance-tests/specs/bom-registration/registring-mi.feature | scenario | "انصراف از تعریف روش تولید مشابه، تعریف آنالیز استاندارد را پیشنهاد نمی دهد" | new | "پس از ثبت موفق روش تولید جدید، تعریف آنالیز استاندارد همان روش تولید به کاربر پیشنهاد می شود" | - |

## Where the scenarios are

The planned scenarios are in
[registring-product.feature](../../../acceptance-tests/specs/bom-registration/registring-product.feature)
and [registring-mi.feature](../../../acceptance-tests/specs/bom-registration/registring-mi.feature).
Two of their steps are new and pending: «فرم ثبت محصول را بدون ذخیره می بندد» and «مصطفی فرم ثبت روش
تولید جدید را باز می کند». The × of the MI form has no scenario of its own: it is the same shared
button, and the unit tests cover the value it closes with.
