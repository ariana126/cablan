# QC scan button always within reach — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** On a phone, the «اسکن QR تجهیز» button on `/qc-inspection` stays pinned at the bottom of
the screen however far the list scrolls. The QC inspector's home shortcut keeps opening the camera
directly, and both rules become automated acceptance scenarios.

**Architecture:** Frontend only. The page keeps its single scan button, and CSS at phone widths
pins it to the bottom of the app's scroller (`mat-sidenav-content`). The acceptance suite gains a
phone-sized login, a scroll-to-the-end task and an "in view" question. The home shortcut already
works (`/qc-inspection?scan=true`, issue #130) and only gets its scenario automated.

**Tech Stack:** Angular + Angular Material (frontend, Vitest), Serenity/JS + Cucumber + Playwright
(acceptance-tests).

**Spec:** [docs/superpowers/specs/2026-12-19-qc-scan-button-always-reachable-design.md](../specs/2026-12-19-qc-scan-button-always-reachable-design.md)
— read it first. Its "Technical decisions" are binding.

## Global Constraints

- Follow the root `CLAUDE.md`. The main session orchestrates: `frontend/` goes to
  `frontend-engineer` and `acceptance-tests/` to `qa-engineer`. Each agent reads its own project's
  `CLAUDE.md`.
- Exactly **one** `<button>` named «اسکن QR تجهیز» on `/qc-inspection` at every width.
  `#scanButton` (the focus-restore target in `QcInspectionPage.startScan()`) still points at it.
- Pin only below the width at which data sheets fold into cards (40rem of container). Desktop keeps
  the button in the page header, unchanged.
- Logical CSS properties and design tokens only (`make lint-styles`). 48px touch target. Bottom
  padding includes `env(safe-area-inset-bottom)`.
- The pinned bar never covers the last equipment card: the page gets bottom padding at least the
  bar's height.
- Phone in the suite = Playwright viewport **375×812**.
- No home page shortcut is added or removed for any role. `role-based-home-page.feature`'s existing
  examples stay as they are.
- No backend change.

## Review Focus

1. **Short list on a phone** (one equipment): the button must not float over the middle of the
   screen or cover the card. With sticky, it settles under the list. With fixed, padding keeps the
   card clear. Covered by the a11y/unit check in Task 2, Step 1.
2. **Drawer open at a tablet width** (between 40rem and 60rem): a container query must read the
   page column, not the window, so the button doesn't pin while the sheet is still a table. Task 2,
   Step 1 asserts that the class or layout depends on the container.
3. **Focus after the scan dialog closes on a phone:** focus returns to the pinned button and the
   button is still in view. Already covered by `restoreFocus`. Task 2 keeps the existing spec green.
4. **Dark scheme:** the bar's surface and divider come from tokens, and the a11y audit grades both
   schemes at 375×812 (Task 2, Step 4).
5. **Sideways scroll:** a `fixed` full-width bar with padding can overflow 375px. The a11y audit's
   no-sideways-scroll check at phone width must stay green (Task 2, Step 4).

---

### Task 1: Automate the two rules (acceptance-tests, `qa-engineer`)

Outside-in: this task goes first. The home-shortcut scenario should pass at once, and the
pinned-button scenario should fail until Task 2 is done.

**Files:**
- Modify: `acceptance-tests/specs/quality-control/recording-qc-execution.feature`: remove the line
  `@planned @task-qc-scan-button-always-reachable` above «قانون: دکمه اسکن QR تجهیز همیشه در دید است».
- Modify: `acceptance-tests/specs/home/role-based-home-page.feature`: remove the same tag line above
  «قانون: میانبر اسکن QR تجهیز کنترل کیفیت، اسکن را مستقیماً آغاز می کند».
- Delete: `acceptance-tests/step-definitions/quality-control/qc-scan-button-always-reachable.planned.steps.ts`
  (its six pending definitions are replaced by real ones below; keeping both makes the steps ambiguous).
- Modify: `acceptance-tests/step-definitions/quality-control/recording-qc-execution.steps.ts`: add
  the four steps of the first rule.
- Modify: `acceptance-tests/step-definitions/home/role-based-home-page.steps.ts`: add the two steps
  of the second rule.
- Modify: `acceptance-tests/screenplay/ui/qc-inspection-page.ts`: add `QcInspectionPage.lastEquipmentSection()`
  if no locator for it exists.
- Create: `acceptance-tests/screenplay/common/phone-screen.ts`: `UseAPhoneScreen()` and
  `IsInView` (see Interfaces).

**Interfaces:**
- Produces:
  - `UseAPhoneScreen(): Interaction`. Sets the actor's current Playwright page to
    `{ width: 375, height: 812 }` via `(await PlaywrightPage.current().nativePage()).setViewportSize(...)`.
  - `isInView(): Expectation<PageElement>`, or a `Question<Promise<boolean>>` such as
    `TheElementIsInView(element)`, whichever fits the suite's style. True when the element's
    bounding box lies inside the viewport **and** `document.elementFromPoint(centre)` is the element
    or a descendant of it.
  - `ScrollToTheEndOfTheQcInspectionList(): Task`. `LocateQcInspectionPage()`, wait for the loading
    indicator to go, then `Scroll.to(QcInspectionPage.lastEquipmentSection())` (scrolling acts on
    `mat-sidenav-content`, not the window).
- Consumes: `LogInAsPersona` (`screenplay/common/personas.ts`), `InstallTheFakeCamera`
  (`screenplay/common/fake-camera.ts`), `QcInspectionPage` / `QcScanDialog`
  (`screenplay/ui/qc-inspection-page.ts`), the existing QC assignment API tasks used by
  «فعالیت های QC … به تجهیز … تخصیص داده شده باشند».

Steps to define, with their exact text:

| Keyword | Text | Door |
|---|---|---|
| Given | `اینکه {int} تجهیز با فعالیت QC تخصیص داده شده در سیستم ثبت شده باشد` | API: register N equipment, define one QC activity, assign it to each |
| Given | `{actor} با گوشی وارد سیستم شده باشد` | `LogInAsPersona` + `UseAPhoneScreen()` |
| When | `{actor} در صفحه بازرسی حین تولید تا انتهای فهرست تجهیزات پایین می رود` | UI: `ScrollToTheEndOfTheQcInspectionList()` |
| Then | `دکمه اسکن QR تجهیز در دید او باشد` | UI: `Ensure.eventually(QcInspectionPage.scanButton(), isInView())` |
| When | `{actor} میانبر اسکن QR تجهیز گروه کنترل کیفیت را در صفحه اصلی می زند` | UI: `InstallTheFakeCamera()`, `ViewHomePage()`, click the shortcut «اسکن QR تجهیز» inside the group «کنترل کیفیت» |
| Then | `صفحه بازرسی حین تولید با دوربین اسکن باز به او نشان داده شود` | UI: URL path is `/qc-inspection`, and `QcScanDialog.dialog()` is present |

Before adding each one, grep `acceptance-tests/step-definitions/` to make sure no existing
definition matches it already (for example `{actor}` can't match «نیکروش با گوشی», so the shared
login step does not collide).

- [ ] **Step 1: Remove both tag lines, delete the planned steps file, add the six definitions and the screenplay pieces above**

- [ ] **Step 2: Check the steps**

Run: `make acceptance-tests/check-steps`
Expected: no undefined or ambiguous step.

- [ ] **Step 3: Run the two rules**

Run: `make -C acceptance-tests run ACCEPTANCE_PATHS="specs/home/role-based-home-page.feature specs/quality-control/recording-qc-execution.feature"`
Expected: the home-shortcut example PASSES. «دکمه اسکن پس از پایین رفتن در فهرست تجهیزات در دید می ماند»
FAILS on «دکمه اسکن QR تجهیز در دید او باشد», because the button is scrolled away. Everything
else in both files still passes.

- [ ] **Step 4: Lint, format, typecheck**

Run: `make -C acceptance-tests lint format typecheck`
Expected: clean.

- [ ] **Step 5: Commit**

```bash
git add acceptance-tests/
git commit -m "test(qc-inspection): keep the scan button in view, and open the camera from home"
```

### Task 2: Pin the scan button on phones (frontend, `frontend-engineer`)

**Files:**
- Modify: `frontend/src/app/features/qc-inspection/qc-inspection-page.ts` (template: move the
  button into a wrapper after the data sheet only if CSS can't escape the header; see the spec)
- Modify or create: `frontend/src/app/features/qc-inspection/qc-inspection-page.scss`
- Test: `frontend/src/app/features/qc-inspection/qc-inspection-page.spec.ts`
- Test: `frontend/a11y/accessibility.spec.ts` (add a scrolled-to-the-end `/qc-inspection` state at
  375×812, both schemes)

**Interfaces:**
- Consumes: nothing from Task 1. It must make Task 1's failing scenario pass.
- Produces: the scan button keeps the accessible name «اسکن QR تجهیز», and `#scanButton`'s
  `viewChild` still resolves to it.

- [ ] **Step 1: Write the failing unit tests in `qc-inspection-page.spec.ts`**

- `it('has exactly one «اسکن QR تجهیز» button')`: `getAllByRole('button', { name: 'اسکن QR تجهیز' })`
  has length 1.
- `it('puts the scan button in the pinned scan bar')`: the button sits inside the element that
  carries the pinning class (name it `qc-inspection__scan-bar`). This pins the structure that the
  CSS depends on.
- Keep the existing focus-restore and `?scan=true` tests green and unchanged.

- [ ] **Step 2: Run them and see the second one fail**

Run: `make run-unit-tests`
Expected: FAIL on «puts the scan button in the pinned scan bar».

- [ ] **Step 3: Implement the scan bar**

Wrap the single button in `.qc-inspection__scan-bar`. In the page's SCSS, use a container query on
the page column below 40rem: `position: sticky; inset-block-end: 0` (fall back to `fixed` only if
sticky doesn't hold inside `mat-sidenav-content`), full width, `--mat-sys-surface` background, a
token divider on the block-start edge, `--cablan-space-*` padding plus
`env(safe-area-inset-bottom)`, and page bottom padding at least the bar's height. At 40rem and
wider, the button looks exactly as it does today in the page header.

- [ ] **Step 4: Run the unit tests and the a11y audit**

Run: `make run-unit-tests`, then the frontend's a11y audit as described in `frontend/CLAUDE.md`
(phone width 375×812, both schemes, including the new scrolled state).
Expected: PASS, with no sideways scroll and no contrast failures.

- [ ] **Step 5: Look at it**

Open `/qc-inspection` at 375px with 30 equipment, scroll to the end, and confirm the button is
pinned and the last card is readable above it. Do the same at 1280px with the drawer open and
confirm the header is unchanged.

- [ ] **Step 6: Re-run Task 1's scenarios**

Run: `make -C acceptance-tests run ACCEPTANCE_PATHS="specs/home/role-based-home-page.feature specs/quality-control/recording-qc-execution.feature"`
Expected: all PASS.

- [ ] **Step 7: Commit**

```bash
git add frontend/
git commit -m "feat(qc-inspection): pin the scan button to the bottom of a phone screen"
```

### Task 3: Definition of done (orchestrator)

- [ ] **Step 1:** Run `make run-guardrails`. Expected: all green. Fix with `make fix-violations` if
  needed, and re-run.
- [ ] **Step 2:** Confirm that the feature files have no `@task-qc-scan-button-always-reachable` or
  `@planned` left on these two rules, and that the planned steps file is gone.
- [ ] **Step 3:** Run the acceptance suite, either in full or as a scoped CI run that covers the
  floor `make acceptance-scope` prints (add `home` and `quality-control` if they are missing). List
  the floor, any added areas and the run's link in the `feat` commit body and the final report.
