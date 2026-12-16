# Temporary product registration (issue #152)

Until the product classification (issue #149) is complete, people must still be able to register a
product whose family or values aren't defined yet. The System Admin switches «ثبت محصول موقت» on or
off for the whole system. While it is on, whoever may register a product can also register a
**temporary** one by its full name alone.

Gherkin, approved on the issue and copied unchanged:
`acceptance-tests/specs/bom-registration/registring-temporary-product.feature` (18 examples and
outlines). Nothing existing changes or is removed.

## What a temporary product is

Exactly what issue #149's carry-over made: no family, no values, manual naming, at the root, full name
ending in ` *`, code `TMP-<n>`. So `Product` with `classification() === null` is the model already, and
MIs, standard BOMs, orders, daily BOMs, reports, search, edit and delete need no change. No record
says "temporary" beyond that: old and new ones must behave alike.

## Approaches

1. **A setting owned by the products module, and a route of its own for registering** (chosen). The
   classified registration's contract stays as it is, and the switch is checked in one handler.
2. `POST /products` with an optional `familyId`. One route, but its body becomes two shapes in one, and
   a forgotten family would turn into a temporary product.
3. An environment toggle like `FINANCE_ENABLED`. It needs a restart and isn't the System Admin's, nor
   audited.

## Decisions

- **`TemporaryProductRegistration`**, a new singleton aggregate in `products`: `enabled` and the last
  number issued. Stored as one row with a fixed id; **no row means off, nothing issued**, which is also
  what the test stack's truncation leaves. Off after the upgrade, until the System Admin turns it on.
- **Numbers are never reused.** The next is one above the highest of: the `TMP-<n>` codes products and
  folders hold now, and the last number issued. The stored mark matters when the highest temporary product
  was deleted or given a two-digit code. The migration seeds it with the highest `TMP-<n>` in `product`,
  `product_folder` and the audit log's `code` lines, so numbers freed before this release count too.
  `TMP-B<n>` (issue #142) is not a `TMP-<n>`.
- **The star.** The typed name is trimmed, one trailing `*` and the space before it are dropped, and ` *`
  is added. «X», «X *» and «X*» all give «X *»; «X * *» stays (the carry-over made such names). A name that
  is empty without its star is a 400 on `name`.
- **Locking.** Registering and switching both take the exclusive structure lock before reading, as
  registering a product does (`RegisterProductHandler`). So no temporary product commits after a
  switch-off, and no number is given twice. A classified registration is unaffected: `TMP-<n>` holds none
  of `01`–`99` (`ProductTreePlacement.smallestFreeCode`).
- **HTTP.**
  - `GET /temporary-product-registration` → 200 `{ enabled }`, `PRODUCTION_ROLES`.
  - `PUT /temporary-product-registration` `{ enabled }` → 200 `{ enabled }`, System Admin only. Setting
    what it already is succeeds and records nothing.
  - `POST /temporary-products` `{ name }` → 201, the same product body as `POST /products`; System Admin,
    Management, Factory Manager. Refusals, in order: 400 `validation-error` on `name`; 409
    `temporary-product-registration-disabled` (new); 409 `product-full-name-taken` with the starred name.
- **Audit.** Two new events for the switch give entries of the new record type
  `TemporaryProductRegistration`, with the new action `Activated` or the existing `Deactivated`, and no
  change lines. Registering records the new event `TemporaryProductRegistered` instead of
  `ProductRegistered`: record type `Product`, new action `RegisteredTemporarily`, the same lines as
  `Registered`. The log then tells the two apart in its list, not only in an entry's details.
- **UI.**
  - The switch sits on `/product-classification`, the page whose incompleteness is why it exists, as a
    section only the System Admin sees. The Factory Manager reaches that page too and doesn't see it.
  - The new-product dialog asks «روش ثبت» first, only while the switch is on. The classified way is
    preselected, so today's flow keeps its clicks. The temporary way leaves «نام کامل» alone.
  - «تعریف محصول مشابه» opens the same dialog, so it follows the same rule. While on, a similar product
    of a starred one **may** be temporary (its name prefilled without the star), but the classified way
    stays preselected. The approval left this case (د) open; this adds a choice and changes no default.

## Checklist answers

- **Pinned screens:** no column or field is added to a list or export.
- **Where refusals show:** disabled and name taken in the dialog's `role="alert"`, as every product-tree
  refusal does; an empty name under «نام کامل»; a failed switch in the section's alert.
- **Preconditions:** stored `TMP-<n>` products come from the existing `testing/products/legacy-products`;
  the switch is set through its public route as یاشار. No new test endpoint.
- **Idempotency:** repeating a registration is a name clash, like any product.
- **Records in use (issue #94):** nothing references the setting, so no probe and no exception.

## Risks

Two writers of one number (the lock, and `product.full_code`'s unique as a backstop). A dialog left open
while the switch goes off: the server refuses, and the dialog says so and keeps what was typed.

Out of scope, as the issue says: classifying or migrating starred products.
