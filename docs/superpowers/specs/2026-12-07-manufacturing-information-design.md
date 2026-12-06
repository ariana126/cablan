# Manufacturing Information (MI, «روش تولید») — design

## Intent

A product's name is unique, but one product is made in several variations, each from its own
components and raw materials. Today the composition lives on the **product**, and the MI — the
recipe of one variation — exists only implicitly, as three fields of a standard BOM (product, MI
code, standard length). That model is wrong for the domain: it cannot say "product P has two
recipes", and it couples QC's measuring standard to basic production information.

This change makes the MI an explicit record:

- **MI (روش تولید)** — basic information: one product, a unique MI code, a standard length, and
  the composition (components and their materials, in order). It is the recipe. Other teams'
  modules (build steps, factory labels, …) will read it later.
- **Standard BOM (آنالیز استاندارد)** — sits *under* an MI and says how to measure what that
  recipe makes: a standard weight per material of the MI, a description, and the sales flag
  «فعال». It is QC's record.
- **Product** — keeps its name, code and place in the product tree; no composition any more.

Flow before: `product ← standard BOM ← order ← daily BOM`.
Flow after: `MI ← standard BOM`, `MI ← order ← daily BOM`, and each daily BOM pinned to one
standard BOM.

The data in the system is real: users have been working with MIs all along, just in the wrong
shape. The migration turns every existing standard BOM into an MI; nothing the users entered is
lost except the composition of products that never had a standard BOM (a product without a
standard BOM is a product without an MI).

## Ubiquitous language

| Term | Meaning |
|---|---|
| **MI / روش تولید** | The recipe of one product variation: product, MI code («کد MI»), standard length («متراژ استاندارد»), composition. |
| **Standard BOM / آنالیز استاندارد** | A measuring standard for an MI: a standard weight for every material line of the MI. An MI has any number of them. |
| **Current standard BOM / آنالیز استاندارد جاری** | The MI's most recently registered standard BOM still in existence. What a new daily BOM is pinned to. Nobody switches it; registering makes the new one current. |
| **«فعال» (active)** | A sales flag on a standard BOM: "this is the standard manufacturing is making now", so sales can price it. Unchanged by this work, unrelated to "current". Never use «فعال» for "current". |
| **Pinned standard BOM** | The standard BOM a daily BOM is compared against, fixed for the daily BOM's life. |
| **Daily BOM without a standard / آنالیز روزانه بدون آنالیز استاندارد** | A daily BOM whose MI had no standard BOM when it was registered. |

## Goals

1. An MI record with its own page, under «اطلاعات پایه», **above** «محصولات».
2. Products lose their composition; MIs own it.
3. Standard BOMs refer to an MI; an MI may have several; the latest registered is the current one;
   older ones stay, attached to their MI.
4. Orders list MIs (not standard BOMs). Daily BOMs are registered for an order and one of its
   MIs, clone the MI's composition, and are pinned to the MI's current standard BOM.
5. A daily BOM can be registered for an MI that has no standard BOM yet.
6. Everything that refers to an MI code today refers to the MI record instead.
7. Existing data is migrated into the new shape.
8. Registration offers: after a product → offer to register its MI; after an MI → offer to
   register its standard BOM.

## Non-goals

- No change to the standard-BOM page's UX beyond what the new model forces (choosing an MI
  instead of a product, losing the MI code / standard length / composition-structure fields,
  marking the current one). The standard BOM stays QC's page.
- No build steps, labels or other MI content beyond what standard BOMs held.
- No change to the «فعال» flag's meaning or behaviour.
- No access-control (dynamic roles) work.

## Anti-goals

- A past QC judgement must never change after the fact: registering a new standard BOM never
  changes what an existing daily BOM is compared against.
- «فعال» and "current" must never be conflated, in code, UI or Gherkin.
- No data the users entered disappears in the migration, other than composition no standard BOM
  ever measured (products without a standard BOM, and unused lines of products with one), which
  the product owner accepted.

## Decisions (made with the product owner)

### Comparison: pinned standard BOM (option 1)

A daily BOM keeps a reference to the standard BOM that was current for its MI at registration.
The dashboard, the post-registration preview, the reports and the per-BOM export compare against
**that** standard BOM's weights. Registering a newer standard BOM changes nothing about older daily
BOMs. This is the reason old standard BOMs are kept.

### Daily BOMs without a standard (option 2)

Registering a daily BOM for an MI with no standard BOM is allowed — one of the gains of this
change. Such a daily BOM is shown as «بدون آنالیز استاندارد» wherever a comparison would appear
(no score, no standard weight, no difference; `-` in exports).

**Late pinning (approved):** a daily BOM without a standard is pinned to the **next** standard
BOM registered for its MI, whenever that is, in the registration's transaction — including when
an earlier standard BOM of the MI was deleted before it. Already-reviewed (approved/rejected)
daily BOMs are pinned too: their review status is untouched, they only gain a comparison they
never had. A daily BOM that has a pin is never re-pinned by a later standard BOM.

Accepted consequence: a standard BOM that late-pins anything is in use at once, so from then on
only the System Admin's correction (weights, description, «فعال») can fix it.

### Standard BOM lifecycle

- Registering a standard BOM for an MI makes it the MI's current one; the previous one stays,
  attached, and keeps every daily BOM pinned to it.
- Edit and delete work as today: a standard BOM a daily BOM is pinned to is in use — locked
  (issue #94), except the System Admin's correction of its weights, description and «فعال»
  (issue #126). Orders no longer reference standard BOMs, so a standard BOM with no pinned daily
  BOM is freely editable and deletable, current or not.
- Deleting the current standard BOM makes the next most recently registered one current again.
- A standard BOM's MI never changes on edit.
- A standard BOM gives a weight for **every** material line of its MI (the composition is the
  MI's; the standard BOM's lines are keyed by the MI's `(componentId, materialId)` pairs).

### The dependency rule for MIs

An MI is in use when a standard BOM, an order or a daily BOM refers to it. In use → neither
edited nor deleted (409 `record-has-dependents`, kinds `standard-bom`, `order`, `daily-bom`),
except the System Admin exceptions below. An MI refers to its product (so a product with an MI
is in use, as a product with a standard BOM is today) and to components and materials (so those
are in use while an MI's composition holds them).

### System Admin exceptions (approved by the product owner)

The exceptions that existed because the composition lived on the product move to the MI:

| Today | After |
|---|---|
| Correct a product in use: add components/materials or replace one, confirmed with `applyToRelatedRecords` (#136) | The same correction **on the MI**: each standard BOM of the MI supplies a positive weight for every added line (`standard-weight-required` otherwise); existing daily BOMs get the added lines unmeasured (`null`); replacements keep weights, reviews and history. Never removing a line. |
| Reordering a product's components carries into its standard BOMs and daily BOMs (#122) | Reordering **the MI's** components carries the same way. |
| Correct a standard BOM in use: standard length (#126) | The standard length is corrected **on the MI** (confirmed with `applyToRelatedRecords`), carried into its daily BOMs' snapshots. |
| Correct a standard BOM in use: weights, description, «فعال» (#126) | Unchanged, on the standard BOM, saved without confirmation. |
| Correct a product's name/code or move a product in use; switch naming mode (#110, product tree, #141) | Unchanged; the new full name and code are also carried into its MIs' snapshots (and onward, as today, into daily BOMs and orders). |

Locked for everyone, the System Admin included: an MI's code, an MI's product, and removing a
line from an MI's composition. Everyone else gets the 409.

### Approaches considered

1. **MI as a new aggregate in `manufacturing-instructions`, beside the standard BOM (chosen).**
   Matches ADR 0009's `boms → manufacturing-instructions → products` direction and its intent
   that MI be its own module other teams read; standard BOMs sit next to their MI, as the domain
   has them. Cost: the composition references `products`' components/materials across a module
   boundary, needing DependentsProbes and a narrow query crossing (as standard BOMs already do).
2. **MI inside `products`, standard BOMs alone in `manufacturing-instructions`.** Keeps the
   composition next to the catalog it references, but makes `products` the dumping ground ADR
   0009 warned of and leaves the MI outside the module named for it.

Also weighed: comparing daily BOMs against whichever standard BOM is current *now* (rejected —
it rewrites past QC judgements and makes old standard BOMs pointless) and refusing daily BOMs for
an MI without a standard BOM (rejected — registering before the standard exists is one of the
gains the product owner wants).

### Where it lives (option 1)

In the backend module `manufacturing-instructions`, which ADR 0009 created for MIs:

- What the module calls `ManufacturingInstruction` today is the standard BOM. It is renamed back
  to **`StandardBom`** (aggregate, repository, commands, queries, Prisma models), and the real
  **`ManufacturingInstruction`** aggregate is added beside it. The module's CLAUDE.md section
  "Names that still say standard BOM" is retired: names now say what they mean.
- `ManufacturingInstruction` holds `productId` plus snapshots of the product's full name and full
  code, `miCode`, `standardLength`, and the ordered composition (component id + name, material id
  + name — the same clone-by-id convention, ADR 0004). Its composition is read from `products`'
  component and material catalog through a narrow `QueryBus` crossing, as standard BOMs read
  products today.
- `StandardBom` references its MI by id (a real foreign key: same module). Its lines are
  `(componentId, materialId, weight)` keyed by the MI's pairs, plus description and `active`.
  No MI code, standard length or product of its own — read through the MI.
- `products` loses product composition entirely (aggregate, DTOs, tables after the migration,
  the composition-order and composition-change propagator ports' product side, composition
  editing UI). It keeps materials, components, folders and products.
- `boms` → `manufacturing-instructions` → `products` stays the dependency direction. Orders hold
  MI ids with snapshots (MI code, product id/name/code); daily BOMs hold the MI id, its MI code,
  product name/code and standard length as snapshots, the composition clone, and the pinned
  standard BOM id (nullable).
- ADR 0009 gets an amendment note (MI and standard BOM are distinct; both live in this module),
  and a new ADR records the MI model (it settles ADR 0009's open "how MI revisions work":
  an MI is not revised — a different recipe is a different MI; measuring standards are versioned
  as successive standard BOMs).

### Rollout

One release: one migration, one cut-over of the screens. No halfway state with composition in
two places.

## Migration

One idempotent carry-over (raw SQL `DO` block, the repo's usual shape), after a schema migration
that adds the new tables/columns:

1. For every `standard_bom`: insert a `manufacturing_instruction` with the same product id,
   product name/code snapshots, MI code and standard length, and copy its composition (component
   and material ids, names, positions) from the **standard BOM's own composition** — the recipe
   that was actually measured, which may be a subset of the product's current composition.
2. Point the `standard_bom` at that MI; its lines keep their weights.
3. Orders: each `bom_order_mi_code` row points at the MI of the standard BOM it pointed at.
4. Daily BOMs: set each `bom`'s MI from its `standard_bom_id`; that `standard_bom_id` becomes the
   pin (every existing daily BOM was registered against exactly that standard BOM).
5. Drop the moved columns from `standard_bom` (`mi_code`, `standard_length`, `product_*`) and drop
   `product_component`/`product_material`. Products without a standard BOM lose their
   composition — accepted by the product owner.
6. The «فعال» flag of every standard BOM is kept as is.

Since MI codes are unique per standard BOM today, the mapping is 1:1 and every migrated MI has
exactly one standard BOM, which is its current one.

Edge cases (decided):

- **A daily BOM whose standard BOM was deleted** (possible before issue #94): it is attached to the
  MI that now carries its MI code (compared after digit normalisation) and pinned to that MI's
  standard BOM — exactly the comparison it gets today, which looks the standard BOM up by MI code.
  If no standard BOM carries that code, the migration **stops** (raises, rolling back) and names
  those daily BOMs for a by-hand fix. So `bom`'s MI reference can be `NOT NULL`.
- **Product composition lines no standard BOM used** are dropped with the product composition —
  accepted by the product owner: they were never part of a measured recipe. (This refines the
  anti-goal: the loss covers products without a standard BOM *and* unused lines of products with
  one.)
- **MI codes equal only after Persian/English digit normalisation** (the known trap in
  `manufacturing-instructions/CLAUDE.md`): the migration **stops** and names them for a by-hand fix
  *(my call)*. Check staging and production for such rows before the release.

## Behaviour by area

### MI page («روش تولید», `/manufacturing-instructions`)

- Menu: under «اطلاعات پایه», directly above «محصولات».
- Read: the production roles (`PRODUCTION_ROLES`); write: System Admin, Management, Factory
  Manager — the roles that write products and standard BOMs today *(my call)*.
- A table of MIs: MI code, product full name, product code, standard length; search; row
  actions: edit, delete, details, «تعریف روش تولید مشابه» (create similar — the product's
  create-similar moves here, since that is where composition now lives), and «تعریف آنالیز
  استاندارد» for that MI.
- Register/edit dialog: product (picked from the product tree), MI code, standard length, and the
  composition editor that the product form has today (moved, with its ordering and by-name
  resolution of registered components/materials).
- After registering an MI: offer «آیا می‌خواهید برای این روش تولید آنالیز استاندارد تعریف کنید؟»;
  yes opens the standard-BOM form with that MI locked; no / Escape / cancel just close.
- MI code unique, Persian digits normalised (moves from standard BOM:
  `mi-code-already-exists`).

### Products page

- The product form loses its composition section; the product details dialog loses «اجزا» and
  shows the product's MIs (MI code, standard length) instead *(my call)*.
- After registering a product, the offer becomes «… آیا می‌خواهید برای این محصول روش تولید تعریف
  کنید؟», opening the MI form with the product locked (replaces issue #128's standard-BOM offer).
- «تعریف محصول مشابه» copies name/folder data only (no composition to copy).

### Standard BOM page («آنالیز استاندارد»)

- Register: choose an MI (instead of a product); the composition is the MI's, shown read-only,
  with a weight per material; description; «فعال». No MI code, product or standard length
  inputs — they are shown from the MI.
- The list/report keeps its columns (MI code, product, standard length come from the MI) and adds
  the registration date and a «جاری» marker so several standard BOMs of one MI can be told apart
  *(my call — the minimum the new model forces)*. Filters by MI code, product, component and
  «فعال» keep working.
- «تعریف آنالیز مشابه» opens the form for the **source's MI** (locked), prefilled with its weights,
  description and «فعال»; saving registers a new standard BOM for that MI, which becomes its current
  one — the convenient way to register a newer measuring standard *(my call)*.
- The report detail endpoint is keyed by standard BOM id, not MI code (an MI code no longer
  names one standard BOM).
- Exports: unchanged in shape; MI code/product/standard length from the MI, plus the «جاری»
  column *(my call)*.

### Orders

An order lists MIs (picked by MI code, as now). Invariants unchanged in form: at least one, no MI
twice. An MI with no standard BOM can be put on an order. The order-in-use rules and the System
Admin's renumbering/delete exceptions are unchanged.

### Daily BOMs

- Register: order + one of its MIs (`miCodeForDailyBom` as today); composition cloned from the
  MI; pinned to the MI's current standard BOM, or none.
- Edit re-pointing to another MI of the order (same product, as today): the daily BOM is
  re-pinned to the new MI's current standard BOM, or none *(my call — it is a re-registration
  against another recipe)*.
- Re-sampling: the new daily BOM keeps the source's order and MI and is pinned to the MI's
  current standard BOM at re-sampling time *(my call — "pinned at registration" applies to every
  registration)*.
- Dashboard: each daily BOM scored against its pinned standard BOM's weights; one without a
  standard shows «بدون آنالیز استاندارد» and no score, sorted after scored ones. Grouping by
  product resolves the product through the MI.
- Post-registration preview, report, both exports: standard weights / «اختلاف با استاندارد» from
  the pinned standard BOM; `-` without one.
- The daily-BOM form itself is unchanged for the user (order, then MI code).

### Audit log

A new record type for the MI («روش تولید»): registered / edited / deleted, with composition change
lines like a product's today. Standard BOM entries keep record type `StandardBom`. The migration
writes no audit entries. Late pinning writes none either (it is not a user's edit of the daily
BOM).

### Gherkin

Written next (BDD in Action conventions, `# language: fa`), for approval before planning:

- New `bom-registration/registring-mi.feature`: register/edit/delete MI, MI-code uniqueness and
  digits, composition rules moved from the product feature (at least one component, at least one
  material, order, registered components/materials only), create similar, offer after
  registering, the "can't edit or delete while used" rule, the System Admin exceptions moved from
  products and standard BOMs.
- Changed: `registring-product.feature` (no composition; offer → MI), `registring-standard-bom.feature`
  (MI instead of product; several per MI; current; delete current → previous current; offer
  from MI), `registring-order.feature`, `registring-bom.feature` (MI without standard; pinning;
  late pinning), `bom-dashboard.feature`, `resampling-bom.feature`, reporting/exporting features
  (pinned comparison, «جاری», no-standard rows), `product-tree.feature` /
  `brand-in-product-name.feature` where they assert composition, `viewing-audit-log.feature`.

## Constraints

- Issue #94's rule and the exceptions table above; DependentsProbes and CorrectionPropagators for
  every new reference and snapshot (root CLAUDE.md).
- ADR 0004 snapshots; ADR 0007 transactional audit; module isolation and narrow carve-outs
  checked by dependency-cruiser.
- Persian, RTL UI; Angular Material + design-system tokens; accessible names (acceptance locators).
- The migration must be safe on staging's and production's real data and idempotent.

## Left to the builder

- Exact HTTP shapes for `/manufacturing-instructions` and the changed `/standard-boms`, `/orders`,
  `/boms` bodies; problem-type names beyond those named here.
- Table and column names (`manufacturing_instruction*`, `standard_bom.manufacturing_instruction_id`,
  `bom.manufacturing_instruction_id`, `bom_order_mi_code.manufacturing_instruction_id`); whether
  to rename `bom.standard_bom_mi_code` → `mi_code`.
- The fate of the test-stack legacy fixtures (`legacy-standard-boms`, `legacy-daily-boms`,
  `order-backfill`) and of the brand carry-over's acceptance scenarios
  (`brand-in-product-name.feature`, which still speaks of product compositions) once the standard
  BOM no longer has a product of its own: retire what no longer describes reachable data, keep what
  does.
- Slicing the implementation into reviewable steps inside the one release.
