# Pro-forma page: delivery schedule above settlement terms — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On `/finance/proformas/:reference`, show the «برنامه تحویل» section directly above the
«شرایط تسویه» section, changing nothing else.

**Architecture:** A template-only change in `ProformaPage`: move the «برنامه تحویل»
`<app-data-sheet>` block above the «شرایط تسویه» block, so DOM, visual, reading and focus order
agree. No CSS, no API, no backend, no Gherkin.

**Tech Stack:** Angular 21 (standalone, zoneless, inline template), Angular Material 21, Vitest on
jsdom.

**Spec:** `docs/superpowers/specs/2026-12-22-proforma-deliveries-above-terms-design.md`

## Global Constraints

- The only file of product code that changes is `frontend/src/app/features/finance/proforma-page.ts`.
- Order of the page's `h2`s afterwards, with flags present: «مشخصات و وضعیت», «هشدارها», «برنامه
  تحویل», «شرایط تسویه», «تعهدات», «فاکتورها», «سابقه تغییرات».
- Reorder in the template only — never with CSS `order`/grid placement.
- Every accessible name, heading, table `aria-label`, button text, empty-state sentence and the
  `editable()` gating stay exactly as they are.
- Per the root `CLAUDE.md`, the orchestrating session delegates `frontend/` work to the
  `frontend-engineer` sub-agent, which reads `frontend/CLAUDE.md` itself; the orchestrator confirms
  `make run-guardrails` (or a green full / scoped CI run per the root "Definition of done") before
  calling the task done. Acceptance-scope floor for this change: `finance`.

## Review Focus

1. A pro-forma **without flags** — «برنامه تحویل» must still come right after «مشخصات و وضعیت»
   (no «هشدارها» between). Pinned by a test in Task 1.
2. A pro-forma that is **void or closed** — neither edit button appears, in either moved section
   (already covered by the existing test «offers both edits while awaiting or approved, and neither
   once void or closed»; it must stay green unchanged).
3. **Empty sections** — «برنامه تحویل ثبت نشده است.» and «شرایط تسویه ثبت نشده است.» still show in
   their own sections (existing tests «says no delivery is scheduled…» and «says no terms are
   recorded…» stay green unchanged).
4. **Keyboard order** — Tab reaches «ویرایش برنامه تحویل» before «ویرایش شرایط تسویه»; follows
   from DOM order, asserted in Task 1.
5. **Phone width** — stacked layout follows DOM order; check at 375px by eye (Task 1, Step 6).

---

### Task 1: Move «برنامه تحویل» above «شرایط تسویه»

**Files:**
- Modify: `frontend/src/app/features/finance/proforma-page.ts` (template; class doc comment)
- Test: `frontend/src/app/features/finance/proforma-page.spec.ts`
- Modify: `frontend/CLAUDE.md` (the "Area 2, settlement terms" bullet under `## Finance`)

**Interfaces:**
- Consumes: the spec's existing helpers `loaded`, `text`, `buttonNamed`, and the fixtures `SETTLED`
  and `PROFORMA` in `proforma-page.spec.ts`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Change the existing order test to the new order**

In `describe('settlement terms, deliveries and obligations')`, replace the test «places «شرایط
تسویه», «برنامه تحویل» and «تعهدات» after the warnings and before the history» with:

```ts
it('places «برنامه تحویل» before «شرایط تسویه», both after the warnings and before «تعهدات»', async () => {
  const { root } = await loaded(SETTLED);

  expect([...root.querySelectorAll('h2')].map(text)).toEqual([
    'مشخصات و وضعیت',
    'هشدارها',
    'برنامه تحویل',
    'شرایط تسویه',
    'تعهدات',
    'فاکتورها',
    'سابقه تغییرات',
  ]);
});
```

- [ ] **Step 2: Add the no-flags and focus-order tests beside it**

```ts
it('puts «برنامه تحویل» right after the facts when nothing needs follow-up', async () => {
  const { root } = await loaded({ ...SETTLED, flags: [] });

  expect([...root.querySelectorAll('h2')].map(text).slice(0, 3)).toEqual([
    'مشخصات و وضعیت',
    'برنامه تحویل',
    'شرایط تسویه',
  ]);
});

it('reaches «ویرایش برنامه تحویل» before «ویرایش شرایط تسویه» in document order', async () => {
  const { root } = await loaded(SETTLED);
  const deliveries = buttonNamed(root, 'ویرایش برنامه تحویل');
  const terms = buttonNamed(root, 'ویرایش شرایط تسویه');

  expect(deliveries).toBeDefined();
  expect(terms).toBeDefined();
  expect(deliveries!.compareDocumentPosition(terms!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
```

`SETTLED` is editable (the «offers both edits…» test uses it for that case), so both buttons show.
If `buttonNamed` misses because of the icon's text, find the buttons the way the existing «opens
«ویرایش شرایط تسویه»…» test does.

- [ ] **Step 3: Run the spec and see the new tests fail**

Run (from `frontend/`): `docker compose run --rm app npm test -- --include src/app/features/finance/proforma-page.spec.ts`
Expected: the order test and the focus-order test FAIL («شرایط تسویه» found before «برنامه
تحویل»); the no-flags test fails the same way; everything else passes.

- [ ] **Step 4: Move the block in the template**

In `ProformaPage`'s template, cut the whole `<app-data-sheet heading="برنامه تحویل"> … </app-data-sheet>`
block and paste it immediately before `<app-data-sheet class="settlement-terms" heading="شرایط تسویه">`.
Change nothing inside either block. In the class doc comment's area 2 paragraph, list «برنامه تحویل»
before «شرایط تسویه» (and the edit buttons/dialogs in the same order), keeping its wording otherwise.

- [ ] **Step 5: Run the spec and see it pass**

Run: `docker compose run --rm app npm test -- --include src/app/features/finance/proforma-page.spec.ts`
Expected: PASS, every test in the file.

- [ ] **Step 6: Look at it at 375px and at desktop width**

With the dev stack up (`make up`; finance on, in-memory sales data), open a pro-forma at 375px and
at ~1280px: «برنامه تحویل» with «ویرایش برنامه تحویل» is above «شرایط تسویه» with «ویرایش شرایط
تسویه»; both dialogs open as before.

- [ ] **Step 7: Update `frontend/CLAUDE.md`**

In the "Area 2, settlement terms" bullet, list the data sheets as «برنامه تحویل», «شرایط تسویه»
(its `<dl>` and table), «تعهدات», and add: "«برنامه تحویل» comes before «شرایط تسویه» (2026-12-22
design `docs/superpowers/specs/2026-12-22-proforma-deliveries-above-terms-design.md`): deliveries
are set first, terms follow from them." Keep the rest of the bullet.

- [ ] **Step 8: Run the frontend's checks**

Run from the repo root: `make format`, `make lint`, `make lint-styles`, `make run-unit-tests`.
Expected: all exit 0 (`make fix-format` first if formatting fails).

- [ ] **Step 9: Commit**

```bash
git add -- frontend/src/app/features/finance/proforma-page.ts frontend/src/app/features/finance/proforma-page.spec.ts frontend/CLAUDE.md
git commit -m "feat(finance): the delivery schedule comes before the settlement terms on a pro-forma" -- frontend/src/app/features/finance/proforma-page.ts frontend/src/app/features/finance/proforma-page.spec.ts frontend/CLAUDE.md
```

### Definition of done

- `make run-guardrails` green, or a green CI run as the root `CLAUDE.md` allows: a full run, or a
  scoped run whose `areas` cover the floor `make acceptance-scope` prints (`finance`), listed with
  the run's link in the final report and the `feat` commit body.
