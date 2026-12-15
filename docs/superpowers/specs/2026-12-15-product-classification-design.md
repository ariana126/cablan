# Attribute-based product classification (issue #149)

The System Admin and the Factory Manager define product families, attributes and the values allowed
in each branch. A product is registered by choosing a family and one allowed value for every
attribute; the system builds its folders, its code and (unless typed by hand) its name.

Scenarios: the Gherkin approved on the issue (2026-12-15), verbatim in
`acceptance-tests/specs/bom-registration/product-classification.feature`, plus one rule each in
`product-tree.feature` and `registring-product.feature`. This run designs the **whole issue**; the
runs for the other two files reuse this design. Active-voice `وقتی` steps are UI-voiced, so the UI is
built. Attribute-based reports are out of scope (stakeholder, answer 7).

## The model

- **`ProductAttribute`** (aggregate): a unique name and its values, each an entity with an id and a
  name unique within the attribute. One attribute serves any number of families, so «0.52» of «مقطع
  هادی» is one value everywhere. Renaming it renames it in every family.
- **`ProductFamily`** (aggregate): a unique name, its attributes in **tree order**, the same ones in
  **name order**, and the **allowed values**. For each attribute: a default list («همه شاخه‌ها»), and
  optionally a list of its own for one exact branch (the values chosen for every attribute before
  it), which replaces the default there. Each listed value carries `showInName`.
- **`Product`**: `familyId` and one value id per attribute, stored relationally
  (`product_attribute_value`: product, attribute, value; indexed by attribute and value). Future
  reports can therefore filter and group by any attributes in any order, whatever the tree depth.
  Family and values never change after registration. An **unclassified** product has neither: it is a
  carried-over one, at the root, always manually named.
- **Folders are a projection of the products.** Family folder → one folder per value, in tree order;
  the product sits in the last. A folder exists exactly while a product is below it: registering
  creates what is missing, deleting the last product prunes what is left empty (its code is free
  again). Nobody registers, renames, moves or deletes a folder. Only a folder's **code** is edited,
  by the System Admin, under issue #148's rules.

Approaches considered: **store the whole allowed tree as nodes** (every level multiplies the rows,
and adding one size means rebuilding its sub-branches by hand: rejected); **conditions on any earlier
attribute** (ambiguous when two match: rejected); **a default plus exact-branch overrides** (chosen:
it is how the approved scenarios speak, «در همه شاخه‌ها» / «در شاخه …», and a new value inherits the
levels below it). Creating every folder up front was rejected too: thousands of empty folders against
99 codes per parent.

## Rules

1. **Full name.** Automatic: the family's name, then the values whose `showInName` is true in the
   product's branch, in name order, joined by a space. No closing phrase. Manual: the typed name.
   `naming` is `'automatic' | 'manual'` (was `'path' | 'manual'`).
2. **Registering** needs a value for every attribute, each allowed in its branch, checked in tree
   order: the first attribute that is missing or not allowed is the refusal. Manual naming changes
   neither this nor the place.
3. **Codes** are issue #148's, given per folder created and per product.
4. **A structure change that touches products** (family or value renamed, `showInName`, name order,
   tree order, attribute added) is planned first, then refused or applied as a whole, in this order:
   a. an affected product has an MI and the caller isn't the System Admin → 409
      `record-has-dependents`; b. two products would share a full name → 409
      `product-full-names-clash` naming them all; c. not `confirmed` → 409
      `product-classification-change-unconfirmed` listing every affected product, before and after;
   d. applied, and for products with an MI carried into every snapshot through the existing `Product`
   correction propagators. *Affected* means its full name, full code or folder path changes. A change
   affecting no product is applied at once. An own-name clash (value, family, attribute), then a
   full parent, is checked after b.
5. **Tree order.** The allowed combinations stay the same: the new lists are computed from the old
   combinations. A merged value is shown in the name if it was shown in any branch it came from.
   Product codes stay; folders below the family are rebuilt and coded anew, the family's keeps its
   code. A family with branch lists is reordered only while
   every branch is complete (409 `product-family-structure-incomplete`): an unfinished branch has no
   combination to keep, so it would be lost or inherit another's values. The computation is capped at 200,000 combinations (409
   `product-family-structure-too-large`).
6. **Adding an attribute** to a family with products needs an allowed value for every product, else
   409 `product-family-attribute-values-missing` naming them. It comes last in name order.
7. **Removing** an attribute from a family with products, a value (from a branch or altogether) that a
   product uses there, a family with products, or an attribute a family uses: 409
   `record-has-dependents`. Renaming an attribute touches no product and is free.
8. **Roles.** Structure writes: System Admin and Factory Manager. Reads: `PRODUCTION_ROLES`.
   Registering, editing and deleting products: as today.
9. **Carry-over migration.** Every existing product goes to the root, manually named
   `«full name» *`, coded `TMP-<n>` (registration order); MI, daily BOM and order snapshots follow;
   all folders are deleted. No event, no audit entry, no `updated_at`. It keeps ids, so every
   relation survives, and starred products work in MIs, orders and daily BOMs as before. The System
   Admin then moves each MI to the new product (issue #147's correction) and deletes the starred one.

## Locks and constraints

Anything that creates or prunes folders or rewrites names (product registration and deletion, every
structure write, a folder's code) takes the structure lock **exclusive**, before reading. A product
edit keeps the shared lock plus its parent's. Affected product rows are locked (`lockForEdit`) before
asking what references them, as `EditProductFolderHandler` does. Folder sibling uniques are checked
per row, so a rebuild must not meet the old folders' names and codes: either defer them to commit or
clear the old ones first.

## Where refusals show

Every refusal is in the dialog's or section's `role="alert"` banner, except `validation-error` on a
name, which is the field's. `product-classification-change-unconfirmed` is not shown as an error: it
opens the confirmation listing the affected products.

## Audit

New record types `ProductFamily` («خانواده محصول») and `ProductAttribute` («ویژگی محصول»), with
registered / edited / deleted entries whose lines say what changed. Products renamed by a structure
change record `ProductFullNameChanged`. Folders created or pruned by the system leave no entry.

## Scenarios reconciled with #148

The approval came from a version without issue #148, whose scenarios create, move and delete folders
by hand. Those contradict the approved rules, so they were removed; the ones whose rule still stands
(codes, the 99 limit, code edits and corrections, search, display, manual naming, temporary codes)
were restaged with families and automatic folders. #148's `tmp-` carry-over is replaced by the
approved `TMP-` one. Two examples the proposal dropped in full are gone as well: a folder holding both
folders and products, and names repeated among siblings.

Deviations and notes:
- The issue text gives structure management to the System Admin only; answers 2 and 6 and the
  approved scenarios add the Factory Manager. The scenarios win.
- The approved background logs nobody in, though Mostafa and Kamrani act: the steps log them in.
- In «افزودن ویژگی با مقدار برای همه محصولات» the products keep their names, so «حلقه» is added
  with `showInName: false`.

## Pinned screens

The products table's and reports' columns are unchanged. `role-based-home-page.feature` pins menu
items per role by presence; the new item «طبقه‌بندی محصولات» goes into «اطلاعات پایه» after
«محصولات», for the two roles only. `exporting-bom.feature` pins the product code `CAT6-01`, which only
the test door can store.

## Risks

Every suite fixture registers a product; all change. The reorder and the carry-over rewrite many rows
at once. On staging and production the launch empties the folder tree, as approved.
