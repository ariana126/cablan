# Finance area 1: pro-forma status — plan

Design: `docs/superpowers/specs/2026-12-20-finance-proforma-status-design.md` (approved, `900472b`).
Shaped like area 0's plan; built through `/develop-feature`, orchestrated, each project by its own agent.

## Task 1 — Gherkin and pinned contract (me; you and Sina approve)
- Write `acceptance-tests/specs/finance/proforma-status.feature` (Persian): the moves and refused moves, reasons, approval-date bounds (today/earlier, not before the pro-forma, not after validity), expired refused, history, the four flags, the «باز» default filter, the three roles.
- Add the audit rule: finance entries appear for the CEO, not the Factory Manager (in the audit-logging feature).
- Decide whether `viewing-proformas.feature`'s exact table gains the status and flag columns.
- Pin the HTTP contract in the plan file: list item gains `status` and `flags`; `GET /finance/proformas/:reference` with `approvalDate` and `history`; one `POST` per move carrying `expectedStatus`, `reason` / `approvalDate`; the 409 codes and Persian details.
- Checkpoint: Sina settles the scenarios (all three roles may do everything, validity's own day still valid, expiry flags only while open). Nothing is built before this.

## Task 2 — QA automates the new scenarios (qa-engineer, parallel with 3)
- Seeds pro-formas through the existing testing endpoint, sets "today" through `testing/clock`.

## Task 3 — Backend domain and application (backend-engineer; checkpoint)
- `ProformaStatus` aggregate keyed by Nosa reference: status, approval date, status before void/close, moves; one domain event per move.
- Commands per move, list and one-pro-forma queries, flags computed from the clock in Tehran time.

## Task 4 — Backend infrastructure (backend-engineer)
- Prisma migration (`make migrate`), repository, controllers, exception mapping.
- One-pro-forma read in the Nosa adapter and the in-memory source.
- audit-logging subscribes to the new events (dependency-cruiser carve-out, Persian rendering); finance record types filtered out for the Factory Manager.
- `make generate-swagger`.

## Task 5 — Frontend (frontend-engineer, after `make sync-api-contract`)
- List: status column, flag chips, status filter (default «باز»), amount column labelled «ریال».
- Routed pro-forma page: facts, flags with their Nosa fix, allowed moves as dialogs, history; refusals in the open dialog; Jalali dates.

## Task 6 — Guardrails, review, docs, commit (me)
- `make fix-violations`, then the wip-branch CI run (full, or scoped if `make acceptance-scope` allows), review step, finance CLAUDE.md files.
- Update the big-picture design's §9 (area 1 done, staging env path now `/home/cablan-deploy/cablan-staging.env`).

## Task 7 — By hand on staging (me + you)
- The one-pro-forma Nosa read against the real server; check whether Nosa has a shared «متفرقه» customer account.

Review focus: a move on a pro-forma that has left Nosa, two people moving the same one at once, an approval date after validity while today is earlier, reopening a void that was voided from approved (comes back approved with its date), and the Factory Manager's audit log after a finance move.

## Building the agreed scenarios

The scenarios were agreed with the stakeholder on the task card and are already in the repository, tagged `@planned @task-finance-proforma-status` (see the spec's "Scenarios" table). Task 1's Gherkin writing and its checkpoint are therefore done: Task 1 is left with pinning the HTTP contract. `viewing-proformas.feature` stays as it is. Nothing is replaced or removed.

### Task S1 — Finance feature goes live (qa-engineer, with Tasks 3–5)
- `acceptance-tests/specs/finance/proforma-status.feature`: remove `@planned @task-finance-proforma-status` from the feature line once the backend and frontend make its scenarios pass.
- Replace the pending definitions in `acceptance-tests/step-definitions/finance/finance-proforma-status.planned.steps.ts` with real ones in `acceptance-tests/step-definitions/finance/proforma-status.steps.ts`, generalised with parameters (`{actor}`, `{string}`) so each pending literal is covered by one real step, then delete the `.planned.steps.ts` file. No step may end up defined twice.
- Reuse what exists: the finance background and «لیست پیش‌فاکتورها را مشاهده می کند» (`finance/viewing-proformas.steps.ts`), «امروز … باشد» (`maintenance-management/common.steps.ts`, through `testing/clock`), «اکنون … ساعت … باشد», «… وارد سیستم شده باشد» and «پیغام خطای عدم دسترسی نشان داده شود» (`common.steps.ts`).
- Preconditions («… تأیید شده باشد», «… باطل/مختومه شده باشد», «… برگردانده باشد») go through the API as a finance role; the `When` moves and the pro-forma page («… را مشاهده می کند», allowed moves, flags, history) through the UI where the scenario shows how the user does it, as in `acceptance-tests/CLAUDE.md`.
- The concurrent-move scenario: both actors read the pro-forma (its status) before کریمی steps back; فرهادی's void then carries the status they saw and gets the 409.

### Task S2 — Audit-log rule goes live (qa-engineer, after Task 4's audit subscription)
- `acceptance-tests/specs/audit-logging/viewing-audit-log.feature`: remove `@planned @task-finance-proforma-status` from the rule «تغییر وضعیت پیش‌فاکتورها در گزارش رویدادها ثبت می شود و فقط مدیر سیستم آن را می بیند».
- Its pending steps (in the same `.planned.steps.ts`) get real definitions: seeding one pro-forma in Nosa with number, date and customer; a finance move as a precondition; «آخرین رویداد، رویداد … توسط … با نوع رکورد … باشد»; «هیچ رویدادی با نوع رکورد … در آن نباشد». Reuse the existing audit-log list and details steps.

### Task S3 — Done check
- No `@task-finance-proforma-status` tag and no `finance-proforma-status.planned.steps.ts` remain; the full or scoped acceptance run is green (Task 6).
