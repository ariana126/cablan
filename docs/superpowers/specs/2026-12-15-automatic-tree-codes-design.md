# Automatic codes in the product tree (issue #148)

Nobody types a code when adding a folder or product any more. The system gives each one the smallest
free two-digit code, `01`–`99`, among the folders **and** products under the same parent, so full
codes follow one pattern. Scenarios: the approved Gherkin in
`acceptance-tests/specs/bom-registration/product-tree.feature` (stakeholder approval: issue #148,
2026-12-09). This run covers the whole issue; only that feature file changed.

## Rules

1. **Assignment.** Registering a folder or product takes no code. It gets the smallest of `01`…`99`
   no sibling holds. Folders and products share the numbers; each parent, and the root, numbers on
   its own. A deleted node's code is free again.
2. **Capacity.** With all 99 codes taken under a parent, registering there or moving there is refused.
   Other parents are unaffected.
3. **Editing a code.** Only to a free two-digit code `01`–`99` under the same parent (Persian digits
   normalised). `5`, `100`, `00`, `ABC`, `tmp-3` and an empty code are refused. Who may edit, and the
   in-use rule with its System Admin correction, are unchanged.
4. **Moving.** A node moved to another parent takes the destination's smallest free code, and every
   full code below it and in every snapshot follows. "Moving" to the parent it already has changes
   nothing. A folder in use is still never moved.
5. **`tmp` codes.** At launch every existing folder and product — whatever its code, two-digit ones
   included — becomes `tmp-<n>`, `n` unique across the whole tree, folders and products together.
   `tmp` codes hold no number (neither for assignment nor for capacity), can't be typed, survive a
   rename, and are replaced by editing the code or moving the node.
6. **Display.** Under each parent, folders and products are listed **together by code**; `tmp-<n>`
   last, by `n`. (Approved assumption 6 on the issue.)

Names, full-name uniqueness, roles, deletion and search are unchanged.

## Approaches considered

- **Assign in the handler under the parent's lock (chosen).** `ProductTreeLock.lockParents` already
  serialises sibling writes, so the read of taken codes and the insert can't race; the per-table
  unique indexes stay as backstops.
- A counter per parent: cannot reuse freed codes without a free list. Rejected.
- Suggesting the code in the form: the client would race, and the rule would live in two places.
  Rejected.

## Contract decisions

- `POST /products` and `POST /product-folders` **lose `code`**; sending one is a 400 like any unknown
  property (`forbidNonWhitelisted`).
- `PATCH /products/:id` and `PATCH /product-folders/:id`: `code` becomes **optional — absent leaves it
  unchanged**. Present, it must be two digits `01`–`99` after trimming and digit normalisation, else
  400 `validation-error` on `code`. This is how a `tmp` node is renamed: its code isn't sent.
- `PATCH /products/:id` with a `folderId` that really moves the product: the destination assigns the
  code and a `code` in the same request is **ignored** (documented in the OpenAPI description).
- New problem: 409 **`product-tree-parent-full`**, extra member `folderId: string | null` (null = the
  root). Shown in the dialog's `role="alert"` banner, like the other placement refusals.
- Check order on a write: sibling name → (assign code / capacity, or sibling code) → full name. For a
  product in use, the dependents refusal may come after capacity, since the confirmed correction
  needs the new full code; no scenario pins that order.
- No new endpoint, aggregate, audit record type or action. A move's audit entry gains a line for the
  code when it changed, under the existing `code` key.

## Backend model

`TreeNodeCode` gets two ways in: `fromString` — what a person may set, two digits only — and a
lenient rehydration for stored codes (`tmp-<n>`, and in the test stack any legacy text). Choosing the
smallest free code is pure domain logic in `ProductTreePlacement`, which throws
`ProductTreeParentFull`. `ProductTree` reads the siblings; the four write handlers call it under the
parent lock they already take.

**Locks and constraints.** No new lock. Registration takes the structure lock shared, then the
parent lock, and reads siblings only after it. `(parent, code)` uniques are immediate, `full_code` is
deferred to commit; a folder move saves the folder with its new parent and code in one update.

**Migration.** One SQL `DO` block: number all folders and products, write codes in two passes (a
placeholder from the row id first, so an existing `tmp-1` can't collide), recompute
`product.full_code` down the tree, then rewrite `product_code` on `manufacturing_instruction`, `bom`
and `bom_order_mi_code` from their product. Names are untouched; the audit log is history and is not
rewritten. No event, no audit entry. It runs once; it is deliberately not idempotent, because at
launch a two-digit code is a legacy code too.

## Test doors (`NODE_ENV=test` only)

The carry-over scenarios, the `tmp` ones, and `exporting-bom.feature`'s pinned product code `CAT6-01`
need nodes no public route can create any more:

- `POST testing/products/legacy-products` — extended: `{ name, code?, folderId? }`, stored verbatim
  with its full name and full code. Without `code`, as today.
- `POST testing/products/legacy-folders` — new: `{ name, code, parentId? }`.
- `POST testing/products/tree-code-backfill` — new: runs the migration's own SQL file, so what is
  tested is what ships.

## UI scope

UI-voiced `When`s register folders and products, change codes and move nodes. Create dialogs show no
code field. Edit dialogs show it, send it only when changed, and validate two digits. The product edit
dialog, once its folder changed, replaces the code field with a note that the destination assigns the
code. The move dialog no longer asks for a code. The tree is sorted by rule 6.

## Deviations and notes

- The latest proposal lists no removals of its own because it restates the previous one in full. The
  removals listed there (free-text code rule, duplicate code at registration, the `TMP` carry-over
  rule) are applied, since they contradict the approved rules.
- The outline «نام و کد نمی توانند خالی باشند» keeps its approved title though only names are in it;
  an empty code is covered by the code-change outline.

## Risks

- Every suite fixture that registers a product or folder sent a code; all must stop.
- Fixtures wanting a specific two-digit code register, then `PATCH` the code — before anything
  references the node, and never onto a code a sibling was just assigned.
- On staging and production the launch migration gives every existing node a `tmp` code, as approved.
