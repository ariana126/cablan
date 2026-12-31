# Daily BOMs and orders (`src/modules/boms/`)

A **daily BOM** («آنالیز روزانه», `Bom`) records the weights measured for one MI («روش تولید») on a work order.
An **order** («سفارشات», `Order`) is a unique number with the MIs assigned to it. This module also owns the review of
a daily BOM, re-sampling, the report with its Excel export, and the daily dashboard.

Orders are here, not in a module of their own, because every order rule touches daily BOMs: counting, renumbering
or deleting them is a plain call in the same transaction. Capture, reporting and the dashboard are told apart by
file names, read ports and controllers, not by folders (ADR 0009 asks for folders; that hasn't happened).

Read `src/modules/manufacturing-instructions/CLAUDE.md` too before touching a pin or a composition.

## Cloned from the MI, pinned to a standard BOM

- **A composition is cloned, never made here.** `BomCompositionFactory` reads the MI by its code, refuses a pair of
  component and material the MI doesn't have, and copies ids and names with the caller's weights, **in the MI's
  order**. The order is data (`position`): every new read of a composition must `orderBy` it.
- **The MI code is a plain string here**: `boms` may not import `MiCode`. The query normalises its digits.
- **An edit clones from the MI code in the request**, not the stored one. So `miCode` is required whenever
  `components` is given: `UpdateBomDto` checks it with `@ValidateIf`, and `EditBomHandler` throws a plain `Error` for
  a caller that bypasses the DTO.
- **`MiClone` holds the copied report fields**: MI code, product name and full code, standard length. They change
  only by a re-pointing or a System Admin's correction. `registeredBy` is the name as it was, and never changes.
  `productCode` is `null` only for copies older than the product tree.
- **Names kept from before the MI**, because clients and audit entries carry them: the problem type
  `bom-standard-bom-not-found`, its member `standardBomMiCode`, and the field key `standardBomMiCode`.

**The pin** (`standard_bom_id`) is the standard BOM every comparison reads; `null` while the MI has none. When it is
set, and that it never moves to a later one, is in the MI module's file, "Pinning and late pinning". Here:

- **Registering, re-sampling and re-pointing read the MI `FOR SHARE` in the unit of work that saves.** Order writes
  do too (`ManufacturingInstructionLookup`).
- **Trap: an ordinary save never writes the pin** (`toUpdateInput`). A late pin may have set it since the daily BOM was
  loaded, and writing the loaded value would undo it. Only a re-pointing writes it.

**Each read of `manufacturing-instructions` has one file and one dependency-cruiser rule**: `BomCompositionFactory`,
`ManufacturingInstructionLookup` (what an order's codes name) and `StandardBomWeights` (every comparison).

**Two files read the `manufacturing_instruction` table directly**, against ADR 0004: `PrismaBomDashboardRepository` and
`PrismaBomsCorrectionPropagator`. A daily BOM stores its MI's id, not its product's, so its product is found there.
Dependency-cruiser can't see it. Don't add a third.

## Weights are per metre

Design: `docs/superpowers/specs/2026-12-01-sample-length-design.md`. A daily BOM is weighed on a sample, and
**stores the weight of one metre**: sample weight × 100 ÷ length in centimetres.

- **The same field means two things on the wire.** In a registration or a re-sample, `weight` is the *sample's*
  (`sampleWeight` in the command); in an edit it is *per metre*.
- **Correcting `sampleLength` alone rescales every measured weight.** Sent with `components`, those weights are final
  and nothing is rescaled again.
- **This arithmetic uses `decimal.js`, never floats** (`per-metre-weight.ts`): 1.005 g over 100 cm must be 1.01, and
  doubles give 1.00. Test with that case; most others come out right in floats too.
- Differences and scores are doubles, so they go through `roundWeight` before they reach the wire.
- `sampleLength` is `null` on daily BOMs older than the field, and they are edited as before.

**An unmeasured line has the weight `null`**: one a System Admin's correction added to the MI later. Every read must
expect it. It counts in no total or score, and the export leaves its standard weight out too, so it shows no deviation.
Only a line stored unmeasured may stay so in an edit (`material-weight-required`).

**A daily BOM may hold a line its MI no longer has**, since a removed line stays on it. An edit that keeps the MI may
keep the line (`buildEditedComposition`), and comparisons give it a standard weight of 0.

## Comparing with the standard

`StandardBomWeights` serves the dashboard, the preview after registration and the export, so their numbers agree.
Use it for any new comparison.

- It reads the pinned standard BOM's **current** weights, not those at registration, and never "the MI's current
  standard BOM".
- **Pinned to nothing, there is nothing to compare**: standard weight, difference and score are `null`, never 0, and
  no request fails on it.
- `difference` is absolute on the dashboard and the preview, but **signed** in the export's «اختلاف با استاندارد».

## Review and edits

`BomReview` holds status, reviewer and management note as one fact. Only a pending daily BOM is reviewed.

- **Edit, approve and reject go through `BomRepository.modify()`**, which locks the row before loading. A plain `get()`
  and `save()` would let an approval overwrite an edit.
- **An edit is effective when it has a change line.** Then it needs a reason, and sends a reviewed daily BOM back to
  pending: `BomEdited`, then `BomReturnedToPending`. An edit that changes nothing needs no reason and records nothing.
- **A reviewer's edit from the dashboard is a review edit; every other edit is a correction.** Review edits wait in
  `pending_review_changes` and become the management note on approval; corrections go to the edit details
  (`edit_history`). Neither ever enters the other. A non-reviewer who sends `dashboard` makes a correction, and isn't
  refused.
- **`BOM_REVIEWER_ROLES` is the one list** of who reviews, for the routes and for this distinction.
- A blank reason must reach the domain, which has its own problem types for it. So the DTOs only check its type.
- **A heading is rendered on every read, in Tehran time, and never stored.** The export's times are in the reader's
  zone (`timeZone`) instead.
- **Trap: `bom.updated_at` dates old review edits.** `pending_review_changes` written before edits had reasons is read
  as one edit made at `updated_at`. So nothing that isn't an edit may move it: propagators use raw SQL on `bom`.

## Re-sampling

A rejected daily BOM can be sampled again if it is the latest of its tracking number: a new, ordinary daily BOM of the
same order and MI, pinned to the standard BOM current **now**.

- **`resampling.policy.ts` is the one statement of the rule**, for the command and for the `resamplable` flag. Clients
  never work it out.
- **"Latest" is `created_at`, then `registration_sequence`**, since the test clock stands still. It is never stored:
  any other daily BOM's registration, edit or deletion can change it.
- Two re-samples at once can both pass. That is accepted: the second is an ordinary daily BOM that can be deleted.
- Re-samples made before `resampled_from_id` existed left no trace, so those sources aren't locked.

## Orders

Design: `docs/superpowers/specs/2026-11-05-order-management-design.md`.

- **A daily BOM holds its order's number, not its id**, and there is no foreign key. Whatever changes a number must
  rewrite the daily BOMs.
- **Every change to an existing order goes through `OrderRepository.modify()`**: a save rewrites all of its MI codes, so
  two at once would lose one.
- **The rules between an order and its daily BOMs are methods of `Order`** (`miCodeForDailyBom`, `assertHoldsMi`,
  `assertPermitsRepointing`); the handlers only load and delegate.
- **Re-pointing**: an edit may move a daily BOM to another MI of its order, of the same product by the *order's* copies.
  Moving to another order and another MI at once needs an order that holds both.
- **MIs are compared as a set.** The same MIs in another order are no change.
- What an edit leaves alone isn't checked, so a daily BOM older than orders can still be edited.

## Records in use

The mechanism is in `src/framework/application/dependents/CLAUDE.md`, and who may do what in
`docs/record-dependency-exceptions.md` (repo root). What is particular here:

**What references what.** A daily BOM references its MI, its pin, its components and materials, its order (by number)
and the daily BOM it re-samples. An order references its MIs, so an MI on an order is locked even with no daily BOM;
the MI's standard BOMs are not.

- **A re-sampled daily BOM can be neither edited nor deleted**, but it can still be reviewed or re-sampled.
- **Renumbering an order in use** resolves the typed MI codes first, so an unknown code is its 400 even then. The
  number's uniqueness is checked inside `write`, so a taken one changes nothing.
- **The System Admin's delete of an order deletes its daily BOMs directly**, past `DeleteBomHandler`'s guard, because a
  re-sampled one goes with its re-sample. Each records its own `BomDeleted`.
- `AddOrderMiCodeHandler` has no guard, on purpose.

**The propagators** write a daily BOM's copies and nothing else: weights, review, note and edit history stay, and a
reviewed one isn't returned to pending. Lines in `edit_history` keep the names they were written with. A daily BOM is
found by its MI's id, pinned or not.

## Reads

- **The report, the detail and the dashboard have read ports of their own** (`BomReportRepository`,
  `BomDashboardRepository`), which query a projected shape and never load an aggregate: filters, order and pages belong
  in the database. A new read of many daily BOMs does the same.
- **A filter left out is unfiltered; `[]` matches nothing.** Never default one to `[]`. Among the reviewers, `''` means
  "no reviewer".
- **A shift filter is resolved before the read port.** Each handler passes its filters through `ShiftWindowsResolver`,
  which asks framework's `ShiftCalendarReader` for the windows; the ports filter by `registeredInWindows` and ignore
  `shifts`, so a new read that skips the resolver is silently unfiltered.
- **The dashboard uses the report's own filters and `toWhereInput`**, so a change to the report's approval or shift
  filters changes it too. Its searches by order and tracking number are its own, and **don't turn Persian digits into
  English ones**, so «۶۰۰۱» doesn't find 6001.
- An unknown product on the dashboard is an empty list, not a 404.
- **The Reporter («گزارشگیر») writes nothing here and reads everything**: the reports exist for them. The QC inspector
  writes daily BOMs but reaches neither the dashboard nor the orders, only the lookup of an order by its number.
- **The server renders the export** (`bom-export-grid.ts`). Its two formats have different leading columns, and only
  `perBom` is laid out right to left. A new column moves those after it, and `bom-export-grid.spec.ts` counts positions.

## Stored rows and test data

- The digit migration rewrote every order number, tracking number and description here, since none was unique then.
  No row was left with Persian digits.
- `order_backfill` made orders for the daily BOMs older than them.
- `POST /testing/boms/legacy-daily-boms` registers a daily BOM as before orders and sample lengths: any order number,
  weights kept as sent. `RegisterLegacyBomHandler` is provided only by `BomsTestingModule`; keep it out of
  `BomsModule`.
