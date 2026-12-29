# Rename two roles Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The role `management` is shown as «مدیر بازرسی» and `qc_inspector` as «بازرس خط» everywhere, and the agreed Gherkin speaks these names. No permission changes.

**Architecture:** Presentation and language only. The API values, backend, database and API contract are untouched. The frontend's one label map (`ROLE_LABELS`) changes. The acceptance suite's Persian role names (`SystemRole`) and every feature text that names the two roles change too.

**Tech Stack:** Angular 21 (vitest unit specs), Cucumber + Serenity/JS acceptance suite.

**Spec:** [docs/superpowers/specs/2026-12-29-rename-inspection-roles-design.md](../specs/2026-12-29-rename-inspection-roles-design.md). Read its sections "Rewording the existing scenarios" and "Non-goals" before Task 1.

## Global Constraints

- `management` → «مدیر بازرسی». `qc_inspector` → «بازرس خط». API values stay `management` and `qc_inspector`.
- These stay unchanged: «کنترل کیفیت» (menu), «مدیریت سیستم», «مدیریت کاربران», «مدیریت حساب کاربر», «داشبورد مدیریتی فنی», «توضیحات مدیریت», «توضیحات مدیریتی».
- No backend file changes. No `make sync-api-contract`.
- The rewording of existing `.feature` text is agreed (wording only). The final report and the `feat` commit body must say that existing approved text was reworded for this reason.

## Review Focus

1. A leftover old name in a feature table or step argument: `asSystemRole` throws, so the scenario fails. Grep both old names under `acceptance-tests/specs` and `acceptance-tests/screenplay` (Task 1, Step 5).
2. Over-replacing «مدیریت» inside «توضیحات مدیریت», «مدیریت سیستم» or «داشبورد مدیریتی فنی» would break existing step matches and screen labels. Task 1, Step 5 greps that these still occur as before.
3. The role select's order in the add/edit user dialog, if it is sorted by label: the expected order in `user-form-dialog.spec.ts` follows the new labels (Task 2).
4. Role-change entries in the audit log show the new names, through the same map (Task 2, `field-labels.spec.ts`).
5. The top bar's `aria-label` («حساب کاربری: …، <role>») takes the new label. This comes from the same map, so nothing extra is needed; it is covered if `app-shell.spec.ts` pins a role.

---

### Task 1 (qa-engineer): acceptance suite speaks the new names

**Files:**
- Modify: `acceptance-tests/specs/authentication/registring-user.feature`
- Modify: every feature listed in the spec's "Rewording the existing scenarios"
- Modify: `acceptance-tests/screenplay/common/roles.ts`, `acceptance-tests/screenplay/common/personas.ts`
- Modify: `acceptance-tests/step-definitions/authentication/registring-user.steps.ts`
- Modify: any other `acceptance-tests/screenplay/**` or `step-definitions/**` file with an old name in a literal or a quoted rule title (from the grep in Step 4)

**Interfaces:**
- Produces: `SystemRole` = `'مدیر سیستم' | 'مدیر بازرسی' | 'بازرس خط' | 'گزارشگیر' | 'مدیر فنی' | 'بازرس PM' | 'مدیر کارخانه' | 'حسابدار فروش' | 'مدیر فروش' | 'خزانه‌دار'`.
- `apiRoleFor('مدیر بازرسی') === 'management'` and `apiRoleFor('بازرس خط') === 'qc_inspector'`.

- [ ] **Step 1: Make the planned scenario live.** In `registring-user.feature`, remove `@planned @task-rename-inspection-roles` from «ثبت کاربر با هر یک از نقش های معتبر». Delete the old outline «ثبت کاربر با نقش معتبر» in the rule «نقش کاربر باید یکی از نقش های معتبر سیستم باشد», with its examples table. No planned steps file exists, so there is none to replace.

- [ ] **Step 2: Run it red.** Run: `make run ACCEPTANCE_PATHS="specs/authentication/registring-user.feature"` (test stacks up). Expected: the rows «مدیر بازرسی» and «بازرس خط» fail with `"مدیر بازرسی" is not one of the system's roles`.

- [ ] **Step 3: Rename in `roles.ts` and `personas.ts`.**
  - `roles.ts`: in `SystemRole`, `allSystemRoles` and `apiRoleBySystemRole`, 'مدیریت' becomes 'مدیر بازرسی' (→ `management`) and 'بازرس کنترل کیفیت' becomes 'بازرس خط' (→ `qc_inspector`). Update the file's top comment, which quotes a rule title.
  - `personas.ts`: مصطفی gets «مدیر بازرسی» and نیکروش gets «بازرس خط». Update the comments.
  - `registring-user.steps.ts`: `ChangeOwnRole('مدیریت')` becomes `ChangeOwnRole('مدیر بازرسی')`.

- [ ] **Step 4: Reword the features and the remaining code.**
  - Apply the spec's "Rewording the existing scenarios" to every listed feature: «بازرس کنترل کیفیت» becomes «بازرس خط» everywhere, and «بازرس کنترل کیفیتی» becomes «بازرس خطی».
  - «مدیریت» becomes «مدیر بازرسی» only where it names the role or its holder. That covers titles, feature descriptions and the step argument `از "مدیریت" به "گزارشگیر"` in role-based-home-page.
  - Then grep `acceptance-tests/screenplay` and `acceptance-tests/step-definitions` for both old names. Update literals and comments that quote a renamed rule title. Leave the «توضیحات مدیریت…» and «داشبورد مدیریتی فنی» step patterns alone.

- [ ] **Step 5: Check nothing is left and nothing is over-replaced.**
  - Run: `grep -rn "بازرس کنترل کیفیت" acceptance-tests/specs acceptance-tests/screenplay acceptance-tests/step-definitions`. Expected: no output.
  - Run: `grep -rn "مدیریت" acceptance-tests/specs`. Expected: every hit is «توضیحات مدیریت», «توضیحات مدیریتی», «مدیریت سیستم», «مدیریت حساب کاربر» or «مدیریتی».
  - Run: `make check-steps lint typecheck` in `acceptance-tests/`. Expected: all pass, with no undefined or ambiguous steps.

- [ ] **Step 6: Run green.** Run: `make run ACCEPTANCE_PATHS="specs/authentication specs/home"`. Expected: all pass, the new outline's seven rows included. The labels on screen are checked in Task 2, and role-based-home-page reads none of them.

- [ ] **Step 7: Commit.**
  - Message: `test(acceptance): speak «مدیر بازرسی» and «بازرس خط»`.
  - The body says that existing approved feature text was reworded, as agreed on the card.

### Task 2 (frontend-engineer): show the new labels

**Files:**
- Modify: `frontend/src/app/core/i18n/role-labels.ts`
- Test: `frontend/src/app/core/i18n/role-labels.spec.ts`, `frontend/src/app/features/users/user-form-dialog.spec.ts`, `frontend/src/app/features/users/users-page.spec.ts`, `frontend/src/app/features/audit-log/field-labels.spec.ts`, `frontend/src/app/features/audit-log/audit-log-changes-dialog.spec.ts`, and any other spec the grep finds (e.g. `ui/app-shell/app-shell.spec.ts`)
- Modify (comments only): `core/identity/permissions.ts`, `features/boms/boms-page.ts`, `features/standard-boms/standard-boms-page.ts`, `features/standard-boms/standard-bom-report-detail-dialog.ts`

**Interfaces:**
- Produces: `ROLE_LABELS[Role.management] === 'مدیر بازرسی'` and `ROLE_LABELS[Role.qc_inspector] === 'بازرس خط'`. Every other entry is unchanged.

- [ ] **Step 1: Update the specs first.**
  - In each spec above, expected 'مدیریت' becomes 'مدیر بازرسی' and 'بازرس کنترل کیفیت' becomes 'بازرس خط'. In `field-labels.spec.ts` that is `['management', 'مدیر بازرسی']` and `['qc_inspector', 'بازرس خط']`.
  - In `user-form-dialog.spec.ts`, check how `ROLE_OPTIONS` is ordered. If it is ordered by label, move the two names to their new sorted places. Otherwise keep the order.
  - Grep `frontend/src` for both old names to find any other spec.

- [ ] **Step 2: Run red.** Run: `make run-unit-tests` in `frontend/`. Expected: the updated specs fail on the old labels.

- [ ] **Step 3: Change the two entries in `ROLE_LABELS`.** Update the Persian role names in the four comments listed.

- [ ] **Step 4: Run green and check.**
  - Run: `make run-unit-tests lint lint-styles format` in `frontend/`. Expected: all pass.
  - Run: `grep -rn "بازرس کنترل کیفیت\|'مدیریت'" frontend/src`. Expected: no output.
  - Look at `/users` and the top bar at 375px as مصطفی and as نیکروش on the dev stack. Each sees the new name, and the same menu as before.

- [ ] **Step 5: Commit.** Message: `feat(frontend): rename roles to «مدیر بازرسی» and «بازرس خط»`.

### After both tasks

- Check the `CLAUDE.md` files of what was touched. `acceptance-tests/screenplay/common` and `frontend/src/app/core` likely need no change; prefer none.
- Definition of done is in the root `CLAUDE.md`: `make run-guardrails`, or a scoped CI run.
  - Every reworded area resolves personas through `roles.ts`. A full acceptance run is therefore the safe choice.
  - If scoped, add every reworded area with the reason "persona role names renamed".
