# Rename two roles: «مدیریت» → «مدیر بازرسی», «بازرس کنترل کیفیت» → «بازرس خط»

Plan: [the implementation plan](../plans/2026-12-29-rename-inspection-roles.md).
Agreed scenario: [registring-user.feature](../../../acceptance-tests/specs/authentication/registring-user.feature).

## Intent and why

The factory calls the people who hold these two roles by other titles. The product must use the factory's own words:

| Role (API value) | Persian name today | Persian name after this task |
| --- | --- | --- |
| `management` | مدیریت | مدیر بازرسی |
| `qc_inspector` | بازرس کنترل کیفیت | بازرس خط |

This is a change of the ubiquitous language only. What each role may reach and do stays exactly as it is.

## Goals

- Every place a person reads the name of one of these roles shows the new name: the role under the user's name in the top
  bar (and its `aria-label`), the role tag in the users list, the role select of the add/edit user dialog, and a role
  change shown in the audit log's change details (it reads the same label map).
- The agreed Gherkin speaks the new names. That includes the one agreed changed scenario (table below) **and**, as the
  stakeholder agreed on the card, a wording-only rewrite of every existing rule, example, feature description and step
  argument that names one of the two roles (see "Rewording the existing scenarios").
- Users who hold these roles today keep them and see the new name at once, with no action by anyone.

## Non-goals

- No change to any permission, page, menu entry, shortcut, or API rule.
- No change to the API values `management` and `qc_inspector`, to the backend's `Role` enum, to the database, or to the
  API contract.
- These stay as they are, because they only contain a similar word and are not the role's name (agreed on the card):
  the menu category «کنترل کیفیت», «مدیریت سیستم», «مدیریت کاربران» (users page heading), «داشبورد مدیریتی فنی»,
  «مدیریت حساب کاربر …» (a rule of registring-user), and the field «توضیحات مدیریت» / «توضیحات مدیریتی» on daily BOMs and in
  the Excel export (the factory manager and system admin write it too, so it is not one role's).

## Anti-goals

- Any user losing or gaining access. Any data migration.
- A rewritten scenario whose meaning changes, or a renamed field the stakeholder didn't ask for.

## Constraints

- `CLAUDE.md`: agreed `.feature` text changes only as agreed. The rewording below is agreed (card: «قانون‌های نوشته‌شده هم
  با نام‌های تازه بازنویسی می‌شوند، بدون تغییر در معنا»); the implementer must say in the final report and commit body that
  existing approved text was reworded for this reason.
- The acceptance suite never imports backend code; its `SystemRole` type is the literal Persian role names, mirrored to API
  values in `acceptance-tests/screenplay/common/roles.ts`.

## Approaches

1. **Relabel only (chosen).** Change the Persian label in the frontend's `ROLE_LABELS`
   (`frontend/src/app/core/i18n/role-labels.ts`) and the acceptance suite's `SystemRole` names, keep the API values.
   One-line product change, no data or contract risk, every screen picks the label from the one map.
2. **Rename the role identifiers too** (`management` → `inspection_manager`, `qc_inspector` → `line_inspector`) in the
   backend enum, the database and the contract. It would align code with language, but it means a data migration of
   every user row, a contract change, and every `@Roles()` and navigation constant touched — risky and with no business
   benefit, since nobody reads these identifiers. Rejected; it would also have needed a technical person's decision.
3. **Keep both old and new names in the acceptance suite** (aliases in `SystemRole`). Would avoid touching old feature
   text, but leaves two names for one concept — exactly the split language the task removes. Rejected.

## Technical decisions

- **API values stay** (`management`, `qc_inspector`): the rename is presentation and language; no migration, no contract
  change, no backend change. Reason: zero-risk, and the stakeholder asked for names only.
- **Frontend:** only `ROLE_LABELS` changes in product code. Unit specs that pin the old labels are updated
  (`role-labels.spec.ts`, `users/user-form-dialog.spec.ts`, `users/users-page.spec.ts`,
  `audit-log/field-labels.spec.ts`, `audit-log/audit-log-changes-dialog.spec.ts`, and `app-shell.spec.ts` if it pins one).
  `user-form-dialog.spec.ts` pins the order of the role options; if the options are ordered by label, the expected order
  follows the new labels. Code comments naming the roles in Persian (`permissions.ts`, `boms-page.ts`,
  `standard-boms-page.ts`, `standard-bom-report-detail-dialog.ts`) are updated to the new names.
- **Old audit-log entries** of a role change are shown with the new names, because they store the API value and the label
  map translates it. That is intended: the role is the same role.
- **Acceptance suite:** `SystemRole`, `allSystemRoles` and `apiRoleBySystemRole` in `screenplay/common/roles.ts` use the new
  names (mapping to the same API values); `personas.ts` gives مصطفی «مدیر بازرسی» and نیکروش «بازرس خط»;
  `registring-user.steps.ts`' `ChangeOwnRole('مدیریت')` becomes `ChangeOwnRole('مدیر بازرسی')`; any other literal use
  (e.g. `screenplay/bom-registration/manufacturing-instruction.ts`, `temporary-product.ts`) follows. Comments that quote a
  rule's title are updated to its new title. The old names then no longer pass `asSystemRole`, which is what proves no
  feature still uses them.
- **Step patterns don't change**: no existing step pattern contains either role name (checked), only step arguments, table
  cells and titles.

## Rewording the existing scenarios

Agreed on the card as part of this task; wording only, meaning unchanged. In every file under `acceptance-tests/specs/`:

- «بازرس کنترل کیفیت» → «بازرس خط» everywhere it occurs (it only ever names the role), including the inflected
  «بازرس کنترل کیفیتی» → «بازرس خطی».
- «مدیریت» → «مدیر بازرسی» **where it names the role or the person holding it**: in rule and example titles («فقط مدیریت،
  مدیر کارخانه و …», «… توسط مدیریت», «مانند مدیریت», «میانبرهای مدیریت», «تغییر نقش مدیریت به گزارشگیر», «مدیریت همچنان
  به اجزا دسترسی دارد», «ویرایش مدیریت از …», «توضیحات خودکار ویرایش مدیریت در خروجی اکسل», «تغییراتی که مدیریت از
  داشبورد … با نام مدیریت …»), in feature descriptions («مدیریت آنالیز های روزانه … را بررسی می کند», «مدیریت فعالیت های QC
  …», …), and in step arguments and tables that hold a role (`از "مدیریت" به "گزارشگیر"`).
- **Not** changed: «توضیحات مدیریت», «توضیحات مدیریتی», «مدیریت سیستم», «مدیریت کاربران», «مدیریت حساب کاربر», «مدیریتی»
  (as in «داشبورد مدیریتی فنی»).
- In `registring-user.feature` the old outline «ثبت کاربر با نقش معتبر» is removed (the table below), not reworded.

Files known to need it (grep both names under `acceptance-tests/specs/` to confirm nothing is left): audit-logging/viewing-audit-log,
bom-analyzing/{approving-bom, bom-dashboard, daily-bom-edit-details, resampling-bom},
bom-registration/{importing-materials, registring-bom, registring-component, registring-material, registring-mi,
registring-product, registring-standard-bom}, bom-reporting/{exporting-bom, reporting-standard-bom},
home/role-based-home-page, planning/registring-order, quality-control/{assigning-qc-activity,
inspection-monitoring-dashboard, qc-execution-history, recording-qc-execution, registring-qc-activity}.

## Decided by the technical person

None.

## Scenarios

| File | Level | Name | Kind | Rule | Replaces |
|---|---|---|---|---|---|
| acceptance-tests/specs/authentication/registring-user.feature | scenario | "ثبت کاربر با هر یک از نقش های معتبر" | changed | "نقش کاربر باید یکی از نقش های معتبر سیستم باشد" | "ثبت کاربر با نقش معتبر" in rule "نقش کاربر باید یکی از نقش های معتبر سیستم باشد" |

All steps of the new outline already exist (`registring-user.steps.ts`), so there is no planned steps file. They go through
`asSystemRole`, so the outline passes only once `roles.ts` knows the new names.

## Left to the builder

- The exact wording of updated code comments.
- Whether `app-shell.spec.ts` or any other spec pins an old label (grep both names under `frontend/src`).
- Acceptance scope: the floor `make acceptance-scope` prints, plus every area whose feature text was reworded (they all
  resolve personas through `roles.ts`), so a full acceptance run is the simpler choice.
