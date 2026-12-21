# Approved pro-formas get no validity warning — design

- **Date:** 2026-12-21
- **Status:** Approved (task card agreed by the stakeholder, 2026-12-21)
- **Task:** `approved-proforma-no-validity-warning`
- **Must be finished first:** #172, finance area 2, settlement terms and obligations
  ([its design](2026-12-21-finance-settlement-terms-design.md)). Don't start before it is on `main`.
- **Builds on:** finance area 1, pro-forma status ([design](2026-12-20-finance-proforma-status-design.md)).
- **Plan:** [2026-12-21-approved-proforma-no-validity-warning.md](../plans/2026-12-21-approved-proforma-no-validity-warning.md)

## 1. Intent

A pro-forma's validity date («اعتبار تا») is how long the customer has to accept it. When the
customer has accepted, the date means nothing any more, and an approved pro-forma doesn't expire.
Today Cablan still flags an approved pro-forma «نزدیک به پایان اعتبار» in the three days before its
validity date and «منقضی» after it. Those flags call for a follow-up nobody needs to do, and they
crowd out the warnings that do need one, such as area 2's «شرایط تسویه ناقص».

The stakeholder raised this while #172 was being built. #172's lead found that area 1's scenario
«هشدار پایان اعتبار فقط برای پیش‌فاکتور باز است» expects an approved, expired pro-forma to show only
«منقضی», while area 2 adds «شرایط تسویه ناقص» to it. The stakeholder's answer was that the expiry
flag shouldn't be there at all.

## 2. Goals, non-goals, anti-goals

**Goals**
- `expires-soon` («نزدیک به پایان اعتبار») and `expired` («منقضی») are flagged only while the
  pro-forma is **awaiting approval**.
- An approved, void or closed pro-forma gets neither, on its page or on the list.
- Every other flag is computed exactly as before. That includes area 2's flags on approved
  pro-formas («شرایط تسویه ناقص», «مغایرت مبلغ با تعهدات»), `no-validity-date` and `no-detail-code`.

**Non-goals**
- The approval rule stays: an approval dated after the validity date is still refused (409
  `proforma-expired`). An approval the customer gave in time can still be recorded after the date.
  Reopening a closed or void pro-forma back to approved still keeps its approval date, even after
  the validity date.
- No change to `no-validity-date` («اطلاعات ناقص: تاریخ اعتبار ثبت نشده»). It is about Nosa's
  document, whatever the status, as area 1 decided.
- No change to the list's default filter («باز» = awaiting and approved).

**Anti-goals**
- Hiding a warning an approved pro-forma really needs. Only the two expiry flags go.
- Two places deciding the same rule, for example the backend still sending `expired` while the
  frontend hides it. The API's `flags` is the single answer, for the page, the list and the
  acceptance suite alike.

## 3. How it works today

`backend/src/modules/finance/domain/value/proforma-flags.ts`, `proformaFlags(proforma, status,
today)`, computes the flags when they are read and never stores them. It adds the expiry flags when
`status` is `awaiting` or `approved` (`open`) and `validUntil` is set: `expired` when
`today > validUntil`, else `expires-soon` when `validUntil − 3 ≤ today`. The list query and the
one-pro-forma query both call it. The frontend only renders the flags it gets (`FLAG_LABELS`,
`FLAG_FIXES` in `frontend/src/app/features/finance/proforma-labels.ts`). #172 extends the same
function, or the place that calls it, with the two settlement-terms flags.

## 4. Approaches considered

- **A. Narrow the condition in the domain to awaiting only (chosen).** In `proformaFlags`, the
  expiry flags depend on `status === 'awaiting'` instead of awaiting-or-approved. It is one predicate
  in the one place that owns the rule. The list, the page and any later reader (area 8's follow-up
  inbox) agree automatically. The API shape and the flag names don't change, so the OpenAPI document
  and the frontend contract stay as they are.
- **B. Hide the expiry flags in the frontend for approved pro-formas.** No backend change, but the
  API would still answer `expired` for an approved pro-forma. The acceptance suite, which reads the
  flags from the page and over the API, would disagree with itself, and area 8 would inherit the
  wrong rule. Rejected (anti-goal: two places deciding the same rule).
- **C. Keep the expiry flags, but drop them only when an approved pro-forma has another flag.** This
  doesn't match what was agreed: an approved pro-forma with complete terms would still show
  «منقضی». Rejected.

## 5. Technical decisions

| # | Decision | Reason |
|---|---|---|
| D1 | Change only the status condition in `proformaFlags` (`open` → awaiting only). Keep the flag order (expiry first, then the rest, then #172's). | The rule lives in this one pure function. Keeping the order keeps every other expectation (list cells, page items) unchanged. |
| D2 | No change to `ProformaStatus` (the aggregate), its approval check, `ProformaExpired` or the 409. | The agreed card keeps the approval rule as it is. |
| D3 | No API, OpenAPI, migration or frontend change. The `expires-soon` and `expired` values stay in the flag enum, because awaiting pro-formas still get them. | The response shape is unchanged: only which pro-formas carry the values changes. `make generate-swagger` / `make sync-api-contract` should produce no diff, and the plan checks that. |
| D4 | Update the unit tests that pin the old rule (`proforma-flags.spec.ts`: approved now gets no expiry flag; awaiting still does), and any list or HTTP test that expects `expired` on an approved pro-forma. | TDD: the failing tests state the new rule first. |
| D5 | Update `backend/src/modules/finance/CLAUDE.md`'s **Flags** bullet ("only while awaiting or approved" → "only while awaiting"). Give the finance designs one line in the plan's documentation step, without rewriting the approved area-1 design. | That file describes the module as it is. |
| D6 | The changed scenario's expected «شرایط تسویه ناقص» for the approved rows comes from #172. Hence the dependency: on `main` before #172, those rows can't pass. | The scenario was agreed with that warning in it. |

## 6. Decided by the technical person

None.

## 7. What is left to the builder

- The exact wording of the test names, and whether `open` disappears or is renamed in
  `proformaFlags`.
- Adapting to whatever shape #172 left `proformaFlags` in. If #172 moved the expiry logic, the
  condition changes wherever it now lives, with the same meaning.

## Scenarios

The agreed change, in
[proforma-status.feature](../../../acceptance-tests/specs/finance/proforma-status.feature). The new
outline is tagged `@planned @task-approved-proforma-no-validity-warning`, inside the rule
«پیش‌فاکتورهای نیازمند پیگیری با هشدار مشخص می شوند». It sits beside the scenario it replaces, which
stays untagged until the build removes it. Every step of the new outline is already defined
(`step-definitions/finance/proforma-status.steps.ts`, `maintenance-management/common.steps.ts`,
`step-definitions/common.steps.ts`), so there is no pending step file. Whatever rows #172's lead
leaves in the old scenario, the build removes the whole old outline.

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/finance/proforma-status.feature | scenario | "هشدار پایان اعتبار فقط برای پیش‌فاکتور در انتظار تأیید است" | changed | "پیش‌فاکتورهای نیازمند پیگیری با هشدار مشخص می شوند" | "هشدار پایان اعتبار فقط برای پیش‌فاکتور باز است" in rule "پیش‌فاکتورهای نیازمند پیگیری با هشدار مشخص می شوند" |
