# Finance amount digit grouping Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every Rial amount field in «مالی» shows its digits grouped in threes, in Persian digits
(`۱۲۵٬۰۰۰٬۰۰۰`), while the person types, and opens grouped.

**Architecture:** A pure function `groupDigits` plus an attribute directive `RialAmountInput`
(`input[appRialAmount]`) in `frontend/src/app/ui/rial-amount-input/`, put on the five finance
dialogs' amount inputs. Opening values are formatted in the dialogs' models with
`formatPersianNumber`. Parsing, the API and the Gherkin are untouched.

**Tech Stack:** Angular 21 (zoneless, signal forms `[formField]`), Angular Material `matInput`,
Vitest on jsdom via `@angular/build:unit-test`, Docker Compose.

**Spec:** [the design](../specs/2026-12-22-finance-amount-digit-grouping-design.md) — read it first.

## Global Constraints

- Frontend only. Per the root `CLAUDE.md`, the orchestrator dispatches the `frontend-engineer`
  sub-agent for everything under `frontend/`; it reads `frontend/CLAUDE.md` first. No backend, API
  contract, acceptance-tests or Gherkin change.
- Separator is `٬` (U+066C), digits Persian (`۰`–`۹`) — exactly what `formatPersianNumber`
  (`core/i18n/persian-numerals.ts`) produces.
- Fields that group: `AccountAmountDialog`'s amount; `AccountSettleDialog`'s row amounts;
  `ProformaConversionDialog`'s «مبلغ (ریال)» and «کاهش (ریال)»; `ProformaTermsDialog`'s amount only
  while `amountKind === 'fixed'`. Never «درصد», «تعداد روز», delivery numbers or anything else.
- Labels, `aria-label`s, `type="text"`, `inputmode="numeric"` and `autocomplete` stay as they are —
  the acceptance suite locates these fields by name.
- Text that is not all digits once separators are removed is left exactly as typed (today's
  validation messages must still appear).
- `parseRialAmount`, `rialAmountError` and `wholeNumber` are not changed.
- Specs: import `describe`/`it`/`expect` from `vitest`; zoneless — act, `await fixture.whenStable()`,
  assert; never `fixture.detectChanges()`.
- Run one spec file: `cd frontend && docker compose run --rm app npx ng test --include='<path>'`
  (paths relative to `frontend/`).

## Review Focus

1. **Backspace right after a separator** (`۱٬|۰۰۰`): must delete `۱`, giving `۰۰۰`, not appear to
   do nothing — Task 2's `beforeinput` test.
2. **Pasting a Latin, comma-grouped amount** (`1,250,000` via one `input` event, as Playwright's
   `fill` does): must become `۱٬۲۵۰٬۰۰۰` and the model must hold that text — Task 2.
3. **Non-numeric text** (`12.5`, `-5`, `دوازده`): must stay as typed so «مبلغ را با رقم و بدون
   اعشار بنویسید.» still shows — Task 1 and Task 3 (`AccountAmountDialog`).
4. **Switching a terms row from «درصد» to fixed with `50` already typed**: the field shows `۵۰` and
   stays ungrouped while «درصد»; a fixed `1000` becomes `۱٬۰۰۰` — Task 4.
5. **Leading zeros / very long digit strings** (`007`, 20 digits): kept digit-for-digit, never
   rounded through `Number` — Task 1.

---

### Task 1: `groupDigits`, the pure function

**Files:**
- Create: `frontend/src/app/ui/rial-amount-input/grouped-digits.ts`
- Test: `frontend/src/app/ui/rial-amount-input/grouped-digits.spec.ts`

**Interfaces:**
- Consumes: `toLatinDigits`, `toPersianDigits`, `formatPersianNumber` from
  `core/i18n/persian-numerals.ts`.
- Produces: `export interface GroupedDigits { readonly text: string; readonly caret: number }` and
  `export function groupDigits(text: string, caret: number): GroupedDigits`.

- [ ] **Step 1: Write the failing tests** (`describe('groupDigits')`):

```ts
it('groups Latin digits in threes, in Persian', () =>
  expect(groupDigits('125000000', 9)).toEqual({ text: '۱۲۵٬۰۰۰٬۰۰۰', caret: 11 }));
it('regroups Persian, Arabic-Indic and already grouped input', () => {
  expect(groupDigits('۱۲۵۰۰۰۰', 7).text).toBe('۱٬۲۵۰٬۰۰۰');
  expect(groupDigits('١٢٣٤', 4).text).toBe('۱٬۲۳۴');
  expect(groupDigits('1,250,000', 9).text).toBe('۱٬۲۵۰٬۰۰۰');
  expect(groupDigits('1 250 000', 9).text).toBe('۱٬۲۵۰٬۰۰۰');
});
it('agrees with formatPersianNumber for whole numbers', () => {
  for (const n of [0, 7, 999, 1000, 7000000, 125000000, 1234567890123]) {
    expect(groupDigits(String(n), 0).text).toBe(formatPersianNumber(n));
  }
});
it('keeps the caret after the same number of digits', () => {
  // '۱۲۳۴|۵' (caret after 4 digits) → '۱۲٬۳۴|۵'
  expect(groupDigits('۱۲۳۴۵', 4)).toEqual({ text: '۱۲٬۳۴۵', caret: 5 });
  // caret after 2 digits (the separator doesn't count) stays after 2 digits
  expect(groupDigits('۱٬۲۳۴', 3)).toEqual({ text: '۱٬۲۳۴', caret: 3 });
  expect(groupDigits('۱۲۳۴', 0)).toEqual({ text: '۱٬۲۳۴', caret: 0 });
});
it('leaves non-numeric text and its caret as typed', () => {
  for (const text of ['12.5', '-5', 'دوازده', '۱۲a']) {
    expect(groupDigits(text, 2)).toEqual({ text, caret: 2 });
  }
});
it('returns empty for empty or separators only', () => {
  expect(groupDigits('', 0)).toEqual({ text: '', caret: 0 });
  expect(groupDigits(' ٬ ', 2)).toEqual({ text: '', caret: 0 });
});
it('keeps leading zeros and long numbers digit for digit', () => {
  expect(groupDigits('007', 3).text).toBe('۰۰۷');
  expect(groupDigits('12345678901234567890', 20).text).toBe('۱۲٬۳۴۵٬۶۷۸٬۹۰۱٬۲۳۴٬۵۶۷٬۸۹۰');
});
```

- [ ] **Step 2: Run it** — `npx ng test --include='src/app/ui/rial-amount-input/grouped-digits.spec.ts'`.
  Expected: FAIL, module not found.

- [ ] **Step 3: Implement `groupDigits`.** Strip `/[,٬\s]/g`, then `toLatinDigits`; if the rest
  fails `/^\d*$/` return `{ text, caret }` unchanged. Otherwise group the digit string from the
  right in threes joined by `'٬'`, `toPersianDigits` it. Caret: count characters matching
  `/[0-9۰-۹٠-٩]/` in `text.slice(0, caret)` = k; new caret = index just after the k-th digit of the
  output (0 when k = 0). No `Number()` round-trip. A short doc comment says why it agrees with
  `formatPersianNumber` and why non-numeric text is left alone.

- [ ] **Step 4: Run it again.** Expected: PASS.

- [ ] **Step 5: Commit** — `git add frontend/src/app/ui/rial-amount-input/grouped-digits*.ts && git commit -m "feat(finance): group a typed Rial amount's digits"`.

### Task 2: the `RialAmountInput` directive

**Files:**
- Create: `frontend/src/app/ui/rial-amount-input/rial-amount-input.ts`
- Test: `frontend/src/app/ui/rial-amount-input/rial-amount-input.spec.ts`

**Interfaces:**
- Consumes: `groupDigits` (Task 1).
- Produces: `@Directive({ selector: 'input[appRialAmount]' }) export class RialAmountInput` with
  `readonly enabled = input(true, { alias: 'appRialAmount', transform: booleanAttribute })`.
  Used as a bare attribute `appRialAmount`, or `[appRialAmount]="boolean"`.

- [ ] **Step 1: Write the failing tests.** Host test component: a signal form over
  `signal({ amount: '' })` and
  `<input type="text" inputmode="numeric" [appRialAmount]="on()" [formField]="f.amount" />`
  (`on = signal(true)`). Helper `type(input, value, caret)`: set `value`, `setSelectionRange(caret,
  caret)`, dispatch `new Event('input', { bubbles: true })`, `await fixture.whenStable()`.

```ts
it('groups what is typed and stores the grouped text in the model', async () => {
  await type(input, '125000000', 9);
  expect(input.value).toBe('۱۲۵٬۰۰۰٬۰۰۰');
  expect(model().amount).toBe('۱۲۵٬۰۰۰٬۰۰۰');
});
it('groups a pasted Latin, comma-grouped amount', async () => {
  await type(input, '1,250,000', 9);
  expect(input.value).toBe('۱٬۲۵۰٬۰۰۰');
  expect(model().amount).toBe('۱٬۲۵۰٬۰۰۰');
});
it('keeps the caret among the digits', async () => {
  input.focus();
  await type(input, '۱۲۳۴۵', 4);
  expect(input.selectionStart).toBe(5);
});
it('leaves non-numeric text as typed', async () => {
  await type(input, '12.5', 4);
  expect(input.value).toBe('12.5');
  expect(model().amount).toBe('12.5');
});
it('Backspace right after a separator deletes the digit before it', () => {
  input.value = '۱٬۰۰۰'; input.focus(); input.setSelectionRange(2, 2);
  input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentBackward', cancelable: true }));
  expect(input.selectionStart).toBe(1);
});
it('Delete right before a separator deletes the digit after it', () => {
  input.value = '۱٬۰۰۰'; input.focus(); input.setSelectionRange(1, 1);
  input.dispatchEvent(new InputEvent('beforeinput', { inputType: 'deleteContentForward', cancelable: true }));
  expect(input.selectionStart).toBe(2);
});
it('does nothing while switched off, and groups the text once switched on', async () => {
  on.set(false); await fixture.whenStable();
  await type(input, '1000', 4);
  expect(input.value).toBe('1000');
  on.set(true); await fixture.whenStable();
  expect(input.value).toBe('۱٬۰۰۰');
  expect(model().amount).toBe('۱٬۰۰۰');
});
it('does not group while an IME composes', async () => {
  input.value = '1000';
  input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
  await fixture.whenStable();
  expect(input.value).toBe('1000');
});
```

- [ ] **Step 2: Run it.** Expected: FAIL, `RialAmountInput` not found.

- [ ] **Step 3: Implement the directive.**
  - Host listener `input`: return if `!enabled()` or `(event as InputEvent).isComposing`; call a
    private `regroup()`.
  - `regroup()`: `groupDigits(el.value, el.selectionStart ?? el.value.length)`; if `text ===
    el.value` return (this is what ends the re-dispatch, no flag needed); set `el.value`, dispatch
    `new Event('input', { bubbles: true })` so `[formField]` stores the grouped text, then — only
    when `document.activeElement === el` — `el.setSelectionRange(caret, caret)`.
  - Host listener `beforeinput`: if enabled and the selection is collapsed at `p`:
    `deleteContentBackward` with `el.value[p - 1] === '٬'` → `setSelectionRange(p - 1, p - 1)`;
    `deleteContentForward` with `el.value[p] === '٬'` → `setSelectionRange(p + 1, p + 1)`. Never
    `preventDefault`.
  - An `effect` on `enabled()`: when it becomes `true` after being `false`, `regroup()` (inside
    `untracked`). Not on the first run — opening values come from the model (Task 3/4).
  - Doc comment: what it does, why it re-dispatches `input`, and that labels and names are not
    touched.

- [ ] **Step 4: Run it again.** Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(finance): RialAmountInput groups an amount field as it is typed" -- frontend/src/app/ui/rial-amount-input/`.

### Task 3: the customer-account dialogs

**Files:**
- Modify: `frontend/src/app/features/finance/account-amount-dialog.ts` (import `RialAmountInput`,
  `appRialAmount` on the amount input, model's opening `amount` =
  `formatPersianNumber(this.data.initialAmount)`; update the class doc's sentence on the amount
  field)
- Modify: `frontend/src/app/features/finance/account-settle-dialog.ts` (import, `appRialAmount` on
  each row's input)
- Test: `frontend/src/app/features/finance/customer-account-dialogs.spec.ts`

**Interfaces:**
- Consumes: `RialAmountInput` (Task 2); `formatPersianNumber`.

- [ ] **Step 1: Update and add failing tests** in `customer-account-dialogs.spec.ts`:
  - The existing expectation at line ~250 becomes
    `expect((field('مبلغ (ریال)') as HTMLInputElement).value).toBe('۷٬۰۰۰٬۰۰۰');`.
  - `it('groups the amount as it is typed and sends the same amount')`: in «انتقال … به اعتبار»
    type `125000000` (the type helper of Task 2's spec), expect the field `'۱۲۵٬۰۰۰٬۰۰۰'`, submit,
    expect the request body's amount `125000000`.
  - `it('still says a decimal amount is wrong')`: type `12.5`, submit, expect the field's
    `mat-error` «مبلغ را با رقم و بدون اعشار بنویسید.».
  - Settle dialog: `it('groups an allocation row as it is typed')`: type `7000000` into «مبلغ
    <title> پیش‌فاکتور <n>» of the spec's fixture row, expect `'۷٬۰۰۰٬۰۰۰'` and the live «جمع
    (ریال)» showing `۷٬۰۰۰٬۰۰۰`; submit sends `7000000`.
  - Opening credit: «اعتبار اولیه (ريال)» opens with the fixture's current credit grouped.

- [ ] **Step 2: Run** `--include='src/app/features/finance/customer-account-dialogs.spec.ts'`.
  Expected: the new and updated expectations FAIL.

- [ ] **Step 3: Make the template and model changes listed under Files.**

- [ ] **Step 4: Run again.** Expected: PASS. Also run
  `--include='src/app/features/finance/customer-account-page.spec.ts'` — PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(finance): customer-account amounts group as typed" -- frontend/src/app/features/finance/`.

### Task 4: the pro-forma dialogs (conversion and settlement terms)

**Files:**
- Modify: `frontend/src/app/features/finance/conversion-form.ts` (`amountText` =
  `formatPersianNumber(amount)`)
- Modify: `frontend/src/app/features/finance/proforma-conversion-dialog.ts` (import,
  `appRialAmount` on «مبلغ (ریال)» and «کاهش (ریال)»)
- Modify: `frontend/src/app/features/finance/settlement-form.ts` (`toTermRow`: `amount` =
  `formatPersianNumber(term.amount)` when `term.amountKind === 'fixed'`, else
  `toPersianDigits(String(term.amount))`; `dueDays` unchanged)
- Modify: `frontend/src/app/features/finance/proforma-terms-dialog.ts` (import,
  `[appRialAmount]="row.amountKind().value() === 'fixed'"` on the amount input; nothing on «تعداد
  روز»)
- Test: `frontend/src/app/features/finance/proforma-invoice-dialogs.spec.ts`,
  `frontend/src/app/features/finance/proforma-settlement-dialogs.spec.ts`,
  `frontend/src/app/features/finance/conversion-form.spec.ts`

**Interfaces:**
- Consumes: `RialAmountInput` (Task 2); `formatPersianNumber`.

- [ ] **Step 1: Update and add failing tests.**
  - `proforma-invoice-dialogs.spec.ts` lines ~169/180: `'۷۰۰۰۰۰۰'` → `'۷٬۰۰۰٬۰۰۰'` for «مبلغ (ریال)»
    and «کاهش (ریال)».
  - `it('groups a firm amount as it is typed and the totals follow')`: type `28000000` into a firm
    row's «مبلغ (ریال)», expect `'۲۸٬۰۰۰٬۰۰۰'` and «جمع تعهد قطعی» updated; the sent body carries
    `28000000`.
  - `it('groups a shrink as it is typed')`: «کاهش (ریال)» typed `1000000` → `'۱٬۰۰۰٬۰۰۰'`, «مبلغ پس
    از کاهش» updated.
  - `conversion-form.spec.ts`: wherever it asserts a row's opening `amount`/`shrink` text, expect
    the grouped form.
  - `proforma-settlement-dialogs.spec.ts`: a fixed row opens grouped (fixture amount N →
    `formatPersianNumber(N)`); line ~160's «درصد» stays `'۳۰'`;
    `it('groups a fixed amount but not a percentage or days')`: fixed «مبلغ (ریال)» typed `1000` →
    `'۱٬۰۰۰'`; switch «نوع مبلغ» to «درصد», type `1000` → stays `'1000'`; type `1000` in «تعداد
    روز» → stays `'1000'`; `it('groups a carried-over value when switched to fixed')`: «درصد» with
    `50`, switch to fixed → `'۵۰'`, then type to `5000` → `'۵٬۰۰۰'`.

- [ ] **Step 2: Run the three spec files.** Expected: the new and updated expectations FAIL.

- [ ] **Step 3: Make the changes listed under Files.**

- [ ] **Step 4: Run the three spec files plus `proforma-page.spec.ts`.** Expected: PASS.

- [ ] **Step 5: Commit** — `git commit -m "feat(finance): pro-forma dialog amounts group as typed" -- frontend/src/app/features/finance/`.

### Task 5: documentation, real-browser check and guardrails

**Files:**
- Modify: `frontend/CLAUDE.md` — under "Persian, RTL", one paragraph: a Rial amount **input** gets
  `appRialAmount` (`ui/rial-amount-input/`): grouped Persian digits while typing, caret kept,
  non-numeric text left as typed, opening values built with `formatPersianNumber`; and in the
  Finance area-4 paragraph ("Amounts are `type="text"` …") add that they group as typed. Add
  `rial-amount-input` to the `ui/` list.

- [ ] **Step 1: Edit `frontend/CLAUDE.md` as above.**

- [ ] **Step 2: Real browser.** `make up`, then with the `run` skill and Chrome (375px wide) open a
  customer account in the dev stack, «انتقال … به اعتبار»: type `125000000` (shows
  `۱۲۵٬۰۰۰٬۰۰۰`), put the caret mid-number and type/delete digits (separators move, caret stays
  among the same digits), Backspace just after a `٬` (deletes the digit before it), paste
  `1,250,000`. Also a settlement-terms row: «درصد» `50` stays ungrouped. Note the result in the
  final report.

- [ ] **Step 3: Unit tests and light checks.** `make run-unit-tests`, `make lint`, `make format`
  (`make fix-format` if needed) — all PASS.

- [ ] **Step 4: Guardrails.** `make run-guardrails` — all ten green. If the machine sets
  `CABLAN_HEAVY_CHECKS_IN_CI`, instead run a CI dispatch on the wip branch: `make
  acceptance-scope` prints the floor (expect `finance`); a scoped run (`ci-scoped.yml`) covering
  at least that floor counts, per the root `CLAUDE.md`'s definition of done. The finance acceptance
  scenarios type into these fields and read the conversion dialog's amounts back, so they must
  pass unchanged.

- [ ] **Step 5: Commit** — `git commit -m "docs(finance-amount-digit-grouping): update frontend CLAUDE.md" -- frontend/CLAUDE.md`.
