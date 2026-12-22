# Pro-forma page: the delivery schedule above the settlement terms — design

Date: 2026-12-22 · Slug: `proforma-deliveries-above-terms` · Plan:
[the implementation plan](../plans/2026-12-22-proforma-deliveries-above-terms.md)

## Intent and why

On a pro-forma's page (`/finance/proformas/:reference`, `ProformaPage`) the finance staff work top to
bottom. In practice they first set the **delivery schedule** («برنامه تحویل») and then arrange the
**settlement terms** («شرایط تسویه») according to it. Today the page shows «شرایط تسویه» first and
«برنامه تحویل» under it, which runs against that order of work. The stakeholder asked to swap the
two sections.

## What changes

The order of the page's sections becomes:

1. «مشخصات و وضعیت» (facts panel, unchanged)
2. «هشدارها» (only when there are flags, unchanged)
3. **«برنامه تحویل»** — its data sheet with «ویرایش برنامه تحویل», moved up
4. **«شرایط تسویه»** — its data sheet with «ویرایش شرایط تسویه», moved down
5. «تعهدات», 6. «فاکتورها», 7. «سابقه تغییرات» (unchanged)

This holds at every width: on a phone the sections are stacked in DOM order, so moving the markup is
enough.

## Goals, non-goals, anti-goals

- **Goal:** «برنامه تحویل» comes directly before «شرایط تسویه» in both visual and reading/focus order.
- **Non-goals:** no change to either section's content, columns, empty-state wording, buttons, the
  dialogs they open, permissions (`editable()` — awaiting or approved), the API, the backend, or any
  business rule. No Gherkin changes: no scenario pins the order of the sections (the acceptance suite
  finds each region and table by its accessible name).
- **Anti-goals:** reordering with CSS `order` or grid placement — that would part visual order from
  DOM, reading and focus order (the frontend's stated rule for stacked tables applies equally here);
  touching the other sections.

## Constraints

- The pro-forma page's markup is a contract with the acceptance suite by role and accessible name;
  names stay exactly as they are, only the position of two `app-data-sheet` blocks changes.
- Frontend work follows `frontend/CLAUDE.md` and the `cablan-design-system` skill; no style changes
  are needed (both sections already use `app-data-sheet` and the page's `.stack` gap).
- The unit spec `proforma-page.spec.ts` already pins the list of `h2`s in order («places «شرایط
  تسویه», «برنامه تحویل» and «تعهدات» after the warnings and before the history»); it must be
  updated to the new order and will drive the change test-first.

## Approaches

1. **Move the «برنامه تحویل» `<app-data-sheet>` block above the «شرایط تسویه» block in the
   template (chosen).** One cut-and-paste in `proforma-page.ts`; DOM, visual, screen-reader and Tab
   order all agree; no CSS. Trade-off: none worth naming.
2. **Reorder visually with CSS (`order` on a flex column).** No template move, but visual order would
   differ from reading and focus order — an accessibility defect and against the frontend's rules.
   Rejected.
3. **Merge the two into one tabbed or combined section.** Larger change than asked, alters what users
   see and the acceptance contract. Rejected: out of scope.

## Technical decisions

- **Template move, not CSS** — keeps DOM order = visual order = focus order (see Approaches).
- **Test-first via the existing order assertion** — change the expected `h2` list in
  `proforma-page.spec.ts` to put «برنامه تحویل» before «شرایط تسویه», see it fail, then move the
  block. Rename the test so its title states the new order.
- **Update the documentation that states the order** — the class doc comment of `ProformaPage`
  (area 2 paragraph lists «شرایط تسویه» then «برنامه تحویل») and the "Area 2, settlement terms"
  bullet in `frontend/CLAUDE.md`, so neither describes the old order.
- **No acceptance-test change.** The finance area is the acceptance-scope floor for
  `frontend/src/app/features/finance/**`; running it confirms nothing that locates by name broke.

## Decided by the technical person

None.

## Left to the builder

Nothing of substance; exact wording of the renamed unit test and of the doc-comment edit.

## How to check

Open a pro-forma on a phone and on a desktop: «برنامه تحویل» appears first, then «شرایط تسویه», and
both «ویرایش برنامه تحویل» and «ویرایش شرایط تسویه» work as before (offered only while awaiting or
approved).
