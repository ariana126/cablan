# Hierarchical and manual product naming — design

Issue #141. Approved Gherkin: `acceptance-tests/specs/bom-registration/product-tree.feature`
(the eight rules from «نام کامل محصولی که بر اساس مسیر نام گذاری می شود …» to «محصولاتی که پیش از
امکان نام گذاری دستی ثبت شده اند …») and `registring-product.feature`'s last rule (similar product
keeps the source's naming mode, which can be changed).

## Capability

Whoever defines a product picks how its full name is made. **Path naming** (`naming: 'path'`) is
today's rule: the names of the folders above it, joined by a space, then an optional closing phrase
(the product's own `name`), so `name` may now be empty, though not at the root (an empty full name).
**Manual naming** (`naming: 'manual'`): the full name is the `name` typed, whole. The product still
sits in its folder and its full code is still made from the path's codes.

## Scenarios

UI-voiced (the active `When`s drive the browser, per the suite's bom-registration door rule):
register without a closing phrase; register with a manual name; rename/move a folder with a manual
product below it; move the manual product; System Admin folder correction; change naming mode by
edit (path → manual, manual → path); System Admin naming change / manual-name correction with
confirmation; similar product opens with the manual name; similar product saved in path mode.
API (the «تلاش …» attempts, as the area does): no closing phrase at the root, manual name equal
to another product's full name, manual name equal to a sibling's name, naming change on a product
with a standard BOM. The carry-over example is API throughout.

## Decisions

- **A field on the existing `Product` aggregate**, not a new module: `ProductNaming`
  (`'path' | 'manual'`), a value object. `Product.locationAt(path, name, code, naming)` computes
  the full name: path → `[...path.names, name].filter(nonEmpty).join(' ')`; manual → `name`.
  `fullCode` is unchanged for both.
- `ProductName` becomes allowed empty **only for path naming**; register/relocate refuse an empty
  full name as `400 validation-error` on `name` (the existing «پیغام خطای خالی بودن نام» check), and
  an empty manual name likewise.
- `followLocation` (folder rename / re-code / move, and its System Admin correction) and a product
  move keep a manual product's `fullName`; only `fullCode` follows. `ProductFullNameChanged` is
  recorded only when something changed (unchanged logic).
- **Uniqueness unchanged**: the sibling namespace still compares the stored `name` (so a manual
  «legrand» beside a path «legrand» → 409 `product-tree-name-taken`), and the full-name unique
  still holds (`product-full-name-taken`). An empty `name` is skipped by the sibling-name check;
  the full-name unique covers two empty-phrase products in one folder. The DB unique
  `(folder_id, name)` must therefore exclude `name = ''` (partial index), or empty-phrase siblings
  would collide on name before the full-name check names the real reason.
- **A naming change is an edit of the name**: it changes the full name, so for a product in use it
  falls under the dependency rule (409 `record-has-dependents`) and under issue #110's System Admin
  name correction (`applyToRelatedRecords: true`), which already carries the new full name into
  every snapshot. No new exception.
- **Carry-over**: column `naming` `NOT NULL DEFAULT 'path'`; every existing row is path-named, full
  names untouched. A request without `naming` means `'path'` (old clients keep working).
- Read model gains `naming`. Audit: `ProductRenamed` gains `previousNaming` / `naming`, and the
  audit handler writes a `naming` change line («نام‌گذاری»: «بر اساس مسیر» / «دستی») when it differs.

## HTTP

`POST products` and `PATCH products/:id`: optional `naming: 'path' | 'manual'` (default `'path'`
on POST; on PATCH, absent = keep current). `name` is still required as a string but may be `''`
when the resulting naming is `'path'`. `GET products` items (and the POST response): `naming`.

## UI

The product form (register, edit, similar) gets a radio group «نحوه نام‌گذاری» with «بر اساس مسیر»
(default) and «دستی». Path mode: the text field is labelled «عبارت تکمیلی» (optional); manual mode:
«نام کامل» (required). A live preview, an `<output>` labelled «نام کامل محصول», shows the full
name the save will store (folder names of the chosen «پوشه» + phrase, or the manual name). The tree
labels a product by `name`, or by `fullName` when `name` is empty. A similar product opens with the
source's naming and name.

## Risks

- Renaming the product form's «نام» field breaks every browser product registration in the suite;
  QA updates the one page-object locator (path mode's «عبارت تکمیلی» is the default).
- Suite paths name a product as «folder › … › own name»; for a manual product the path's joined
  names are not its full name, so path lookups must match folder + own name, not `fullName`.
