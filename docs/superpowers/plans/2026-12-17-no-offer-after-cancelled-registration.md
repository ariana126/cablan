# No Offer After a Cancelled Registration Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Closing the new product or new MI form without saving asks nothing and leaves the page as it was.

**Architecture:** A bare `mat-dialog-close` closes a dialog with `''`, which two consumers take for a registered record. `ProductActions.register` and `registerMi` will accept only an object, and the dialogs' result types will name `''`. Five planned scenarios are then automated with the real dialogs.

**Tech Stack:** Angular 21, Angular Material 21, RxJS, Vitest; Cucumber with Serenity/JS and Playwright.

**Spec:** [design](../specs/2026-12-17-no-offer-after-cancelled-registration-design.md)

## Global Constraints

- The root `CLAUDE.md` assigns `frontend/` to the `frontend-engineer` agent and `acceptance-tests/` to the `qa-engineer` agent. Each reads its project's `CLAUDE.md` first.
- No change to the shared dialog head, to other dialogs, or to the offers' wording and permissions. No "discard changes?" question.
- Escape and the backdrop close with `undefined` and must keep working.
- After a successful registration the offers appear exactly as before.
- The scenarios' wording is agreed: remove their two tags and change nothing else in them.

## Review Focus

Each line is pinned by a test in Task 1.

- A cancel after choosing a folder and searching: both stay.
- «تعریف محصول مشابه» cancelled on a product's own page: the user stays on that page.
- The MI form cancelled after accepting a new product's MI offer: no standard BOM offer follows.
- Escape instead of «انصراف»: the same result.
- «تعریف روش تولید مشابه» cancelled from a row: no offer and no re-read.

---

### Task 1: Treat a cancelled form as nothing registered

**Files:**
- Modify: `frontend/src/app/features/products/product-form-dialog.ts` (`ProductFormDialogResult`, line 87)
- Modify: `frontend/src/app/features/products/product-actions.ts` (`register`)
- Modify: `frontend/src/app/features/manufacturing-instructions/mi-form-dialog.ts` (`MiFormDialogResult`, line 99)
- Modify: `frontend/src/app/features/manufacturing-instructions/mi-offers.ts` (`registerMi`)
- Modify: `frontend/CLAUDE.md` (the paragraph "A page may chain one feature's dialog into another's")
- Test: `products-page.spec.ts` and `product-profile-page.spec.ts` in `frontend/src/app/features/products/`
- Test: `frontend/src/app/features/manufacturing-instructions/manufacturing-instructions-page.spec.ts`

**Interfaces:**
- Consumes: the helpers already in each spec file (`openPage`, `answer`, `answerDialogs`, `button`, `chooseRowAction`, …).
- Produces: `ProductFormDialogResult = AppProduct | true | '' | undefined` and `MiFormDialogResult = AppManufacturingInstruction | true | '' | undefined`. The signatures of `register` and `registerMi` don't change.

- [ ] **Step 1: Write the failing tests**

In `products-page.spec.ts`, in `describe('writing')`:

```ts
// A bare `mat-dialog-close` closes with '', Escape and the backdrop with undefined.
it.each([
  ['«انصراف» or ×', ''],
  ['Escape', undefined],
])('stays as it was when the product form is closed with %s', async (_way, closedWith) => {
  const { fixture, root } = await openPage();
  await click(fixture, folderNode(root, 'شبکه'));
  await search(fixture, 'utp');
  const before = names(root);
  const open = answerDialogs(new Map([[ProductFormDialog, closedWith]]));
  button(root, 'محصول جدید')!.click();
  tick();

  expect(open.mock.calls.map(([dialog]) => dialog)).toEqual([ProductFormDialog]);
  await fixture.whenStable();
  expect(path(root)).toEqual(['تمام محصولات', 'شبکه']);
  expect(root.querySelector<HTMLInputElement>('app-table-search input')?.value).toBe('utp');
  expect(names(root)).toEqual(before);
});

it('offers no standard BOM when the new product’s MI form is cancelled', async () => {
  const { fixture, root } = await openPage();
  const open = answerDialogs(
    new Map<unknown, unknown>([
      [ProductFormDialog, registered],
      [OfferDialog, true],
      [MiFormDialog, ''],
    ]),
  );
  button(root, 'محصول جدید')!.click();
  answer({ products: [...PRODUCTS, registered] });
  await fixture.whenStable();

  expect(open.mock.calls.map(([dialog]) => dialog)).toEqual([
    ProductFormDialog,
    OfferDialog,
    MiFormDialog,
  ]);
});
```

In `product-profile-page.spec.ts`, in `describe('writing the product')`:

```ts
it('stays on the product when a similar one is cancelled', async () => {
  const { fixture, root } = await openPage();
  const open = answerDialogs(new Map([[ProductFormDialog, '']]));
  const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
  button(root, 'تعریف محصول مشابه')!.click();
  await fixture.whenStable();

  expect(navigate).not.toHaveBeenCalled();
  expect(open.mock.calls.map(([dialog]) => dialog)).toEqual([ProductFormDialog]);
});
```

In `manufacturing-instructions-page.spec.ts`, replace 'does not offer a standard BOM when the registration was cancelled' with:

```ts
// A bare `mat-dialog-close` closes with '', Escape and the backdrop with undefined.
it.each([
  ['«انصراف» or ×', ''],
  ['Escape', undefined],
])('does not offer a standard BOM when the form is closed with %s', async (_way, closedWith) => {
  const { root } = await openPage();
  const open = answerDialogs(new Map([[MiFormDialog, closedWith]]));

  buttonWithText(root, 'روش تولید جدید')?.click();
  tick();

  expect(open.mock.calls.map(([component]) => component)).toEqual([MiFormDialog]);
});

it('does not offer a standard BOM when a similar MI is cancelled', async () => {
  const { root } = await openPage();
  const open = answerDialogs(new Map([[MiFormDialog, '']]));

  chooseRowAction(root, 'MI-100', 'تعریف روش تولید مشابه');
  tick();

  expect(open.mock.calls.map(([component]) => component)).toEqual([MiFormDialog]);
});
```

Each file's `afterEach` runs `HttpTestingController.verify()`, so an unwanted re-read fails too.

- [ ] **Step 2: Run them and see them fail**

Run `make frontend/run-unit-tests` from the repository root.

Expected: every new test that closes with `''` FAILS, mostly with an extra `OfferDialog` in the opened dialogs. The two `Escape` cases pass already.

- [ ] **Step 3: Fix the two consumers and the types**

- Add `''` to both result types, as given under Interfaces. Their comments say that «انصراف» and × close with `''`, and Escape and the backdrop with `undefined`.
- `ProductActions.register`: the filter becomes `typeof result === 'object'`.
- `registerMi`: the `map` answers `result` when `typeof result === 'object'`, otherwise `undefined`.

- [ ] **Step 4: Run the tests and see them pass**

Run `make frontend/run-unit-tests`. Expected: all pass, including the existing offer, `reveal` and similar-product tests.

- [ ] **Step 5: Note it in `frontend/CLAUDE.md`**

At the end of the paragraph that closes with "(edit still closes with `true`).", add:

```markdown
A cancelled form registers nothing and offers nothing: a bare `mat-dialog-close` («انصراف», the
head's ×) closes with `''`, Escape and the backdrop with `undefined`, so a consumer tests for the
record itself (`typeof result === 'object'`), and a spec mocks a cancel with both.
```

- [ ] **Step 6: Commit**

```bash
git add frontend
git commit -m "fix(products): offer nothing after a cancelled product or MI form"
```

### Task 2: Automate the planned scenarios

**Files:**
- Modify: `acceptance-tests/specs/bom-registration/registring-product.feature`, `registring-mi.feature` (tags only)
- Delete: `acceptance-tests/step-definitions/bom-registration/no-offer-after-cancelled-registration.planned.steps.ts`
- Modify: `browsing-products.steps.ts`, `registring-product.steps.ts`, `registring-mi.steps.ts` in `acceptance-tests/step-definitions/bom-registration/`
- Modify: `product-details.ts`, `product-classification-records.ts`, `register-product.ts`, `similar-product.ts` in `acceptance-tests/screenplay/bom-registration/`
- Modify: `acceptance-tests/screenplay/ui/products-page.ts`

**Interfaces:**
- Consumes: the fixed behaviour of Task 1, and the existing `readAsTheSystemAdmin`, `performAsTheSystemAdmin`, `OpenNewMiForm`, `noteEveryMi`, `readFamilies`, `registerTheFamily`, `DEFAULT_FAMILY`.
- Produces:
  - `product-details.ts`: `noteTheProductIds(ids: string[]): void` and `theNotedProductIds(): string[] | undefined`
  - `register-product.ts`: `noteEveryProduct(): Promise<void>`
  - `product-classification-records.ts`: `EnsureAProductFamilyIsDefined(): Interaction`
  - `similar-product.ts`: `CloseTheProductForm(): Task`
  - `products-page.ts`: `ProductsPage.closeButton()`

- [ ] **Step 1: Remove the tags and the pending steps**

Find the five scenarios with `@task-no-offer-after-cancelled-registration`. Remove that tag and `@planned` from each, and delete the pending step file. The spec's "Scenarios" table replaces and removes nothing else.

- [ ] **Step 2: See which steps are missing**

Run `make acceptance-tests/check-steps`.

Expected: it fails with exactly two `undefined` steps: «فرم ثبت محصول را بدون ذخیره می بندد» and «مصطفی فرم ثبت روش تولید جدید را باز می کند».

- [ ] **Step 3: Make "no new product" checkable for a form that was only opened**

`EnsureNewProductWasNotRegistered` needs a remembered attempt, and `theAttempt()` throws without one.

- The noted ids are module state in `product-details.ts`. `forgetTheProductAttempt()`, which already runs before every scenario, clears them too.
- `noteEveryProduct()` reads `products` with `readAsTheSystemAdmin<ProductSummary[]>` and notes their ids, like `noteEveryMi()` does for MIs.
- `EnsureNewProductWasNotRegistered()` first looks at `theNotedProductIds()`. When ids were noted, it reads the products again the same way and ensures that the sorted ids are equal. Otherwise it does what it does today. Call `theAttempt()` only in that second case, and update the doc comment.

- [ ] **Step 4: Make sure that the form has a family to offer**

`OpenTheNewProductFormFromTheOpenPage` waits for the family select, which the form doesn't show while the system has no family, and this feature's background defines none.

- `EnsureAProductFamilyIsDefined()` registers `DEFAULT_FAMILY` only when `readFamilies` answers an empty list. `browsing-products.feature` defines its own family, so nothing is added there.
- In `browsing-products.steps.ts`, the step «{actor} فرم ثبت محصول جدید را باز می کند» becomes `async`: it awaits `performAsTheSystemAdmin(EnsureAProductFamilyIsDefined())`, then `noteEveryProduct()`, then does what it does today.

- [ ] **Step 5: Add the two missing steps**

- `ProductsPage.closeButton()`: the button with the exact name «بستن», `.of(openDialog())`, next to `cancelButton`.
- `CloseTheProductForm()`: the same as `CancelTheProductForm`, with `closeButton()`.
- In `registring-product.steps.ts`, next to the cancel step:

```ts
When('فرم ثبت محصول را بدون ذخیره می بندد', () =>
  actorInTheSpotlight().attemptsTo(CloseTheProductForm()),
);
```

- In `registring-mi.steps.ts`, in the section about the standard BOM offer. The MIs are noted first, because «روش تولید جدیدی ثبت نشده باشد» compares with them:

```ts
When(
  '{actor} فرم ثبت روش تولید جدید را باز می کند',
  async (actor: Actor) => {
    await noteEveryMi();
    return actor.attemptsTo(OpenNewMiForm());
  },
);
```

- [ ] **Step 6: Check the steps, types and style**

```bash
make acceptance-tests/check-steps
make acceptance-tests/typecheck
make fix-violations
```

Expected: no undefined or ambiguous step, no type error.

- [ ] **Step 7: Run the scenarios**

```bash
make run-acceptance-tests ACCEPTANCE_PATHS="specs/bom-registration"
```

Expected: the five scenarios pass, and so do the two examples of `browsing-products.feature` that open the product form. To prove that the scenarios catch the fault, undo the two one-line fixes of Task 1 locally and run the two feature files again: the five scenarios fail on the offer that appears. Then restore the fixes.

If `CABLAN_HEAVY_CHECKS_IN_CI` is set, this machine leaves the suite to CI: push the `wip/*` branch and use the CI run that the root `CLAUDE.md` describes. The check with the fixes undone may then be skipped; say so in the report.

- [ ] **Step 8: Run the guardrails**

Run `make run-guardrails` from the repository root. Expected: every check passes. The root `CLAUDE.md` ("Definition of done") says when a scoped CI run counts instead; `make acceptance-scope` prints the areas it must cover.

- [ ] **Step 9: Commit**

```bash
git add acceptance-tests
git commit -m "test(acceptance-tests): automate no offer after a cancelled registration"
```
