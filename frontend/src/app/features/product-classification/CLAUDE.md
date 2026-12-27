# Product classification: families and attributes

For this feature and the classification rules in `core/products/`. A product is registered by a **family** and a
value for each of the family's **attributes**, whose values every family shares. The tree and the product form
are in [products](../products/CLAUDE.md).

Designs in `docs/superpowers/specs/`: `2026-12-15-product-classification-design.md`,
`2026-12-16-temporary-product-registration-design.md`.

## Rules

- **A branch's own list replaces the general one, it never adds to it.** So an empty own list closes the branch. A
  branch is one value id per attribute before this one, in tree order; `null` is all branches.
- **Branches multiply: never enumerate them in a template.** `branchesOf` is capped, and says when there are `more`.
- **`product-classification-change-unconfirmed` is a prompt, not an error.** Whatever can alter products saves through
  `ClassificationConfirmation`, which shows what becomes of each product and sends the same body again with
  `confirmed: true`. It is not `CorrectionConfirmation`: the flag differs, and the Factory Manager is asked too.
- **A refusal shows in the alert of the open dialog, or of the section that was saved.** Only a 400 on `name` goes under
  a field.
- **A family page's sections save separately, and none loses another's draft.** A draft survives a refusal, a declined
  confirmation, and the reload another section causes. Drafts of allowed values go only when the attributes or their
  order change, since a branch is then no longer the same one.
- **The temporary-registration section stands above the lists, and is drawn empty at full height until read**, so
  neither moves the other under a click. It shows whatever becomes of their reads.

## Traps

- **A `linkedSignal` that holds a draft: give it a `computed` as its `source`, and read nothing else tracked in
  `computation`.** With an inline `source: () => ….join()`, or a signal read in `computation`, every reload runs it
  again and wipes the draft, even when the joined value is equal.
- **A `mat-select` used to add to a list is reset by hand** (`select.value = null`). `[value]` bound to a constant `null`
  never changes, so an option that was chosen last and then removed couldn't be chosen again.
- **A `mat-slide-toggle` flips itself on a click.** The section provides `disableToggleValue`, so that `aria-checked`
  is the saved state and moves only with the API's answer.
- **`disabledInteractive` doesn't stop a click**: the save handlers check for themselves.

## Markup that must not change

Browser tests outside this project find these by role, name and position.

- A family's link is named exactly by the family.
- A button carries what it acts on: «تغییر نام مقدار مس», «بالا بردن مارک».
- The sections are regions named «مقادیر مجاز», «ترتیب در درخت» and «ترتیب در نام».
- An allowed value's checkbox is named exactly by the value, beside «نمایش <value> در نام».
