# Products: the list, the tree and a product's page

For `core/products/` and this feature. The families and attributes behind the tree are in
[product-classification](../product-classification/CLAUDE.md), and a product's MIs and standard BOMs in
[manufacturing-instructions](../manufacturing-instructions/CLAUDE.md).

Designs in `docs/superpowers/specs/`: `2026-12-15-product-classification-design.md`,
`2026-12-16-product-management-ux-design.md`, `2026-12-16-temporary-product-registration-design.md`.

## Rules

- **The tree is a projection of the classification.** The server files a product by its family and values, so
  nobody makes, names, moves or deletes a folder, and products are never tree nodes. A folder's code is all a
  person sets.
- **`fullName` and `fullCode` are the server's: never derive them.** Every page that names a product shows its
  `fullName`, or the `productName` snapshot of it.
- **Unclassified products** (`familyId: null`) have a name ending in « *» and a code `TMP-<n>`. They come from before
  families, or were registered as temporary. «طبقه‌بندی محصول» on its page puts one in a family, in place and once.
- **`code` and `fullCode` may be `null`**: shown as «-».
- **A code is checked and sent only when it changed** (`changedTreeNodeCode`). `TMP-<n>` may not be typed, but must
  survive a rename. The create form has no code, since the server assigns it.
- **Two functions repeat a server rule to show its result beforehand**: `automaticProductName` and
  `temporaryProductName`. Change both sides.
- **A failed read of the MIs is not "none"**: the count is «نامشخص», never 0, and the MI filter is off. On a product's
  page a failed standard-BOM read likewise leaves the MIs, and a tab without its read has no count.

## The list and the tree

- **The list is derived in pure functions over complete reads** (`core/products/product-list.ts`). A chosen folder or
  filter value that is gone is dropped there (`liveBranch`, `liveFilters`); the store isn't rewritten.
- **`ProductListStore` is in root**, so the list is as it was after a visit to a product. It is a `linkedSignal` on the
  session token, so nobody inherits another person's search.
- **A reload keeps the page on screen**, with its open folders and focus: `firstLoad` is `status() === 'loading'`, not
  `isLoading()`, which is also true while re-reading.
- **A closed folder's children aren't in the DOM.** The tree is a flat `mat-tree`, so a test opens the folder first.
- **In RTL, ArrowLeft opens a folder** and ArrowRight closes it.
- **The stacking width, 75rem, is written twice**: `STACKED` in `products-page.ts`, and `products-page.scss`. It is where
  the open drawer would leave the table under its own 40rem stacking width.
- **What scrolls is the document or a box around the page**: ask `scrollerOf` (`page-scroll.ts`).
- **The tree sits inset by `--cablan-space-2`** on `.folders`, or its buttons' touch targets make the sheet scroll
  sideways on a phone. The trap is in [ui](../../ui/CLAUDE.md).
- **`.list-note` stays rendered while empty**, or what appears in it isn't announced.
- **After «تعریف محصول مشابه» on a product's page, navigate before offering the MI.** The shell moves focus on a
  navigation, and would take it out of the dialog.

## The product form

- **A classified product's family and values never change**: an edit shows them as facts, and another combination is a
  similar product.
- **`mode: 'classify'` starts from nothing**, automatic naming included: the old manual name is the one to lose. It saves
  as an edit does, through `CorrectionConfirmation`. `product-already-classified`, and for anyone but the System Admin
  `record-has-dependents`, go in the form's alert.
- **Trap: an `entity-not-found` while classifying may be the product or a chosen value.** Only `entityId` tells them apart
  (`isOutdatedChoice`).
- **A refusal by the API that is not a 400 on a field goes in the form's alert**, never under a field: a `mat-error` is
  no alert, so a refused save would look unanswered to whatever waits for the dialog to close or to alert. So does a
  save while no family is defined, which has no field to sit under.
- **Trap: a failed read of the temporary-registration switch is a `.dialog-notice`, not an alert.**
  `appRevealFormErrors` focuses the first alert, which must be the refused save's own.
- **The families wait for that read too.** Otherwise «روش ثبت» appears above them and shifts them under a click.
- **The way not chosen is `hidden` in the schema, not emptied**, so neither way loses what was typed.
- **The naming radios are bound by `[value]` and `(change)`, not `[formField]`**, so that a switch to manual can start
  from the automatic name. `name` is sent in manual naming only.
- **A value the new branch doesn't allow is dropped and named under its attribute**, in a `role="status"` that is always
  rendered.
- **The selects always float their labels.** At rest in a narrow column the label lies over the select's centre and
  takes the click. The list's filters do the same.
- **`product-in-use` is worded by `recordType`**: products under a folder for `ProductFolder`, else products with an MI.

## Markup that must not change

Browser tests outside this project find these by role, name and position.

- **Each `treeitem`'s `aria-label` is its folder's name, exactly.** Without it the name adds the code, the count and the
  buttons' names.
- The search is «جستجو در محصولات», a textbox (`type="text"`), not a searchbox.
- «نحوه نام‌گذاری» has a ZWNJ, and its options are «خودکار» and «دستی». «نام کامل» is an `<output>` in automatic naming
  and a text field in manual.
- An attribute's select is labelled by the attribute's name.
- A product's name is a link whose hit area is stretched over its row, under the row menu. Don't put a `(click)` on the
  `tr`.
- **An accordion header with several spans needs `&ngsp;` between them.** Angular drops the whitespace, and the MI code
  runs into the next word in the header's accessible name.
