# Manufacturing Instructions (`src/modules/manufacturing-instructions/`)

Two aggregates (ADR 0011, design `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`):

- **`ManufacturingInstruction`** (MI, «روش تولید») owns the **recipe**: its code, standard length (metres of
  cable per drum), product, and the components and materials it is made of.
- **`StandardBom`** («آنالیز استاندارد») **weighs** one MI's recipe. It holds no MI code, product or standard
  length of its own; every read takes them through its MI. It never moves to another MI.

An MI may have several standard BOMs, and a product several MIs. Nothing is versioned: an edit overwrites.

## «جاری» is not «فعال»

- **Current («جاری», `isCurrent`) is an MI's newest standard BOM still in existence.** The rule is
  `StandardBomRegistrationOrder`: by registration instant, then by `registration_sequence`, since two may share
  an instant. SQL that picks or sorts by it repeats that order (`created_at DESC, registration_sequence DESC`).
- **`active` («فعال») is the sales flag and nothing else.** Never use it for "current" in code, a read model or
  UI text. Registering a daily BOM doesn't check it: a deactivated standard BOM still takes new daily BOMs
  while it is current.

## Copies, not references

- **An MI copies the names it uses** (ADR 0004): `MiCompositionFactory` reads the product, components and
  materials from `products` through the `QueryBus` and clones ids and names. Only a System Admin's correction
  rewrites them. Nothing here registers a catalog entry: an unknown id is a 400.
- **The product is read under a lock.** `GetProductQuery(productId, true)` holds its row `FOR SHARE`, so a
  handler that takes a product runs in a `UnitOfWork`. `products` locks the same row `FOR UPDATE` before it asks
  what references it. Without both, an edited product could leave a stale copy that nothing corrects.
- **A standard BOM's lines are its MI's, exactly.** They are stored again with their weights, names and
  positions, and the propagators below keep them in step.
- **The order of components and materials is data**, stored as `position`. Prisma promises no order without an
  `orderBy`, so every new read of a composition must order by it.

## MI codes

`MiCode` turns Persian digits into English ones, so «۱۲۳۴» is a duplicate of «1234», and a lookup must build a
`MiCode` too. `boms` may not import it, so it passes a plain string and
`GetManufacturingInstructionByMiCodeQuery` normalises it. The handlers check uniqueness, and `save()` turns the
index's P2002 into the same 409, so a race is not a 500.

## Pinning and late pinning

A daily BOM (`boms`) is **pinned** to the standard BOM its comparisons read. **A pin never moves to a later
standard BOM.** It is set only by:

- **registration** and **re-sampling**: the MI's current standard BOM, or none;
- **an edit that names another MI**: that MI's current one, or none;
- **late pinning**: a daily BOM with none takes the **next** one registered for its MI, whatever its review
  status. `RegisterStandardBomHandler` does it through `StandardBomPinPropagator`, which `boms` implements, in
  the registration's transaction. It writes no event and no audit entry, and leaves `updated_at` alone.

**Every write that decides or depends on "current" locks the MI's row:**

| Who | Lock on the MI |
| --- | --- |
| registering, editing or deleting a standard BOM; editing or deleting an MI | `FOR UPDATE` (`getLocked`), before any check, until commit |
| `boms`: registering, re-sampling or re-pointing a daily BOM, or an order write naming an MI | `FOR SHARE` (`forShare = true`), in the unit of work that saves |

So whichever commits second sees the other. Leave one out, and a daily BOM can be pinned to a deleted standard
BOM, or to weights that change under it. A new write of this kind takes the same lock.

## Records in use

The mechanism is in `src/framework/application/dependents/CLAUDE.md`, and who may do what in
`docs/record-dependency-exceptions.md` (repo root). What is particular here:

**An MI** is in use once a standard BOM, an order or a daily BOM references it.

- `ManufacturingInstruction.classifyRevision()` says what an edit is: a reordering, a correction or a
  replacement. Both the lock and `revise()` go by that one answer.
- One request may combine every kind of correction; it leaves one audit entry.
- **Order of refusals.** A System Admin's confirmed edit resolves its product and composition first, so its 400s
  come before any 409. Anyone else's edit of an MI in use gets the 409 before its composition's own 400.
- **Each added line needs a weight for every standard BOM of the MI**, or the whole edit is the 400
  `standard-weight-required`. `AddedLineWeights` checks them before anything is written.
- **A line can't be replaced by one the same edit removes** (`mi-composition-duplicate-entry`): the daily BOMs
  keep removed lines, so they would hold it twice.
- `GET /manufacturing-instructions/:id/dependents` answers with the same entries as the 409, because the
  confirmation shows them.

**A standard BOM** is in use once a daily BOM is pinned to it. Orders don't lock it: they reference the MI.

- The System Admin may correct its weights, description and «فعال» without confirming. Nothing copies them, so
  nothing propagates: every comparison reads the current weights.
- **Another MI or another set of lines is never a correction**: it is the 409 for everyone, checked before the
  lines are validated. So `UpdateStandardBomDto.weights` must have no `@ArrayMinSize`: `weights: []` has to reach
  that check.

**The propagators here** write the MIs' and standard BOMs' own rows, with no event and no audit entry. A
standard BOM mirrors its MI, so a removed line is deleted from it, while `boms` keeps it on a daily BOM. The
MI's product name and code are written in raw SQL, so that its `updated_at` stays.

## What `boms` reads

`boms` asks two queries of this module, each through its own dependency-cruiser carve-out:
`GetManufacturingInstructionByMiCodeQuery` and `GetStandardBomDetailQuery`. **Changing either read model changes
`boms`.**

## Report and export

`StandardBomReportRepository` reads the tables for a projected shape and never loads an aggregate.

- Filters follow the reporting rule: absent is unfiltered, `[]` matches nothing. Prisma has no `in` for a
  boolean, so `activeStatuses` is translated by hand.
- `sortDir: 'desc'` is the ascending order **fully reversed**, ties included.
- The export takes the report's filters and default order, unpaginated and with the full composition. The controller
  shapes and writes the sheet, as `boms`' export does.

## Migrations

The carry-over to ADR 0011 (`…_manufacturing_instruction_carry_over`) stops with `RAISE EXCEPTION` before it
writes anything, naming the rows to fix by hand. Its own comment lists the cases.
`manufacturing-instruction-carry-over.int-spec.ts` replays the older migrations to test it, so **never edit a
migration that has run**.
