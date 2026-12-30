# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

The black-box BDD acceptance suite (Cucumber + Serenity/JS + TypeScript) for `../backend` and `../frontend`, written with
the **Screenplay Pattern**. Invoke `handbook:screenplay-guideline`, the authority on its structure and anti-patterns,
before writing automation, and `handbook:test-guideline` for black-box test design.

**It reaches the system through two doors only**: HTTP to the backend, and a browser pointed at the frontend. No code
imported from either, no direct database access. A precondition that can't be set up through one of them doesn't get set
up.

It runs against the **test stacks**: the backend on 3001, and the frontend on 4201, which proxies `/api` to it. The
testing endpoints it depends on (`testing/truncate`, `testing/clock`, `testing/finance/*`, the `legacy-*` ones) exist only
at `NODE_ENV=test`, so a run can never truncate a developer's data. The frontend has no such switch: what keeps it honest
is `API_PROXY_TARGET`.

**The text of `specs/**/*.feature` is agreed.** An ambiguous or wrong scenario is a question for the caller, not an edit.

## The areas and their notes

One line per area; the details are in its file. **Read an area's file before working on its features, steps, page objects
(`screenplay/ui/`) or context modules (`screenplay/common/`)**: it loads by itself only when a file beside it is read. A new
trap goes there, and this table changes only with a new area.

| Area | Door | Notes |
| --- | --- | --- |
| audit-logging | API, except reverting a bulk import on the page | [notes](screenplay/audit-logging/CLAUDE.md) |
| authentication | logging-in by the voice, registring-user API throughout | in the code's comments |
| bom-analyzing | dashboard, edit details and re-sampling by the voice; approving-bom and the dashboard's score API | [notes](screenplay/bom-analyzing/CLAUDE.md) |
| bom-registration | by the voice, but refusals because a record is in use go through the browser | [notes](screenplay/bom-registration/CLAUDE.md) |
| bom-reporting | UI; preconditions API | [notes](screenplay/bom-reporting/CLAUDE.md) |
| finance | by the voice; Nosa's side through `testing/finance/*` | [notes](screenplay/finance/CLAUDE.md) |
| home | UI: the page and the main menu are the point. Role changes and access to a list API | in the code's comments |
| maintenance-management | by the voice; plain «… انجام … را ثبت می کند» and the whole maintenance history API | [notes](screenplay/maintenance-management/CLAUDE.md) |
| planning | by the voice | [notes](screenplay/planning/CLAUDE.md) |
| quality-control | API for nearly everything; UI only where the sentence is about the screen | [notes](screenplay/quality-control/CLAUDE.md) |
| shift-scheduling | by the voice; «شیفت های روز …» and the attempts of other roles API | [notes](screenplay/shift-scheduling/CLAUDE.md) |

"By the voice" is the rule of the next section.

## Which door a step goes through

The suite is **blended**: the browser where the browser is the point, HTTP everywhere else.

**Grammatical voice is the signal.** A passive `Given` («اینکه یک جز در سیستم ثبت شده باشد») only needs to be true, so it
takes the API. An active `When` («{actor} جز جدیدی … ثبت می کند») demonstrates how, so it drives the browser. The two voices
match different expressions, so the split happens in the step definitions, with no `@ui` or `@api` tags. Facts a `Then`
states about the system are read over the API, and what it says is shown is read on the page.

**It is a signal, not a law.** A backend rule with no screen as its point stays on the API even when phrased actively: an
attempt a role may not make («… تلاش می کند …»), or the dashboard's score, which the page doesn't show. And a passive
`Given` uses the browser when the state lives only on a page, such as an open preview.

**An open dialog hides the page from role locators.** Angular CDK marks everything behind a `mat-dialog` as `aria-hidden`,
and `By.role` skips that. A daily BOM registered in the browser leaves its preview open, so a step that reads the `/boms`
list next closes the preview first or reads the API.

## Rules every area shares

- **A daily BOM can only be registered for a defined order that holds its MI code.** API preconditions go through
  `register-bom.ts#RegisterBomAndRememberIt`, which defines the order first. The exception is `RegisterLegacyBomAndRememberIt`:
  its test-only endpoint skips the rule, and it defines no order. A registration in the browser, or an edit to a
  new order number, calls `planning/define-order.ts#defineOrderAsTheSystemAdminUnlessDefined` itself.
- **Every edit of a daily BOM carries a reason** (`common/edit-reason.ts`). A step that names none gives
  `ROUTINE_EDIT_REASON`; one that forgets gets a 400 `edit-reason-required`, or a dialog that stays open.
- **A read must not share the acting actor's last response.** Status checks read `LastResponse` of whoever performs them,
  so a lookup between a request and its check turns a 201 into the lookup's 200. Read through `common/observer.ts`:
  `readAsTheSystemAdmin` inside an `Interaction`, `performAsTheSystemAdmin` from a step, and
  `performAsAnObserverOtherThanTheActor` where یاشار may be the actor.
- **A `When` or a precondition that sends a request asserts its answer.** Otherwise a refused one passes, and a later step
  fails for a reason that has nothing to do with it. An attempt meant to be refused leaves the answer to its `Then`.
- **A check of absence first needs the page, or the API, to have answered.** An empty page and a refused list hold
  nothing either.
- **Givens a scenario repeats from its Background are idempotent.** An «… unless registered» precondition asks the system,
  never a module-level registry: that outlives the scenario, but the database doesn't.
- **Never define a generic «پیغام {string}» step.** It makes every more specific message step ambiguous.
- **A request field that is removed is searched for here until nothing is left**, in fixtures and in tables too: the backend may
  ignore or refuse the leftover.

## Commands

`make help` lists the targets. Everything runs in Docker. What it doesn't say:

- **`make run` needs this container (`make up`) and both test stacks up**, the frontend's by its `test-up`. The root
  `make run-acceptance-tests` starts them in the right order; [docs/ci.md](../docs/ci.md#the-integration-suite) says why `up` won't do.
- **A part of the suite**: `make run ACCEPTANCE_PATHS="specs/finance specs/x.feature:12"`, relative to this directory.
  `ACCEPTANCE_SHARD=2/6` runs one shard (1-based) of everything or of that selection; CI runs 6. The root target takes both.
- **By hand it needs `-p selected`** (`npx cucumber-js -p selected specs/….feature:7`, inside `make sh`). The default
  profile adds the path to all the others, and the whole suite runs behind an easy-to-miss warning. Tag filters need no
  profile.
- **`make check-steps` proves that every step has exactly one definition** and that every feature parses. It leaves
  `@wip` scenarios out, and needs no stack.
  A plain `--dry-run` proves neither, since it exits 0 on undefined and ambiguous steps.
- `npm test` fails outright without `.env`. The `npx` forms get the variables from Compose, so they work only inside the
  container.
- **`lint`, `format` and `typecheck` need nothing running.** The first two cover only the `.ts` files under `screenplay/`,
  `step-definitions/` and `support/`. ESLint runs Prettier as a rule, so `make fix-lint` formats too, at 80 columns.
  Don't use `make npm lint`: it runs the linter twice.
- **With `CABLAN_HEAVY_CHECKS_IN_CI` set**, `run` and the living-documentation targets refuse, `up` starts nothing and
  `build` builds only the light `check` image, which has no browser and no Java. Dispatch CI instead.
- **Diagnose a failure from the raw results**, and pass it on by the scenario's title and its outline row, never by the log's
  line number alone: [docs/ci.md](../docs/ci.md#diagnosing-a-failed-run).

### Pending scenarios, and what `@wip` actually means

| State | Marker | In the living documentation? |
| --- | --- | --- |
| The **business** hasn't settled it | `@wip` | **No**: `npm test` leaves it out, since unagreed behaviour must not be published as a description of the system |
| Agreed, **not automated yet** | no tag; step definitions that `return 'pending'` | Yes, as Pending |
| Agreed, **not built yet** | `@planned` | Yes, as Pending |
| Agreed and automated | no tag | Yes, with its result |

- **"Not automated yet" is no reason for `@wip`**, and removing that tag is a business decision.
- **`@planned`** on a scenario, rule or feature makes the first `Before` hook return `'pending'`, so nothing is set up and
  nothing runs. `@task-<slug>` only names the backlog task. Both go when the scenario is automated. New wording still
  needs a step definition that returns `'pending'`, or `make check-steps` fails.
- **Never leave a scenario undefined.** `strict: false` in `cucumber.cjs` tolerates pending steps only. Watch the exit
  code, not the summary: Serenity prints an undefined step as pending too.

## Architecture

| Folder | Layer | What is in it |
| --- | --- | --- |
| `specs/` | Specification | Gherkin by feature area, not by backend module |
| `step-definitions/` | | one `<feature>.steps.ts` per feature; `common.steps.ts` at the root for steps areas share, `<area>/common.steps.ts` for those within an area, `*-fixtures.steps.ts` for a large background |
| `screenplay/<area>/`, `screenplay/common/` | Domain | tasks, questions and fixtures |
| `screenplay/ui/`, `support/` | Integration | Lean Page Objects; the cast, config, parameter types, hooks and clock record |

A layer depends only on itself or the one directly below. **A step definition never touches `screenplay/ui/`**: if a task
needs a page object that doesn't exist yet, add that first.

**The same sentence with two meanings has one definition.** Cucumber matches by text alone, and a second definition is
ambiguous, which always fails. So:

- **Before adding a step, look for it elsewhere**, Background steps above all. One that areas share is in
  `step-definitions/common.steps.ts`. Within an area the owning feature's file holds it, and the others say so in a comment.
- **A flag in `screenplay/common/` tells the meanings apart** where an earlier step decides it: the `*-context.ts` modules
  and `edit-target.ts`. All areas share them, so a step that relies on one needs the step that sets it before it. **Every
  owning step sets it explicitly**, the default value too: some flags are reset before each scenario and some aren't, so
  don't rely on it. Add a module for a new meaning rather than another value to an existing one.
- **The keyword tells them apart** where the sentence is a precondition in one place and an outcome in another: a
  `BeforeStep` hook reads `pickleStep.type`, which an «و» line inherits. It needs no earlier step, so prefer it when it is
  enough. `step-definitions/common.steps.ts` has an example.
- «{actor} وارد سیستم شده باشد» does neither: it checks the login if that actor just tried one in the browser, and
  otherwise logs them in.

**The files and the QR decoding are real; only the camera is fake.** An export check reads the downloaded workbook (`common/downloads.ts`), an upload answers
the browser's file chooser (`common/uploads.ts`), and a scan decodes a QR drawn on a fake camera (`common/fake-camera.ts`).
That one tries the code in all 8 mask patterns, because the decoder fails on some of them: **a wait on a scan needs more
than 6 s**.

`common/task-depending-on.ts` is the way out when a task's activities depend on something the actor must find out first.

### Time: one clock for the backend and the browser

The test backend's clock is frozen and only the suite moves it: at `scenarioStartInstant` before every scenario, then with
the tasks in `common/clock.ts`.

- **Move the clock first, then log in.** A token's times come from the clock at login.
- **A forward jump expires every API session issued before it.** «امروز … باشد» and «اکنون … باشد» renew the session of the
  actor in the spotlight, and the second یاشار's too (`personas.ts#renewTheSessionInTheSpotlight`). Any other actor logs in
  again. Browser tasks log in afresh by themselves.
- **«اکنون «1403/06/15» ساعت «10:00» باشد» is Tehran time**, as the backend writes its edit headings.
  `parseJalaliDateTime`, which the older fixtures use, reads the same text as UTC. The two are separate on purpose.
- **1403 is before `scenarioStartInstant`**, so freezing there moves the clock back, and what the background registered is
  later than "now". A range up to today doesn't hold it.
- **`support/system-clock.ts` records what the clock reads**, because the backend has no endpoint that says. Any new way of
  moving the clock updates it.
- **The browser needs the same clock**, or it drops every token as expired and each protected page goes to `/login`: every UI
  scenario then fails waiting for its heading. `LogIn.using` synchronises it.
- **`LetTimePass` doesn't move a browser that is already open.** A scenario about the page's own expiry check, or its
  "today" after a move, calls `SyncBrowserClockWithTheSystem` again.

### Lean Page Objects

- **They locate elements and report what they say. Nothing else**: no assertions, no tasks, no driver.
- **One per page per area that drives it.** `boms-page.ts` and `bom-reports-page.ts` both describe `/boms`, and
  `standard-boms-page.ts` and `standard-bom-reports-page.ts` `/standard-boms`. Such a pair shares the page heading, which
  has to stay in step. What every page has is in `app-shell.ts`, and the alert of every dialog in `dialog-alert.ts`.
- **Find an element by what a person reads**: a label, a button's text. The accessibility check protects those names and
  protects no class, so a locator that needs a class says so in its comment.
- **A locator written before its page exists is marked `ASSUMPTION`** in its comment. Only a suite run against the real page
  confirms it, and then the mark goes.

### Screenplay vocabulary, as implemented here

- **Actors are the people the feature names.** Each gets `CallAnApi`, `BrowseTheWebWithPlaywright` and `TakeNotes`, so the
  task decides the door. Each has their own notepad and browser context: **keep any per-actor secret, a token or a
  password, genuinely per-actor**, on the notepad and never in module state.
- **Personas** are in `common/personas.ts`, with their roles. یاشار is the System Admin, seeded by the backend under another
  name (`realNameFor`). The rest get their account at first login, remembered per scenario; whatever removes or renames
  an account clears that memo. Never remember a token or credentials across scenarios.
- **Name a task for its goal, and put the route in the method**: `RegisterComponent.using` drives the form and
  `RegisterComponent.viaApiUsing` sends the request. Assertions are tasks named `Ensure*`.
- Step definitions stay thin: they turn a Gherkin line into `actor.attemptsTo(…)`. What several areas use goes in
  `screenplay/common/`.

### Assertion conventions

- **One envelope check, then one distinguishing fact.** `EnsureProblemDetail(status, slug)` checks the whole RFC 9457
  envelope. Assert `type`, never `detail`, which is optional.
- **Assert the API as it is built, not as you wish it were.** A gap is reported, never papered over.
- **Through the UI, assert what the visitor sees**: a message, the page they stayed on, what is offered. Never a status code
  or a token.

### Waiting, and where it belongs

- **Every step that reaches into fresh markup waits for it first.** Angular loads each route after the browser's load event,
  so a `Click` straight after a navigation fails with `ListItemNotFoundError`. `WaitUntil` reads that as "not yet".
- **The wait belongs in the locate task**, not in the one after it: `Locate…Page` ends when the heading is visible, and
  `Open…Form` when the form's first field is.
- **Wait with `common/polling.ts#WaitUntil`, never `Wait.until`**: it polls every 100 ms, Serenity every 500.
- **`isVisible()` means on screen and not covered, not rendered.** It never becomes true for what is scrolled out of view,
  such as a row further down a dialog, nor for an **empty, unfocused Material text field**, whose label covers the input's
  centre. Wait for those with `isPresent()`; `Click` and `Enter` scroll and check the rest.
- **Wait for something to go with `isGone()`, never `not(isPresent())`**, which costs 250 ms each time. `isGone()` reads an
  empty list as gone at once, so use it only for what is known to have rendered. A single `Ensure.that(x,
  not(isPresent()))` isn't a wait and is fine.
- **Submitting a form means clicking and waiting for the answer**: the dialog has gone, or it shows an alert or any field
  error (`common/dialog-answer.ts`). Otherwise the next step races the request. **A new poll throws when neither
  comes** (`theDialogWasNotAnswered`). Two shared ones return silently after 5 s, so a request that was never answered
  shows only in a later step: the login's in `common/login.ts`, and
  `maintenance-management/maintenance-pages.ts#WaitForTheDialogToBeAnswered`, which qc-activity uses too. The loading
  waits of the report lists and the dashboard (`WaitForThe…ToSettle`) return silently as well.
- **In a new poll, decide "the dialog closed" by absence** (`common/is-gone.ts#hasVanished`), never by `isVisible()`: a field
  scrolled out of view looks the same while the request is still on its way. The daily-BOM form does so. Several older
  polls, such as the maintenance one above and the MI form's, still use `isVisible()`.
- **A `mat-select` has closed when its `listbox` is gone** (`common/choose-from-select.ts`). `aria-expanded="false"` comes when
  the closing starts, and a click during it is lost.

### Living documentation

`make run` writes one JSON file per scenario to `target/site/serenity/`, with a screenshot of each failing UI step.
`make render-living-documentation` turns those into `index.html` and runs no tests.

- **Results accumulate across runs.** If the counts look wrong, clear them with `docker compose exec app rm -rf target`: the
  container writes them as root.
- **The branding rewrites the rendered page** (`scripts/brand-living-documentation.mjs`), since the Serenity BDD CLI offers
  no template override. **After a bump of any `@serenity-js/*` package, render again and look at `index.html`**: the
  direction, the logo and a few translated labels. A change there fails silently.
- **Never translate the ALL-CAPS outcome words** (`PENDING`, `SUCCESS`): they are also CSS classes and sort keys. Before
  adding any word to the dictionary, find it in the rendered page and check that it is neither.

## Gotchas

- **Resource URIs have no leading slash**: `PostRequest.to('users')`. Serenity resolves them with `new URL()`, so `/users`
  drops the `/api` part and every request is a 404. `Navigate.to('/login')` is the opposite and right.
- **`actorCalled()` moves the spotlight**, and a step that names nobody acts as whoever has it. Where a step names someone
  who isn't the actor, use `{actorName}`, which gives the bare name. `{actor}` matches one Arabic-script word only. New
  parameter types go in `support/parameter-types.ts`.
- **`/` in a step pattern means "or"**, so «تایید/رد کننده» never matches itself. Escape it: `'تایید\\/رد کننده'`. Table keys
  and labels are plain strings.
- **A definition takes exactly as many arguments as its pattern captures.** Name an unused one `_actor`.
- **Read a number the page shows with `fromRenderedNumber`**, not `withLatinDigits`: the page groups thousands with «٬», and
  `Number()` of that is `NaN`.
- **The container shares the host's network**, so `localhost` works and a service name doesn't. It is also the only host the
  browser can use: [../frontend/CLAUDE.md](../frontend/CLAUDE.md#make-lint-accessibility) says why.
- **After a dependency change, run `docker compose up -d --renew-anon-volumes`.** `node_modules` is an anonymous volume that
  `make up` keeps, so `make run` fails with `Cannot find module`, while `lint` gets a fresh one and passes.
- **`playwright` stays on the minor that `@serenity-js/playwright` wants**, or a second `playwright-core` makes `tsc` reject
  `support/actors.ts`. A build that fails with `403 … not available in your location` needs `PLAYWRIGHT_DOWNLOAD_HOST`.
- **`@serenity-js/serenity-bdd` is patched** (`patches/`): it drops non-ASCII letters from ids, so a scenario named wholly in
  Persian vanishes from the report with no error. **On a bump**, check whether `dashify` is fixed upstream. If so, delete the
  patch. If not, rebuild the image at the new version and make it again with `npx patch-package
  @serenity-js/serenity-bdd`, which needs `git`, absent from the image.
- **Keep `@serenity-js/*` at 3.49.0 or later**: before it every activity paused 10 ms, 18 of the suite's 41 minutes.
- **`@cucumber/gherkin` is overridden to 42.0.0**, because the version Cucumber pins lacks Persian keywords the specs use,
  such as «قانون». Drop the override only once every package that needs it ships them.

## Environment

`.env` is copied from `.env.example`. **`support/config.ts` falls back to the dev backend on 3000 when `API_BASE_URL` is
unset**, and that one has no testing endpoints. `APP_BASE_URL` must stay on 4201: 4200 is wired to a database this suite
never truncates.
