# Upgrade the frontend to Angular 22 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Move the frontend from Angular 21 to 22 (`@angular/build` and `@angular/cli` ≥ 22.3.2), then `npm audit fix`, so `npm audit` in `frontend/` is clean, with no visible or behavioural change.

**Architecture:** First pin what must not move: the Jalali calendar, in a spec, and the rendering, in screenshots taken on Angular 21. Then `ng update` group by group (core + cli, material + cdk, angular-eslint, the date adapter), each with its migrations and checks, then `npm audit fix`. The main session points the docs MCP server at `@angular/cli@22`.

**Tech Stack:** Angular 22, Angular Material/CDK 22, `@angular/build` (esbuild, Vite dev server, Vitest unit-test builder), angular-eslint 22, `ngx-material-date-fns-adapter`, `date-fns-jalali`, Docker Compose.

**Spec:** `docs/superpowers/specs/2026-12-29-upgrade-angular-22-design.md`

## Global Constraints

- Angular family on 22.x, with `@angular/build` and `@angular/cli` ≥ 22.3.2; `angular-eslint` 22.x.
- `ngx-material-date-fns-adapter`: its newest release that supports Angular 22 (21.0.0 already declares `^21.0.0 || ^22.0.0`).
- No `npm audit fix --force`, no `--legacy-peer-deps`, no `overrides`.
- Never raise the budgets in `frontend/angular.json` (initial: 500 kB warning, 1 MB error).
- Don't change `JALALI_DATE_FORMATS` or any template or style unless a migration or a removed API forces it; never weaken a lint rule, the design-system gate or a test.
- Dependencies change inside the frontend container; `package-lock.json` only through npm. Files the container writes are owned by root: give them back to the host user before committing.
- If Angular 22 needs a decision (a removed API the app relies on, a budget breach, a visual change that can't be undone), stop and report it; don't land.

## Review Focus

1. Dates and times in Jalali, on a 24-hour clock, read and written exactly as before: pinned by the new spec in Task 1.
2. Material's styles move with a major: pages at 375 px and 1280 px look as before (Task 1 Step 4, Task 2 Step 9).
3. Signal Forms (`@angular/forms/signals`, `[formField]`, `<form novalidate>`) after the migrations: refused submits still show accessible errors. Covered by the unit tests and `make lint-accessibility` in Task 2.
4. The initial bundle stays under 1 MB: the production build in Task 2 Step 8.
5. Pages behind finance and maintenance roles render as before: the full acceptance run in Finishing.

---

### Task 1 (frontend, `frontend-engineer`): pin the Jalali calendar and today's rendering, on Angular 21

**Files:**
- Create: `frontend/src/app/core/material/jalali-date-adapter.spec.ts`

**Interfaces:**
- Consumes: `provideJalaliDateAdapter(): Provider[]` from `frontend/src/app/core/material/jalali-date-adapter.ts`; Material's `DateAdapter<Date>` from `@angular/material/core`.
- Produces: the screenshots in `/tmp/angular22-before/`, which Task 2 compares against (outside the repo).

- [ ] **Step 1: Write the spec**

`TestBed.configureTestingModule({ providers: provideJalaliDateAdapter() })`, then `TestBed.inject(DateAdapter<Date>)` as `adapter`. Import `describe`, `it`, `expect` from `vitest`.

```ts
const morning = new Date(2026, 11, 29, 8, 30); // 29 December 2026, 08:30 local

it('writes a date in the Jalali calendar', () => {
  expect(adapter.format(morning, 'yyyy/MM/dd')).toBe('1405/10/08');
});

it('writes a time on a 24-hour clock', () => {
  expect(adapter.format(new Date(2026, 11, 29, 20, 5), 'HH:mm')).toBe('20:05');
  expect(adapter.format(morning, 'HH:mm')).toBe('08:30');
});

it('reads a Jalali date back', () => {
  const read = adapter.parse('1405/10/08', 'yyyy/MM/dd') as Date;
  expect([read.getFullYear(), read.getMonth(), read.getDate()]).toEqual([2026, 11, 29]);
});

it('names the Jalali months in Persian', () => {
  expect(adapter.getMonthNames('long')[9]).toBe('دی');
});
```

- [ ] **Step 2: Run it on Angular 21**

Run: `make frontend/run-unit-tests`
Expected: all PASS. If Angular 21 prints a value differently (for example Persian digits), change the expectation to what 21 prints and say so in the report: the spec pins today's behaviour.

- [ ] **Step 3: The frontend's light checks**

Run: `make frontend/lint`, `make frontend/format`.
Expected: pass.

- [ ] **Step 4: Screenshots before**

With the dev stacks up (`make up` at the root, then `make migrate`), open the app in a browser, signed in as the System Admin from `backend/.env`. Save full-height screenshots at 375 px and at 1280 px wide (use a tall viewport, not `fullPage`, at desktop width; `frontend/CLAUDE.md`, "Phones") to `/tmp/angular22-before/`, named `<page>-<width>.png`, of: the login page; the home page with the side menu open; the daily BOMs list with its filters; the same page with a date filter's calendar open; the PM daily schedule; a finance pro-forma list; one form dialog showing a validation error after an empty submit. Write the list in the report; Task 2 takes the same shots with the same data.

- [ ] **Step 5: Commit**

```bash
git add -- frontend/src/app/core/material/jalali-date-adapter.spec.ts
git commit -m "test(frontend): pin the Jalali calendar before the Angular 22 upgrade" -- frontend/src/app/core/material/jalali-date-adapter.spec.ts
```

---

### Task 2 (frontend, `frontend-engineer`): upgrade to Angular 22 and clear the audit

**Files:**
- Modify (by `ng update`/npm): `frontend/package.json`, `frontend/package-lock.json`, and whatever files the migrations rewrite (`frontend/angular.json`, `frontend/tsconfig*.json`, sources)
- Modify: `frontend/CLAUDE.md` (line 3 "an Angular 21 app"; the rule "Zoneless is Angular 21's default"), `frontend/README.md` (line 13, the CLI version)

**Interfaces:**
- Consumes: Task 1's spec and `/tmp/angular22-before/`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Record the starting audit**

Run: `make frontend/up`, then `make frontend/sh` and `npm audit --json > /tmp/angular22-audit-before.json; npm audit | tail -3`.
Expected: about 34 vulnerable packages, as in `docs/maintenance/facts/2026-12-29.json`.

- [ ] **Step 2: Angular core and CLI**

In `make frontend/sh`: `npx ng update @angular/core@22 @angular/cli@22`. If it refuses for want of a git repository or a clean tree inside the container, add `--allow-dirty`. Read every migration's output.
Expected: `@angular/*` and `@angular/build` on 22.x, `@angular/build` ≥ 22.3.2; `npx ng version` agrees.

- [ ] **Step 3: Material and CDK**

`npx ng update @angular/material@22` (brings `@angular/cdk`).
Expected: both on 22.x; the migration's notes recorded for the report.

- [ ] **Step 4: angular-eslint**

`npx ng update angular-eslint@22`.
Expected: `angular-eslint` 22.x; `eslint.config` changes only where the migration writes them.

- [ ] **Step 5: The date adapter**

`npm view ngx-material-date-fns-adapter versions peerDependencies` and install the newest release whose peers include `@angular/core` 22 (`npm install ngx-material-date-fns-adapter@<version>`), or keep 21.0.0 if it is the newest such release.
Expected: `npm ls ngx-material-date-fns-adapter date-fns-jalali` shows no peer error.

- [ ] **Step 6: Clear the audit**

`npm audit fix` (no `--force`), then `npm audit`.
Expected: `found 0 vulnerabilities`. For anything left, write the package, advisory and reason in the report; never force it.

- [ ] **Step 7: Ownership, image, and the checks**

Leave the container. Give root-owned files back: `find frontend -user root -not -path '*/node_modules/*' -not -path '*/.angular/*'` must print nothing after you fix them with `docker compose run --rm app chown -R "$(id -u):$(id -g)" <paths>`. Run `make frontend/build`, `make frontend/down`, then `make frontend/up`.
Run: `make frontend/lint`, `make frontend/lint-styles`, `make frontend/format`, `make frontend/run-unit-tests`, and, unless `CABLAN_HEAVY_CHECKS_IN_CI` is set, `make frontend/lint-accessibility`.
Expected: all pass, Task 1's spec included, with its expectations unchanged. A failure is fixed in the code within the Global Constraints, never by weakening the check.

- [ ] **Step 8: Production build and budgets**

Run from `frontend/`: `docker compose run --rm --no-deps app npx ng build`, then delete `dist/` with `docker compose run --rm --no-deps app rm -rf dist`.
Expected: success with no budget error. Note the initial bundle size before (from Task 1's tree, if you have it) and after in the report. A breach means stop and report.

- [ ] **Step 9: Screenshots after**

The same pages, widths, user and data as Task 1 Step 4, saved to `/tmp/angular22-after/`. Compare each pair.
Expected: no difference a user would notice. Any difference: fix it if the cause is ours, or report it with both images' paths if it comes from Material 22.

- [ ] **Step 10: The version in the docs**

`frontend/CLAUDE.md`: "an Angular 21 app" becomes "an Angular 22 app"; check in Angular 22's docs (the `angular-cli` MCP server or angular.dev) that zoneless is still the default, and make the rule say "Angular 22's default", or rewrite it if that changed. `frontend/README.md`: the CLI version line to the installed version.

- [ ] **Step 11: Commit**

```bash
git add -A -- frontend
git status --short
git commit -m "fix(frontend): Angular 22 and npm audit fix" -- frontend
```

Check `git status --short` first: only files under `frontend/` that the upgrade touched, no `dist/`, `.angular/` or generated API client. Commit body: the versions before and after, the migrations that ran and what they rewrote, the audit count before and after (and anything left, with reasons), and the bundle sizes.

---

### Main session

- [ ] **Docs MCP server:** in the root `.mcp.json`, `"@angular/cli@21"` becomes `"@angular/cli@22"`. Commit `chore: angular-cli MCP server on version 22` with only that file, after Task 2 is approved.

### Finishing (main session)

- [ ] **Whole-branch review**, the reviewer told to read the root and `frontend/` `CLAUDE.md` files and the nested ones for every folder the migrations touched; check the Global Constraints, especially no budget, lint or test weakened.
- [ ] **Definition of done.** The change touches every page: full `make run-guardrails`, or a full `ci.yml` dispatch on the wip branch where `CABLAN_HEAVY_CHECKS_IN_CI` is set. The accessibility job is off in CI, so `make lint-accessibility` must have passed locally (Task 2 Step 7) or be run once here with `CABLAN_HEAVY_CHECKS_IN_CI= make lint-accessibility`, if the disk allows; say which in the report. Never report done over a red check.
- [ ] **CLAUDE.md files:** `frontend/CLAUDE.md` as in Task 2 Step 10; root `CLAUDE.md` needs nothing. Name them in the run record.
- [ ] **Run record**: `make run-record PLAN=docs/superpowers/plans/2026-12-29-upgrade-angular-22.md BRANCH="<branches>"` before the workspace is deleted, again after the green run with the lessons, then `make run-index`.
- [ ] **Land on `main`**: `docs(upgrade-angular-22): design and plan` (unless already there), the `test(frontend)`, `fix(frontend)` and `chore` commits squashed as the root `CLAUDE.md` says ("Landing"), `docs(upgrade-angular-22): run record`. Remind the owner in the final report that the staging deploy is the first to run the production build in CI, so watch it after the next promotion.
