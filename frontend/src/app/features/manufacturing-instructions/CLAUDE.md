# Manufacturing instructions (MI) and standard BOMs

For `core/manufacturing-instructions/`, `core/standard-boms/` and the features `manufacturing-instructions` and
`standard-boms`. The product side is in [products](../products/CLAUDE.md), daily BOMs in [boms](../boms/CLAUDE.md).

Designs in `docs/superpowers/specs/`: `2026-12-07-manufacturing-information-design.md`,
`2026-12-08-system-admin-full-mi-correction-design.md`, `2026-12-20-unify-mi-naming-design.md`. Decision: ADR 0011.

What the UI calls an MI is a rule for every screen: "Naming the MI" in the [project file](../../../../CLAUDE.md).

## Rules

- **The MI is the recipe.** A product has no composition. Standard BOMs, orders and daily BOMs refer to an MI,
  and a product may have several.
- **A standard BOM's composition is its MI's, read-only**: only the weights are typed. Its MI never changes, so
  an edit doesn't send `manufacturingInstructionId`, and a similar standard BOM is always for its source's MI.
- **«جاری» is not «فعال».** «جاری» is the MI's newest standard BOM, and nobody sets it.
- **A standard BOM may be missing.** A daily BOM registered before its MI had one has `standardBomId: null`
  until the MI's next standard BOM is registered, which pins it. Until then it is «بدون آنالیز استاندارد»: say it
  in words. Its standard weights and differences are `null`, which is neither zero nor "not loaded".
- **«تعریف … مشابه» is a pre-filled registration, never an edit**, so no in-use lock applies to it. Its rows carry
  no `openedId`.

## Correcting an MI in use

Any writer of MIs may reorder the components, without a confirmation. The rest is the System Admin's alone: they may
correct everything, the product and the composition included, in one save. What each correction does to other
records is in `docs/record-dependency-exceptions.md`.

- **A row is told apart by `openedId`**, the id it opened with: kept, a replacement (`replaces…Id`), or added. A
  line no row carries any more is a removal, even if the same material was then added back.
- **Every added line needs a standard weight on every standard BOM of the MI, inactive ones too.** The form asks
  for them (`StandardWeightsDialog`) before the correction confirmation; declining stops the save.
- **The confirmation says what the correction touches** (`correctionImpactSentence`). An order that a listed daily
  BOM already names is left out of the orders part.
- **Focus returns to «کد MI», not the product picker**, whose list opens on focus and would cover the refusal.

## The chain product → MI → standard BOM

Registering one offers the next (`mi-offers.ts`, and `ProductActions` for the first step).

- **A form closes with the record it registered**, for the offer to use.
- **Trap: a cancel is `''` or `undefined`.** A bare `mat-dialog-close` closes with `''`; Escape and the backdrop with
  `undefined`. Test for the record itself, and mock both in a spec.

## Markup that must not change

Browser tests outside this project find these by role, name and position.

- `StandardWeightsDialog`: its title «وزن استاندارد مواد اولیه تازه», and each field's label, exactly «وزن استاندارد
  {material} جز {component} آنالیز استاندارد {registeredAt}», the time on Tehran's clock. The unit «گرم» is a
  `matTextSuffix`, outside the label. The input is `type="text"`: a number input drops Persian digits.
- The row menu «عملیات بیشتر برای {miCode}», and the move buttons «انتقال {name} به بالا» and «انتقال {name} به
  پایین».
- The form's own refusals (an MI with no component, for one) are an alert outside the scrolling content, so that
  focusing a new row can't scroll them away.
