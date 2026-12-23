# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Skills.** Invoke the ones that fit before writing code:

- `cablan-design-system` — **read first for anything that renders**: the `--mat-sys-*` /
  `--cablan-*` token lists, the `mat-*` component per pattern, the `make lint-styles` rules, and the
  design-system Gotchas. It is **ours** (hand-written, not in `skills-lock.json`, edit it as the
  design system changes) and **wins wherever the vendored skills disagree** — notably both of them
  recommend Tailwind; Cablan has none and wants none.
- `angular-developer` — vendored from `angular/skills`, pinned in `skills-lock.json`. Its `SKILL.md`
  routes to a `references/*.md` page per topic; read the one at hand rather than working from
  memory. Ignore `references/creating-services.md`'s `@Service()` — that decorator does not exist in
  the installed `@angular/core` 21.2.x; use `@Injectable`.
- `angular-new-app` — scaffolding only; this app exists. Its `ng generate` recipes still apply.
- `handbook:oop-guideline`, `handbook:test-guideline`, `superpowers:test-driven-development`,
  `frontend-design:frontend-design` (new UI or visual reshaping).
- `run` and `anthropic-skills:chrome-browser` (tools `mcp__claude-in-chrome__*`) — to look at the
  rendered page; `frontend-design`'s critique pass can't be done by reading templates.

Both Angular skills assume a host `ng`. There is none — it lives in the container's `node_modules`
(an anonymous volume; the repo is bind-mounted at `/app`, so generated files land on the host).
Translate `ng <cmd>` into `docker compose run --rm app npx ng <cmd>`; "run `ng build`" is
`docker compose run --rm app npm run build` — `make build` rebuilds the Docker image.

**The `angular-cli` MCP server** (root `.mcp.json`, `@angular/cli@21 mcp --read-only`) finds this
workspace on its own. Prefer its `search_documentation` (clamped to our major) over `context7`;
`get_best_practices` reads the _installed_ `@angular/core`, complementing the pinned skill;
`find_examples` answers "show me how". `--read-only` bars its `build`/`test`/`devserver` tools,
which would shell out to a host `ng` — building and testing stay in Docker. It must run on the host:
it sandboxes itself to host paths, which don't exist under `/app`.

## The design system

**Angular Material 21, themed with Material Design 3.** Colour, typography, shape and elevation are
CSS custom properties; component code references them and never authors a value. The skill has the
names and the component mapping; this is only the shape.

```
src/styles.scss          entry point; @use's the ten partials below
src/styles/_fonts.scss   @font-face for Vazirmatn, self-hosted from public/fonts/
src/styles/_theme.scss   the tonal palettes and the single mat.theme() call — THE source of every
                         --mat-sys-* token, plus the brand, conductor and --cablan-success colours
src/styles/_overrides.scss  the mat.*-overrides: button, field density, dialog, table, toolbar, …
src/styles/_tokens.scss  --cablan-space-*, the six type styles (--cablan-page-title …), page widths,
                         --cablan-app-bar-height, --cablan-measure, --cablan-duration-*
src/styles/_reset.scss   box-sizing, body, prefers-reduced-motion; zeroes h1–h3's margin, NOT h4 —
                         an h4 needs its own `margin: 0`
src/styles/_a11y.scss    the global :focus-visible ring, .skip-link, .visually-hidden
src/styles/_layout.scss  .stack / .stack--tight / .stack--hair, the .page column classes, .filter-bar,
                         and the table-cell helpers (.cell-end, .cell-id, .cell-actions)
src/styles/_dialog.scss  the dialog footer, icon tile and field-width rules shared by every dialog
src/styles/_stacked-table.scss  the phone layout for tables — see "Phones" below
src/styles/_pinned-actions.scss  a page's main action pinned to a phone's bottom edge — see "Phones"
design/tokens.json       a byte copy of the design system's token file (Prettier-ignored)
```

The design-system traps (`mat.theme()` not `define-theme()`, one theme covering both schemes, the
three literal-holding partials, restyling only via `mat.*-overrides`) are in the skill's
**Gotchas**. The one rule to repeat here: **never nudge a colour by eye.** `_theme.scss` must agree
with `design/tokens.json` (the Claude Design project _Cablan Design System 2_), and
`a11y/design-tokens.spec.ts` resolves every colour of that file in a real browser, in both schemes,
and fails on a mismatch — re-sync the file and fix the palette.

### Phones

**Every page has to work on a phone held upright (~360–390px), in Chrome and Safari, with every
action still reachable** — issue #41. A new page gets this by using the existing building blocks:

- **The page never runs wider than the screen.** `app.scss` gives `main`
  `grid-template-columns: minmax(0, 1fr)`; an implicit `auto` track grew to the routed page's
  min-content and the page scrolled sideways. That overflow shows up **inside
  `mat-sidenav-content`**, the app's scroll container — `document.documentElement.scrollWidth`
  stays equal to the viewport either way, so measure the scroller, not the document.
- **Tables fold into cards.** `app-data-sheet` puts `appStackedTable` (`ui/stacked-table/`) on its
  body: below 40rem of container width each row becomes a framed card (issue #163) — a 1px
  `--mat-sys-outline-variant` frame, `--mat-sys-corner-medium` corners, a gap before the next. Its
  first labelled cell is the card's **bold title**, its label not shown; every other labelled cell
  shows its label above a full-width value. The directive copies each header's text onto the cells
  as `data-label`; `styles/_stacked-table.scss` lays it out with a **container** query. It is CSS
  over the same DOM — the `<table>`, Material's explicit `role`s, every accessible name and the DOM
  order stay, which is what the acceptance suite's role-and-name locators and screen-reader table
  navigation depend on. A `.visually-hidden` header column (row actions) becomes the card's footer,
  under a divider; a sortable `th[aria-sort]` stays visible. A `matFooterRowDef` row (totals) folds into
  one more card, its cells labelled the same way. The title is positional and never
  reordered with CSS `order` (that would part visual from reading and focus order), so **a table
  whose first column isn't its identifier reads oddly as a card — put the identifier first.** **A
  table whose first column is an identifier number or code, a date or a time adds the class
  `table--labelled-title` to its `<table mat-table>`** (issue #169): its card title then shows the
  column's name small and muted beside the bold value («شماره سفارش ORD-5001»), on one line that
  wraps when the value is long. A name-titled table (products, equipment, users, activities) leaves
  it off. `/orders`, `/boms`, `/standard-boms`, the MIs, `/materials`, the pro-formas, the QC
  visits, a product's standard-BOM history, the materials import and the PM trend table carry it;
  each page's spec asserts the class, and `a11y/accessibility.spec.ts` measures it at 375px. A table
  outside a data sheet opts in on its own wrapper (the dashboard's lines do). Never restructure a
  table's markup for mobile.
- **A wide table's row actions are pinned** with Material's `stickyEnd`. Without it the trailing
  «عملیات بیشتر برای …» button is correctly named but off-screen.
- **`/boms` fits a 1280px window with the drawer open** (issue #131): its cells are condensed to
  `--cablan-space-2` a side, «تاریخ و زمان ثبت» shows the day over the time, and the actions cell
  stays one no-wrap line: «جزئیات», a small text «نمونه گیری مجدد» when offered, and the overflow
  menu, which holds «جزئیات ویرایش» (issue #135). Between the
  phone's cards and 58rem of sheet width (`@container stacked-table`) the `column--secondary`
  columns — «کنترلگر», «کد MI», «تایید/رد کننده» — step aside; the row's «جزئیات» says all three. The
  58rem sits under the ~61rem a 1280px window gives the sheet, which the acceptance suite's column
  check relies on. Between 58rem and 64rem the cells condense once more, to `--cablan-space-1` —
  see [The product tree](#the-product-tree).
- **A page's main action can stay in reach** (issue #160, `/qc-inspection`'s «اسکن QR تجهیز»; also
  `/orders`' «تعریف سفارش», for writers only — issue #166, where `[class.pinned-actions]` and the
  bar follow the same permission so a reader gets no empty strip):
  put `.pinned-actions` on the `.page` column and the action in one `.pinned-actions__bar` projected
  as `[pageHeaderActions]`. Below 40rem of column (a container query, so the drawer counts) the bar
  is **fixed** along the bottom edge — full width, 48px buttons, a `--cablan-space-16` bar plus the
  safe area — the column keeps that much room after its last card, and the header's actions row
  gives way (`page-header.scss`). It rises onto the back-to-top bar while that one shows (its host's
  `back-to-top--shown`). Still one button in the header's DOM, so its name, locators and focus
  restore see one element. **Fixed, not sticky:** vertically it is the _document_ that scrolls —
  `mat-sidenav-content` clips (`overflow: auto`) without scrolling, which defeats `position: sticky`
  for anything inside a page.
- **The app bar tucks away on a phone** (issue #171, design
  `../docs/superpowers/specs/2026-12-21-phone-top-bar-returns-on-scroll-up-design.md`). Below 60rem
  `AppShell` feeds the **document's** scroll position (a passive, non-capturing `scroll` listener,
  so a table scrolled inside a page or a dialog doesn't count) to `TopBarReveal`
  (`ui/app-shell/top-bar-reveal.ts`): within the bar's 56px of the top it is always shown; shown, it
  tucks once the page has gone 8px below the highest point reached; tucked, it returns once the page
  has come 8px above the lowest. Readings are clamped to the scroll range, so iOS rubber-banding
  reads as standing still. The toolbar then carries `toolbar--tucked` — never while the floating
  drawer or the account menu is open (both hang from the bar), and reset on every `NavigationEnd`.
  The bar is sticky on every width (below), slides by `transform`, and `:focus-within` overrides
  the tuck; it is never `hidden`, `inert` or `aria-hidden`. The floating drawer is fixed under it
  like the pinned one, so it opens in view mid-page. The top scroll padding (below) means a control
  scrolled into view while moving up lands below the returning bar. The token,
  `_overrides.scss`'s toolbar height and `APP_BAR_HEIGHT_PX` in TypeScript must stay equal.
- **A detail dialog can fill a phone's screen** (issue #165, `/orders`' «جزئیات سفارش»): open it
  with `panelClass: 'dialog--full-on-phone'` (`_dialog.scss`). Below 40rem of **viewport** — a media
  query, since the overlay sits outside every query container — the pane takes `100vw` × `100dvh`
  and `mat.dialog-overrides` lifts Material's caps (`container-max-width`, and
  `container-small-max-width`, its `100vw − 32px` under 600px) and corner. Material 21 writes no
  inline `max-width` unless the opener passes `maxWidth`, so pass none: an inline one would beat
  the 560px desktop cap too. The dialog's own stylesheet then makes its host a full-height column
  (head, the one scrolling `mat-dialog-content` with `max-block-size: none`, footer) — our classes
  only; the surface is already a flex column, so no `.mat-*` selector is needed.
- **A page description can shorten on a phone** (issue #166, `/orders`): `PageHeader`'s optional
  `descriptionDetail` is the part of the description that steps aside below 40rem of **viewport**
  (a media query in `page-header.scss`, since the header sits in no layout container). It follows
  the description inside the same `<p>` with no space between, so a desktop reads the one sentence
  it always did — start the detail with its own punctuation («؛ …»).
- **Everything else wraps** — page header, filter bar, data-sheet bar, dialog footers. Keep new rows
  wrapping (`flex-wrap`, `minmax(0, 1fr)`, `min-inline-size: 0` on text-holding flex children)
  rather than adding fixed widths.

Look at a new page at 375px before calling it done. If you screenshot with Playwright, avoid
`fullPage` at desktop widths: Chromium resizes the viewport to 1×1 and back, crossing the shell's
60rem drawer breakpoint and catching the drawer mid-animation. Use a tall viewport.

### Persian, RTL

`index.html` carries `lang="fa"` and `dir="rtl"` — whole-app, never set per component. Material
mirrors every `mat-*` component off it through the CDK's `Directionality`. RTL is a layout concern:
mirror layouts and directional icons (a "back" chevron), don't just right-align text.
`make lint-styles` bans the physical properties (`margin-left`, `left`, `float`, `text-align`, …);
use the logical ones, and align with flex/grid. It cannot tell you an icon points the wrong way.

**Numbers a visitor reads are Persian digits** — `core/i18n/persian-numerals.ts`:
`formatPersianNumber` for a quantity (`Intl.NumberFormat('fa-IR')`, grouping and decimal mark
included) and `toPersianDigits` for text that must not be regrouped (a Jalali date). Templates use
the `persianNumber` pipe (`ui/persian-number/`). **Not `DecimalPipe`/`LOCALE_ID`** — Angular
localises separators only and emits Latin digits under `fa`; there is deliberately no `LOCALE_ID`
provider. **Identifiers keep Latin digits** (order numbers, MI codes, UUIDs), so an identifier a
visitor _types_ for the API goes the other way through `toLatinDigits` (Persian and Arabic-Indic →
Latin; the dashboard's number searches, in `BomDashboardGateway`). Material's own chrome
is Persian via `PersianPaginatorIntl` and `PersianDatepickerIntl` (`core/material/`).

**A Rial amount a visitor types gets `appRialAmount`** (`ui/rial-amount-input/`, issue #178) on its
`type="text"` input: the digits group in threes, in Persian digits, while they are typed or pasted
(«۱۲۵٬۰۰۰٬۰۰۰»), and the caret keeps its place among them. Text that isn't a whole number stays as
typed, so the field's own validation still explains it. Build the opening value in the model with
`formatPersianNumber`; the directive leaves it alone. Bind it (`[appRialAmount]="…"`) where the input
sometimes holds something else: a percentage or a number of days is never grouped.

**Dates are Jalali, in the viewer's own time zone.** `provideJalaliDateAdapter()`
(`core/material/jalali-date-adapter.ts`, registered in `app.config.ts`) makes every
`mat-datepicker`/`mat-timepicker` a Jalali calendar and a 24-hour clock via
`ngx-material-date-fns-adapter` + `date-fns-jalali`; its pinned formats are commented there
(`monthYearLabel: 'LLL uuuu'` is load-bearing). `core/date/jalali-datetime.ts` only _formats_
(`۱۴۰۳/۰۴/۰۱ ۰۸:۳۰`); the pickers read and write through the adapter — keep one calendar
implementation. Inputs use `app-jalali-datetime-field` (calendar, clock, «اکنون») and
`app-date-range-presets`; `core/date/date-range-form.ts` is the shared signal-form schema. The API's
instants stay ISO. **Date and time inputs take no typing** (issue #52): both are `readonly`, set in
the component after first render because `[formField]` owns the attribute (NG8022) and the field's
own `readonly()` rule would skip validation. Clicking an input opens its picker, ↓ opens it from the
keyboard, Delete/Backspace clears the bound. `[withTime]="false"` makes it a **calendar day alone**
(no clock, no «اکنون»; `timeLabel` then unneeded) — the PM plan's «اولین موعد». `[notBefore]` (a
local midnight, e.g. `tehranToday()`) closes every earlier day in the calendar — reactivation's
«اولین موعد تازه». It is a `matDatepickerFilter` set on the datepicker input **from code**, not
`min`: `[formField]` claims `min` (NG8022), and a `[matDatepickerFilter]` binding beside
`[formField]` makes the type checker read the form's numeric `min`/`max` into the datepicker's and
refuse the template. It only guides the pick — the form's own schema still says why an earlier day
is wrong.

**Calendar dates are not instants.** A PM due date crosses HTTP as ISO `YYYY-MM-DD` (the Tehran
day); `core/date/calendar-date.ts` converts both ways through the date's _local_ fields
(`toIsoCalendarDate`, `formatJalaliCalendarDate` → `۱۴۰۵/۰۷/۰۱`). Never `new Date('2026-09-23')` or
`toISOString()` for one — that is UTC midnight, the previous day west of Greenwich.

**Search is normalised, nothing else.** `core/i18n/search-normalizer.ts` (`normalizeForSearch`,
`matchesSearch`) folds Arabic/Persian letter variants, digit scripts, ZWNJ, tatweel and diacritics
so a value stays findable. Never display or send the folded text.

#### Naming the MI

An MI has one name in the UI (issue #167, design
`docs/superpowers/specs/2026-12-20-unify-mi-naming-design.md`); «دستور ساخت» is not used. Classify
any new text by this table:

| Kind of text                                                                                                                                                                         | Rule                                    | Examples                                                                                      |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------- | --------------------------------------------------------------------------------------------- |
| Visible label of the thing: menu entry, page, tab or sheet title, dialog heading, button, menu item, field label, column header, filter label, audit record type or field, tab title | «روش تولید (MI)» / «روش‌های تولید (MI)» | «مدیریت روش‌های تولید (MI)», «ثبت روش تولید (MI)», «تعداد روش تولید (MI)»                     |
| Add action                                                                                                                                                                           | «افزودن روش تولید (MI)»                 | the MI page, a product's MI tab, an order's details and its add dialog                        |
| Sentence: message, description, empty state, hint, error, confirmation body, offer question                                                                                          | «روش تولید», never «(MI)»               | «دست کم یک روش تولید انتخاب کنید.», «هیچ روش تولیدی ثبت نشده است.»                            |
| A sentence quoting a label                                                                                                                                                           | quotes the label as it is               | «… فیلتر «روش تولید (MI)» در دسترس نیست.»                                                     |
| Number only: a column, field or message about the code itself                                                                                                                        | «کد MI»                                 | the standard BOMs' and daily BOMs' «کد MI» columns, the daily-BOM and MI forms' «کد MI» field |
| Accessible-only names (`aria-label`s not shown as text), filter options                                                                                                              | unchanged                               | «عملیات روش تولید <code>», «دارای روش تولید» / «فاقد روش تولید»                               |

A field that offers code **and** product («1001 — کابل 2.5», the order form's and the add dialog's)
names the thing, so it is «روش‌های تولید (MI)» / «روش تولید (MI)»; one listing codes alone stays «کد
MI». A label used in a Playwright `RegExp` must escape its parentheses.

## Monorepo integration

An Angular 21 app (project `cablan-frontend`), one subproject of the monorepo — **read the root
`../CLAUDE.md` for the cross-cutting picture** (one-way contract, CI, guardrails). Everything runs
in Docker via the `Makefile` (one `app` service, `node:24-bookworm-slim`):

- `make setup` — create `.env`/`.env.test` from their examples (a prerequisite of most targets).
- `make up` / `make down` / `make restart` — both dev servers (`ng serve`, :4200 and :4201); `up`
  waits until each serves (dev only when `CABLAN_HEAVY_CHECKS_IN_CI` is set — see Two stacks). `make ps` shows them.
- `make lint` / `make fix-lint` — ESLint (`ng lint`); bare is read-only, `fix-` writes.
- `make lint-styles` / `make fix-lint-styles` — stylelint, the design-system gate (below).
- `make format` / `make fix-format` — Prettier, including this file.
- `make run-unit-tests` — Vitest (jsdom), once. `npm test` pins `--watch=false` so the target and CI
  don't hang; watching is `npm run test:watch`. Keep that flag.
- `make lint-accessibility` — the browser gate; see [Accessibility](#accessibility).
- `make logs`; `make sh` and `make npm <script>` **exec into the running container** — they need
  `make up` first.

Every check but `lint-accessibility` runs in a throwaway container
(`docker compose run --rm app npm run <script>`) needing nothing up. Make targets are
verb-object (`fix-format`); the wrapped npm scripts keep the colon (`format:fix`). A _new kind_ of
check needs a root target, a CI job and a `run-guardrails` line — `lint-styles` and
`lint-accessibility` are the worked examples.

### The design-system gate

`make lint-styles` runs stylelint over `src/**/*.scss` (`stylelint.config.js`, each rule commented)
and makes it impossible to hand-author a colour, spacing, radius or type value, `!important`, a
`.mat-*`/`.cdk-*`/`::ng-deep` selector, or a physical property. Two holes CSS linting can't see are
closed in `eslint.config.js` as part of the same gate: `component-max-inline-declarations` with
`styles: 0` (no inline `styles:` — stylelint can't parse CSS in `.ts`; inline _templates_ stay
allowed) and `template/no-inline-styles` (no `style="…"`; `[style.x]` bindings are fine). Weakening
either reopens the stylelint gate. Token rules are `disableFix: true` — a guessed token is worse
than an error — so fix those by hand from the skill's tables.

### Two stacks

One image, two Compose projects; `up`/`down` act on both.

|                    | dev                          | test                                   |
| ------------------ | ---------------------------- | -------------------------------------- |
| Compose project    | `cablan-frontend`            | `cablan-frontend-test`                 |
| Files              | `docker-compose.yml`         | `+ docker-compose.test.yml`            |
| Env file           | `.env` (from `.env.example`) | `.env.test` (from `.env.test.example`) |
| Published port     | 4200                         | 4201                                   |
| `API_PROXY_TARGET` | backend dev, `:3000`         | backend test, `:3001`                  |

**Heavy checks can be CI-only on a machine.** When `CABLAN_HEAVY_CHECKS_IN_CI` is set to anything
non-empty, `lint-accessibility`, `test-build` and `test-up` refuse (stderr message, the recipe exits 1, so make exits 2, before any
`docker` command), and `up` starts the dev stack only, printing a skip notice for the test one.
Empty or unset is the behaviour described everywhere else. The guard is the `HEAVY_GUARD` variable in
the Makefile, repeated as the first recipe line of each heavy target; override it for one command
with `CABLAN_HEAVY_CHECKS_IN_CI= make <target>`.

**The image is named `cablan-frontend-dev`** (`image:` on `app`), so the dev stack, the test stack
and any extra project (`cablan-frontend-i<N>`, a worktree's) share one image instead of each
building its own. The `a11y` service's image stays unnamed. `up` passes `--renew-anon-volumes`,
because one shared image otherwise meets a stale anonymous `node_modules` volume left by an earlier
build; the price is that `/app/.angular` (the Angular cache, also an anonymous volume) starts cold
after every `up`, so the first `ng serve` rebuilds from scratch.

`make test-up` / `test-build` / `test-down` / `test-setup` target the test stack alone. `test-build` builds the test image without starting it. It exists because the
acceptance suite drives the backend's **test** stack (truncated between scenarios); two stacks let
that and development coexist. Only the host side of the port moves (`${APP_PORT:-4200}:4200`), so
the healthcheck and `A11Y_BASE_URL` need one value. **No `NODE_ENV` switch** — nothing in
`ng serve` reads one; don't add one to "match" the backend. Everything else (`logs`, `sh`, `npm`,
`build`, `lint-accessibility`, the `run --rm` checks) uses the dev stack; there is no `test-reset`.

## The API client is generated — never hand-write it

orval (`client: 'angular'`) generates services and models from `api/openapi.json` into
`src/app/api/` (**gitignored**, rewritten by npm's `prestart`/`prebuild`/`pretest`/`pretest:watch`/
`prelint`/`prelint:fix` hooks — you never run the generator yourself). Never edit `src/app/api` or
`api/openapi.json`: the contract is refreshed only by `make sync-api-contract` at the monorepo root
and `make lint-api-contract` compares it byte-for-byte (hence `.prettierignore`). The root
`.claude/hooks/guard-generated-files.sh` refuses hand edits to both, and to the vendored skills and
`skills-lock.json`. `orval.config.ts` is the hand-written knob, with two deliberate settings:

- **`retrievalClient: 'httpClient'`, not `'httpResource'`** — the latter is still experimental in v21
  and GET-only. A read that wants a signal wraps the Observable in `rxResource()`.
- **No `baseUrl`.** Routes stay relative (`/api/users`); `proxy.conf.mjs` forwards `/api/**` to
  `API_PROXY_TARGET` (`host.docker.internal`, since the backend is another Compose project) — the
  only place the backend's address appears, and why everything stays same-origin with no CORS.
  `.mjs` because JSON can't read the environment; not `environment.ts` + `fileReplacements`.
  `docs/environment-troubleshooting.md` has the full reasoning, and the fixes for `orval: not found`
  (a stale anonymous `node_modules` volume) and a fresh clone's unresolved `src/app/api` imports.

The generated tree is root-owned on the host (written by the container): `git clean`/`rm -rf` need
`sudo` or `docker compose run --rm app`. The Angular cache lives in an anonymous volume
(`/app/.angular`) so the two dev servers don't race on it.

### Gateways: how features reach the API

**Features never inject a generated service.** Each domain has a gateway in `core/<domain>/` —
`core/users/users-gateway.ts`, `core/boms/boms-gateway.ts` and `bom-report-gateway.ts`,
`core/identity/auth-gateway.ts`, … — that wraps the generated service and maps its all-optional
response types to `App*` interfaces (`AppUser`, `AppBom`, …) with every field present. Features
consume the `App*` types; they may import request DTOs and enums from `api/model`. A new endpoint
means a gateway method (and its spec), not a feature-level `HttpClient` call.

**Server errors map per feature.** Each feature with a form has a `server-errors.ts`
(`features/materials/server-errors.ts` is the shape): it narrows the error with
`toProblemDetails` from `core/http/problem-details.ts`, **branches on `type`** (the `PROBLEM`
vocabulary), never on `detail`, and returns signal-forms `ValidationError`s bound to the offending
field (`kind: 'server'`) or the form root. 403 is matched by status (the contract's 403 has no
`type`). Every message is written client-side in Persian; nothing echoes the API's text.

**A record other records use can be neither edited nor deleted** (issue #94): the API answers 409
`record-has-dependents` with `dependents` (`kind`, `count`, `names`). One formatter words it,
`recordHasDependentsMessage(error, 'edit' | 'delete')` in `core/http/record-has-dependents.ts` —
«امکان حذف این اطلاعات وجود ندارد، زیرا در ۱ محصول («کابل NYY») استفاده شده است.», kinds joined with
« و », a re-sampled daily BOM as its own clause, a `ProductFamily` as _having_ its products («زیرا این
خانواده ۲ محصول («…») دارد») — and answers `undefined` for anything else. Every
edit and delete mapper calls it first and puts the sentence at the form root / the confirmation's
banner, so it is the dialog's `role="alert"` and the dialog stays open (the acceptance suite reads it
there). Specs flush `recordHasDependentsBody()` from `core/http/testing/`.

**The System Admin's correction is the one exception** (issue #110): the name (and a material's
code) of a material, product, component, equipment or activity in use, and anything of an MI
(below), may be corrected, the change
carried into every related record and history. The edit routes take one optional
`applyToRelatedRecords`; the 409 above **is** the prompt. Every one of those five edit dialogs saves
(and `MiFormDialog`) through `CorrectionConfirmation.save(send, correctable, returnFocusTo)`
(`ui/correction-confirmation/`): it sends the edit without the flag; on a `record-has-dependents`
refusal, **only** when the role passes `canCorrectRecordsInUse` and `correctable` is true (the
dialog's own judgement: an activity's specialty unchanged; always true for an MI), it opens
`CorrectionConfirmationDialog` — stacked over the edit dialog, titled «اعمال در اطلاعات و سوابق
مرتبط», worded by `correctionConfirmationMessage()` (the same "where it is used" clause as the
refusal, plus that the change reaches every related record and history), «انصراف» / «تایید». «تایید»
re-sends with `withCorrection(body, true)` and the result is `'saved'`; anything else is
`'declined'` — nothing is sent, the edit dialog stays open with no message. Any other refusal (and a
refusal of the re-send, e.g. `material-code-taken`) is rethrown to the dialog's own mapper, so other
roles see exactly the refusal above. `returnFocusTo` is a field of the edit dialog, since its submit
button is disabled while the save is pending — **a plain field, never an `app-searchable-select`**:
focus opens its list, which then covers the fields below it and the error a refused re-send puts
there (the MI form returned focus to its product picker, and the acceptance suite's occlusion check
read the «کد MI» error under the open list as not shown; it uses «کد MI» now). Retired equipment nothing references answers
`equipment-retired` instead, so `EquipmentFormDialog` re-sends a System Admin's rename with the flag
directly — there is nothing related to confirm. `save` takes an optional fourth argument,
`{ beforeConfirming }`: a step of the edit dialog's own, run only once a correction is offered and
before the confirmation (`false` declines — nothing more asked or sent); whatever it gathers, the
dialog's `send(true)` closure reads (issue #136, below) — and `{ impact }`, a
`() => Observable<string>` called only when the confirmation opens: the dialog then shows a
`mat-progress-bar` («در حال بارگذاری سوابق اثرپذیر») while it loads, the sentence, then only
`CORRECTION_APPLIES_EVERYWHERE` in place of the "where it is used" clause; a failed read is a neutral
`.dialog-notice` (not an alert), and «تایید»/«انصراف» never wait for it (issue #147). Specs drive it with
`answerCorrectionConfirmation(answer)` / `askedToConfirm(spy)` from
`ui/correction-confirmation/testing/`, after `signInAs(role, httpMock)`
(`core/identity/testing/sign-in-as.ts`).

**An MI in use** (issue #136, moved from the product to the MI by the MI design,
`docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`; widened by issue #147,
`docs/superpowers/specs/2026-12-08-system-admin-full-mi-correction-design.md`) is the one correction
beyond a name: the System Admin may change its MI code, product and standard length, reorder, add,
replace and remove components and materials — all one correction, confirmed. The form disables
nothing; the at-least-one rules stay the form's own root error (and the API's 400s, worded the same).
`MiFormDialog`'s edit body
comes from `features/manufacturing-instructions/composition-edit.ts` (`toUpdateMiDto`): MI code,
standard length and product only when changed, and the whole composition in its order on screen.
Every row keeps the catalog id it opened with (`openedId`), so a row whose picker still names it is
**kept** (`{ componentId }` / `{ materialId }`), one naming something else is a **replacement** (the
new id plus `replacesComponentId` / `replacesMaterialId`), and a row with no opened id is an
**addition**; a line it opened with that no row holds is a **removal** (the body omits it). The
confirmation says what the correction affects: `impact` reads
`ManufacturingInstructionsGateway.dependents` (`GET /manufacturing-instructions/{id}/dependents`) and
words it with `correctionImpactSentence` (`correction-impact.ts`) — «این اصلاح روی ۱ آنالیز استاندارد،
۱ سفارش «ORD-5001» و ۲ آنالیز روزانه «ORD-5002»، «ORD-5003» اثر می‌گذارد.»: standard BOMs by count,
orders and daily BOMs by count and order number, an order a listed daily BOM names left out, empty
kinds left out, the last part joined by « و ». When
the edit adds lines (an added component's included), `beforeConfirming` reads the MI's standard BOMs
(`StandardBomsGateway.listOfMi`, `GET /standard-boms?manufacturingInstructionId=…`, inactive ones
included) and opens **`StandardWeightsDialog`** (`features/manufacturing-instructions/`) stacked
over the edit dialog; its answer rides on the confirmed re-send as `standardWeights: [{
standardBomId, componentId, materialId, weight }]` (`withStandardWeights`). An MI with no standard
BOM skips it. The dialog's markup is the acceptance suite's contract: titled «وزن استاندارد مواد
اولیه تازه» (`app-dialog-head`, so that is its name); one outline `mat-form-field` per added line ×
standard BOM, its `mat-label` exactly «وزن استاندارد {material} جز {component} آنالیز استاندارد
{registeredAt}» — the standard BOMs of one MI share its code, so each is named by when it was
registered, `formatTehranJalaliDateTime` (Tehran clock, Persian digits); `<label for>`, the unit
«گرم» a `matTextSuffix` outside the label; `type="text"` `inputmode="decimal"`, Persian digits and
«٫» read (`parseStandardWeight`); required and positive, a wrong field's `mat-error` «وزن استاندارد
را وارد کنید.» on submit, «ادامه» never disabled; footer «انصراف» (closes with nothing) / «ادامه».
`features/manufacturing-instructions/server-errors.ts` words `standard-weight-required` (the MI
codes of `missing`, each once), `mi-composition-duplicate-entry` and, as "reopen the form",
`mi-composition-entry-claimed-twice` / `manufacturing-instruction-composition-entry-not-found` at the
form root. **A product has no composition any more**: on an edit `ProductFormDialog` takes naming,
manual name and code only, and the `product-composition-*` problem types are gone.

**Authentication is not generated.** The `bearer` scheme is `accessTokenInterceptor`, registered via
`provideHttpClient(withInterceptors([...]))` in `app.config.ts` — see [Authentication](#authentication).

### File downloads

**The Excel exports are built by the API.** The report gateways call the `…/report/export`
endpoints with `{ observe: 'response' }` (the generated client already asks for a `blob`), and
`core/files/downloaded-file.ts` names the file from `Content-Disposition` (`content-disposition.ts`
decodes `filename*`). No spreadsheet library here, and none should come back.
**The one exception is `/pm-dashboard`'s «خروجی اکسل»** (issue #89): it has no API export, so
`followUpCsv` (`features/pm-dashboard/pm-follow-up.ts`) writes the follow-up table's filtered,
sorted rows as a CSV file Excel opens directly — UTF-8 with a byte-order mark (without it Excel
reads Persian as Latin-1), CRLF line ends, quoted where needed, Jalali dates and numbers in Latin
digits so the sheet can sort and sum. Still no library: a new export with its own endpoint goes
through the API like the others.
**The QR sticker PDF is the other client-built file** (issue #119, see [Production QC](#production-qc)):
`jspdf` plus ZXing's encoder, both `import()`ed only on a download. jspdf's optional
`html2canvas`/`canvg` paths pull in CommonJS modules, which is why `angular.json` lists
`html2canvas`, `raf`, `rgbcolor` and `core-js` in `allowedCommonJsDependencies` — the build is
otherwise warning-free; don't drop them, and don't widen the list for anything else.
`core/files/file-saver.ts` saves via a clicked `<a download>` on an object URL — keep it: a real
`download` event is what an automated browser can capture. Page specs substitute `FileSaver`; its
own spec stubs `URL.createObjectURL`, which jsdom lacks.

### Production image

`Dockerfile.prod` builds the app and serves `dist/cablan-frontend/browser/` from
`nginx:1.27-alpine`, which also reverse-proxies `/api/**` to `API_PROXY_TARGET` from one `server`
block (`nginx/default.conf.template`, rendered by the image's own `envsubst` entrypoint) — the same
single-origin trick as the dev proxy, so still no `environment.ts` and no CORS. In production
`API_PROXY_TARGET` is whatever reaches the backend from where the image runs, set at run time (it
defaults to `http://backend:3000` only so the image starts). `npm ci` runs none of the `pre*` hooks,
so the build stage calls `npm run generate:api` explicitly. `make build-prod`, `make prod-up`
(:8080), `make prod-down`; none touch the dev/test stacks.

**The production build enforces a 1 MB initial-bundle budget, and none of CI's ten checks runs
it** — the first to meet a breach is the staging deploy. Check it without building an image:
`docker compose run --rm --no-deps app npx ng build` (production is the default configuration),
then delete `dist/`. esbuild splits per file, not per export: a library file reached eagerly
carries everything any lazy page uses from it into the initial chunk. So an app-wide provider
naming a Material token pulls that component's whole file in (`MatDatepickerIntl` from
`app.config.ts` cost ~90 kB, which is why `ui/jalali-datetime-field` provides it now), and a new
lazy use of a file `@angular/cdk/a11y` re-exports grows the initial chunk too (`mat-tree`'s
`TreeKeyManager`, ~5 kB). Never raise the budget to fit.

### Installable app (PWA)

**Manifest only, no service worker — deliberately** (design
`docs/superpowers/specs/2026-11-17-installable-pwa-design.md`): Android and iOS install it and open
it `standalone`; nothing is cached, so no one is left on an old build after a deploy. Adding
`@angular/service-worker` is a new product decision, not a missing piece.

- `public/manifest.webmanifest` and `public/icons/` (192, 512, maskable 512, 180 apple-touch),
  generated from `public/logo.jpeg` onto `#fcf9f4` with `sharp` in a throwaway container — not a
  project dependency. Keep them opaque RGB (iOS fills transparency with black) and the maskable
  logo inside the central 80% circle.
- `index.html`'s manifest link carries `crossorigin="use-credentials"`: staging sits behind
  Authelia, which redirects a cookie-less manifest fetch. It also holds the two `theme-color`
  metas (surface, light and dark), `mobile-web-app-capable` and the `apple-*` tags.
- `nginx:1.27-alpine`'s `mime.types` has no `webmanifest`, so `default.conf.template` serves it as
  `application/manifest+json`, `no-cache` (a rename or new icon must reach installed copies).
- `src/app/pwa-manifest.spec.ts` pins the values, each icon's PNG size and the `index.html` tags.
- Icons are still fetched without cookies, so on staging Authelia blocks them (plain shortcut on
  Android, screenshot on iOS). Production is unaffected — not a bug.

### Testing

Test the code that _calls_ the generated client, not the client. In `TestBed`, provide
`provideHttpClient()` **and** `provideHttpClientTesting()` and assert through
`HttpTestingController`. Zoneless: never `fixture.detectChanges()` — act, `await
fixture.whenStable()`, assert (`src/app/app.spec.ts`).

**An `rxResource` request in flight holds `whenStable()` until it is flushed** — a spec that clicks
something which reloads a resource (a dialog closing `true`, a filter change) and then awaits
`whenStable()` before `expectOne(...).flush(...)` hangs for Vitest's 5s timeout, and the stuck
`TestBed` then fails unrelated spec files after it in the same worker. Act, then
`TestBed.inject(ApplicationRef).tick()`, flush, and only then `await fixture.whenStable()`. A child
whose resource starts after the parent's answer (a folder's records section) needs one more `tick()`
before its `expectOne`. Pages holding `app-jalali-datetime-field` need `provideJalaliDateAdapter()`
in the spec's providers.

**There is no `vitest.config.ts`, and one would be ignored**: `angular.json`'s `test` target is
`@angular/build:unit-test` with no options (`runnerConfig` defaults to `false`), giving Vitest on
jsdom. Runner settings go in `angular.json`.

**Import `describe`/`it`/`expect`/… from `vitest` explicitly** — `tsconfig.spec.json` has
`"types": []`. With `vitest/globals`, WebStorm resolves `it`'s type to `{}` (though `tsc` is clean);
don't reintroduce it.

## Directory layout

```
src/
  styles.scss, styles/         global stylesheet and its ten partials — see The design system
  app/
    app.ts, app.html, app.scss skip link, <app-shell> around <main><router-outlet>, the route live region
    app.config.ts              providers — router, HTTP + interceptor, Persian paginator, Jalali adapter
    app.routes.ts              the route table
    core/        singletons and cross-cutting concerns — no UI
      http/        accessTokenInterceptor, SKIP_AUTH / anonymous() (auth-context.ts), problem-details
      identity/    SessionStore, CurrentUserStore, AuthGateway, authGuard, guardedRoute, navigation,
                   permissions, testing/ helpers
      date/        Jalali formatting (instants and calendar dates), the date-range form schema,
                   `JalaliMonth`, `tehranToday`
      features/    FeaturesGateway and FeatureFlagsStore — the startup-toggled sections (see Finance)
      files/       downloads (FileSaver, Content-Disposition)
      forms/       shared signal-form validators (positiveNumber); submitOrRetry — submit() sends nothing
                   while the server's last refusal stands, so a retry with nothing edited needs it
      i18n/        Persian numerals, search normalizer, approval/role/active/PM-status labels
      material/    Material providers: Jalali date adapter, Persian paginator and datepicker intl
      users/ materials/ components/ products/ manufacturing-instructions/ boms/ standard-boms/
      orders/ bom-dashboard/ audit-log/
      maintenance/ one gateway per domain (plus material-weight-edit.ts in bom-dashboard/);
                   maintenance/ has six: equipment, maintenance-activities, pm-plans, pm-schedule,
                   pm-dashboard, pm-plan-import (issue #127)
      finance/     ProformasGateway (finance areas 0–3, ADR 0012), InvoicesGateway (area 3b),
                   CustomerAccountsGateway (area 4), SalesPlanGateway (area 6),
                   receipt-ref.ts and return-part.ts (what several of them map)
      qc/          production QC (issue #119): four gateways (qc-activities, qc-equipment,
                   qc-inspections, qc-executions), the QR payload, the QR sheet PDF, the
                   submission id (issue #132), the camera
                   adapter, interval and Tehran-time wording
    features/    routed pages, lazy, one folder per page group: page, dialogs, and `server-errors.ts` where it has a form
    ui/          presentational, route-agnostic components — reach for one before writing markup
    api/         GENERATED. Off-limits.
```

`features/`: `home`, `login`, `not-found`, `orders`, `boms`, `standard-boms`, `products`,
`product-classification` (see [Product classification](#product-classification)),
`manufacturing-instructions` (see [Manufacturing information](#manufacturing-information-mi)), `materials`,
`components`, `users`, `audit-log`, `bom-dashboard`, and the maintenance group `equipment`,
`maintenance-activities`, `pm-plans`, `pm-schedule` (see [Maintenance](#maintenance-cmms)), and the QC group
`qc-activities`, `qc-equipment`, `qc-inspection`, `qc-executions` (see [Production QC](#production-qc)), and `finance` (see
[Finance](#finance)). This mirrors the backend's
`framework/` vs `modules/<domain>/` vocabulary.

**A page may chain one feature's dialog into another's**, product → MI → standard BOM (issue #128,
reshaped by the MI design). Each offer is the generic `OfferDialog` (`ui/offer-dialog/`, data `{
question, acceptLabel }`, «خیر» / the accept label, closing `true` only on accept); the offers and
the chain live in `features/manufacturing-instructions/mi-offers.ts`. After a product is registered,
`ProductActions.offerMi` (see [The product pages](#the-product-pages)) asks `MI_OFFER` («… روش تولید تعریف کنید؟», «بله، افزودن روش تولید (MI)», only for
`canManageManufacturingInstructions`) and, on accept, opens `MiFormDialog` in create mode with
`lockedProductId` — the product shown as a plain «محصول:» line, no picker. Once an MI is registered
— from that offer or the MI page's «افزودن روش تولید (MI)» (`registerMi`) — it asks `STANDARD_BOM_OFFER`
(«بله، تعریف آنالیز استاندارد», only for `canManageStandardBoms`) and opens `StandardBomFormDialog`
with `{ mode: 'create', mis: [mi], lockedMiId }`, the MI shown as «روش تولید (MI): <MI code> — <product>».
That is why `ProductsGateway.register` and `ManufacturingInstructionsGateway.register` return the
registered record and both forms close with it in create mode (edit still closes with `true`).
A cancelled form registers nothing and offers nothing: a bare `mat-dialog-close` («انصراف», the
head's ×) closes with `''`, Escape and the backdrop with `undefined`, so a consumer tests for the
record itself (`typeof result === 'object'`), and a spec mocks a cancel with both.

**«تعریف … مشابه» is a pre-filled create, never an edit** (issue #133). The products, MI and
standard-BOMs row menus offer «تعریف محصول مشابه» / «تعریف روش تولید (MI) مشابه» / «تعریف آنالیز مشابه»
(same gating as each page's «افزودن …» button); each opens its form dialog in **create** mode with a
`source` (`ProductFormDialogData` / `MiFormDialogData` / `StandardBomFormDialogData`) that pre-fills
every field and the composition. A similar standard BOM is always for its source's MI (fixed, no
picker), weighing the MI's current lines with the source's weights. It saves through the ordinary create path, so none of edit mode's in-use locks or
System Admin correction confirmation apply, and a source in use is only read. A dialog opened from
a menu item passes `restoreFocus` the row's «عملیات بیشتر» trigger, since the item itself is gone.

`ui/`: `app-shell` (the visible shell — toolbar, breadcrumb, drawer), and the list-page kit — every
list page is `app-page-header` (its `[pageHeaderFact]` slot holds a fact belonging to the title, a record's
code) + `app-data-sheet` (search via `app-table-search`,
`app-filter-button`s, `app-active-filters`, the table, `app-error-banner` / `app-empty-state`, the
paginator); every dialog is `app-dialog-head` (or `app-confirm-head`) + content + `.dialog-footer`.
Also: `app-stat-tile`, `app-status-badge`, `app-type-tag`, `app-navigation-icon`,
`app-conductor-colours`, `app-copy-id-button`, `app-equipment-folder-card` (one equipment's folder on a shelf, a link to its
`[link]` named exactly by the equipment — `/pm-plans` and `/qc-equipment` share it),
`CorrectionConfirmation` and its dialog
(`ui/correction-confirmation/`, the System Admin's correction of a record in use — see
[Gateways](#gateways-how-features-reach-the-api)), `app-weight-difference` (a line's deviation from
standard as an arrow-and-colour pill: above red and up, below green and down; `[neutral]="true"` — the
dashboard's lines, issue #113 — drops the colour judgement and shows the direction words),
`app-approval-status-badge` (a daily BOM's review status as icon and word; its text is exactly
`approvalStatusLabel`), the fields
`app-jalali-datetime-field`, `app-date-range-presets`, `app-searchable-select`,
`app-password-visibility-toggle`, the multi-select filter `app-checkbox-filter-list` /
`CheckboxFilterDialog` (options are value/label pairs, so a technical value shows in Persian and
comes back as itself — see [The multi-select filter](#the-multi-select-filter)), `app-edit-history` (a daily BOM's «جزئیات ویرایش» as one `<ul>`, one `<li>`
per line — see [Daily-BOM edit details](#daily-bom-edit-details)), `app-specialty-group` (a `<section>` named by an `h3` holding exactly «برق», «مکانیک» or
«تخصص تعیین نشده», around a table — issue #108), `app-pm-status-badge` (a PM
occurrence's status as icon-and-word pill, labels from `core/i18n/pm-status-labels.ts`),
`app-equipment-status` («فعال» / «کنار گذاشته شده» as an icon-and-word pill, `role="status"` unless
`[announced]="false"` — a table row's pill is no live region), the `persianNumber` pipe, and the
`appStackedTable` and `appRialAmount` (`rial-amount-input`) directives. **Every dialog `<form>` carries `[appRevealFormErrors]="itsForm"`**
(`ui/reveal-form-errors/`, issue #131): after a submit settles invalid — refused as invalid at once,
or by the API — it scrolls the first error into view and focuses it: the form-level
`role="alert"` banner itself (made `tabindex="-1"`), or the control of the first field with a
`mat-error`. What was typed stays. A new form dialog adds it; a spec that clicks the submit button
(not one calling `onSubmit()`) sees it. A dialog that already knows a save will be refused says so up front in a
`.dialog-notice` (`styles/_dialog.scss`: tertiary-container, info icon, never `role="alert"` — the
alert stays the API's refusal).

**`app-back-to-top`** (`ui/back-to-top/`) is rendered once, by `AppShell`: past one screen of
scrolling, an opaque bar at the bottom edge holds «بازگشت به بالا». A page does nothing to get it. It is
a bar and not a floating button so that it never lies on a row's actions. Anything else fixed to the
bottom edge has to make room for it: the bar is exactly `--cablan-space-16` tall, and while it shows
its host carries `back-to-top--shown` — what `.pinned-actions__bar` reads to sit on top of it.

**The bar and the drawer stay on screen; only the page scrolls** (issue #173, design
`../docs/superpowers/specs/2026-12-21-desktop-fixed-top-bar-and-menu-design.md`; on a phone the bar
also tucks, see "Phones"). It is all CSS in `app-shell.scss`, on every width. `mat-toolbar` is
**sticky, not fixed** — no spacer, no reflow: nothing above it clips, as it sits outside
`mat-sidenav-container` — at `z-index: 2`, over the container's stacking context and under every
overlay. `mat-sidenav`, pinned or floating, is `position: fixed` from `--cablan-app-bar-height` to
the screen's bottom (Material's container sets no transform, filter or contain, so that is the
viewport), and a menu taller than the screen scrolls on its own in Material's inner container. The
**document stays the scroller** — `mat-sidenav-content` is not made one, so `scrollerOf`, the
back-to-top bar and `_pinned-actions.scss` hold as they were. `html` carries
`scroll-padding-block-start: var(--cablan-app-bar-height)` (`_a11y.scss`), so a control scrolled
into view (Tab backwards, a focused error, `scrollIntoView`) lands below the bar, and the bar's own
controls carry the same amount of negative `scroll-margin-block-start`: without it, focusing one
(the account menu handing focus back, say) scrolled the page up by hundreds of pixels, the bar being
inside that padding.

**On a computer a list's bar stays under the app bar, with the page's actions in the same band**
(issue #182, design
`../docs/superpowers/specs/2026-12-22-desktop-sticky-page-actions-and-filters-design.md`), for every
`app-data-sheet` in `main` from 60rem up (`WIDE`, `ui/app-shell/wide.ts`). A page does nothing to get
it; a dialog's sheets never do it. `ListBarStickiness` (`ui/list-bar-stickiness/`) measures the sheets
once a frame while the page scrolls or resizes and says which one's bar is stuck, at most one;
`DataSheet` (`data-sheet--bar-stuck`) and `PageHeader` (`page-header--actions-raised`) then turn their
own elements `position: fixed`. **Fixed, not sticky:** the shell and Material's tabs clip without
scrolling. Each control stays one element in its own DOM place.

- **Where the actions go** is `bandLayout`, a pure function: beside the bar's controls when all fits on
  one line, else at the free end of a wrapped bar's first line (`/boms` at 1280px), else on a line above
  the bar (`/boms` at 960px). They never cover a control or hang over the rows.
- **`z-index` inside `mat-sidenav-content`:** 1 for what a page lifts (Material's pinned columns, the
  bottom bars), 2 for the stuck bar, 3 for the raised actions, since the header comes before the sheet
  in the DOM. Page content above 1 would show through the band.
- The band's height is `--cablan-stuck-band-height` on `<html>`, which `_a11y.scss` adds to the top
  scroll padding.
- The header's actions slot is always registered and counts by its measured size, because most pages
  add their buttons only once the role or the data is known.
- `[sheetChips]` and a page's `.filter-bar` are not in the band. Sheets side by side (a product family's
  two orders) share one band, the last one's.
- **Give nothing around a sheet a `transform`, `filter` or `contain`**: the bar would be placed against
  it instead of the screen.

**A list read whole is paged in the browser** with `PagedRows` and `app-rows-paginator`
(`ui/paged-rows/`): 20 rows at first unless told otherwise (its third argument,
`initialPageSize`), 10/20/50 offered, no paginator for 10 rows or fewer. Give it the
_filtered_ rows and the signal of what they were filtered by: a new search starts from the first page,
while rows read again after an edit keep the page. Counts and empty states stay on the whole list.
`/orders`, `/materials`, `/components`, `/manufacturing-instructions`, `/equipment`,
`/maintenance-activities`, `/qc-activities`, `/users`, `/finance/proformas`, `/finance/invoices`, `/finance/customer-accounts`,
a customer account's receipts, returns and history, and `/finance/sales-plan`'s two tables and its figure dialog
use it, and, starting
at 10, `/pm-dashboard`'s two short tables and the two histories (`PmHistorySection`,
`QcExecutionHistory`). A list whose read can fail while its last rows stay on screen hides
`app-rows-paginator` itself during the error (`@if (!resource.error())`), or the paginator would
sit alone under the banner.

**Every button carries a leading icon** (issue #77) — text, outlined and filled buttons, menu
items, drawer entries. New ones are `<mat-icon appIcon="…" />` (`ui/icon/`, the `Icon` directive):
named line glyphs in one table, drawn as the `mat-icon`'s direct child so Material's button, menu
and list styles size and space it (a wrapper component would fall outside their `> .mat-icon`
selectors), and drawn already pointing the RTL way. Pick by meaning and keep the existing pairs —
«انصراف» `cancel`, «بستن» `close`, «ثبت» `check`, «ذخیره» `save`, «ویرایش» `edit`, «حذف…» `delete`,
«اعمال» `filter`, «اعمال بازه» `calendar-check`, «پاک کردن…» `clear`, «جزئیات» `details`,
«ماه قبل» / «ماه بعد» `previous` / `next`. The icon is
`aria-hidden`, so it never changes a button's accessible name. **A navigation entry's icon** comes
from `navigationIconFor` (`ui/navigation-icon/`), keyed by category `id` and page `path`; the drawer
uses it, and the home page's group tiles and shortcuts look the same tables up by id or path
(`categoryIconFor`, `pageIconFor`), a shortcut that starts a record showing `add` instead. A new
`navigation.ts` entry needs a line there, or `navigation-icon.spec.ts` fails on the fallback.
Icons are unique per entry, with one exception the spec allows: every «گزارشات» folder draws
`bar-chart` (quality control's `reports`, «فنی»'s `technical-reports` — distinct ids because the
drawer builds DOM ids from them)
document.

### The multi-select filter

**One dialog for every multi-select filter** (issue #113): `CheckboxFilterDialog<V>` around
`app-checkbox-filter-list`, opened by `/boms`, the dashboard's approval filters, `/standard-boms`
(booleans for «فعال») and `/audit-log` — no feature has its own copy any more. The list holds
`undefined` (unrestricted) or a set:

- **An unfiltered field opens with nothing ticked**, the summary line saying «بدون محدودیت — همه
  مقادیر»; ticking a value starts a selection of exactly it. A field already filtered opens with its
  values ticked («N مقدار انتخاب‌شده») — the dashboard's default «در انتظار تایید» included.
- **The search only decides what is shown** (`matchesSearch`, digits folded). Selections survive
  separate searches; every selected value, hidden or not, is a removable chip in the «انتخاب‌های
  فعلی» group (remove button «حذف «{label}» از انتخاب‌ها»).
- **The group checkbox names its scope** — «انتخاب همه», or «انتخاب همه N نتیجه جستجو» while
  searching (Persian digits) — and acts on the visible matches only.
- **Enter in the search box**: one match is added and the search cleared; several guess nothing and
  say «چند نتیجه یافت شد؛ مورد موردنظر را انتخاب کنید» in a polite live region; none changes
  nothing; an empty search applies.
- **Footer «حذف محدودیت» / «انصراف» / «اعمال».** Applying with nothing ticked (never touched) or
  every value ticked closes with `{ selected: undefined }` — no filter. **A selection the visitor
  emptied** (ticked, then unticked, e.g. «انتخاب همه» twice) closes with `[]` and matches nothing,
  the summary saying «هیچ مقداری انتخاب نشده — فهرست خالی می‌شود»: the reports' Gherkin rule «فیلتر
  بدون هیچ مقدار انتخاب شده، فهرست خالی نشان می دهد» needs it. That one switch lives in
  `CheckboxFilterDialog.onApply`.

**Filter chips are one per value.** `ui/active-filters/active-filter-chips.ts`:
`multiValueFilterChips` builds «نام جز: مغزی» and «نام جز: روکش» as separate removable chips;
`withoutFilterValue` drops one value (the last one going lifts the filter, `undefined`). A field set
to `[]` (a selection the visitor emptied) matches nothing and keeps a single «هیچ‌کدام» chip, or it could not be
seen or lifted. `/boms`, `/standard-boms` and `/audit-log` share it.

**Stylesheets are external `.scss`** (Material theming is Sass-only; inline `styles:` is an ESLint
error). **Specs are co-located** (`foo.spec.ts` beside `foo.ts`; `tsconfig.spec.json` includes
them, `tsconfig.app.json` excludes them).

Two things the shell needs from a new page:

- **Every route declares a `title`.** `App` writes it into a `<p role="status">` live region — the
  only way a screen reader learns the page changed. A missing `title` regresses silently.
- **Query parameters arrive as `input()` signals** (`withComponentInputBinding()`). They are not
  bound at construction, so a value derived from one needs `linkedSignal`, not `signal`.

## Authentication

`POST /api/auth/login` returns a bearer token in a JSON body; `AuthGateway` (`core/identity/`)
logs in and out, `features/login` is the page.

- **`SessionStore` keeps the token in `localStorage`** (keys in
  `core/identity/access-token-storage-key.ts`). The trade-off is real: any script on this origin can
  read it, so an XSS anywhere is account takeover; what it buys is a session surviving reloads and
  tabs. **If the API ever sets an `httpOnly`, `SameSite=Strict` cookie, delete the class outright.**
  It reads `localStorage` in a field initialiser (not SSR-safe; specs need `localStorage.clear()` in
  `beforeEach`) and registers no `storage` listener, so logging out in one tab leaves others in.
- **`accessTokenInterceptor` attaches it** to every `/api/**` request not marked `SKIP_AUTH`. The
  opt-out is an `HttpContextToken` set **at the call site** (`{ context: anonymous() }`, as
  `AuthGateway.login` does), never a URL list in the interceptor, which would re-encode route
  knowledge the generated client owns.
- **No live session means `/login`, from every URL — never not-found, never "no access"** — so an
  outsider can't probe which pages exist. `authGuard` sits on every `guardedRoute` **and** on the
  `notFoundRoute()` catch-all (`core/identity/guarded-route.ts`); only `/login` is unguarded. "No
  session" is any of:
  - **no token**;
  - **an expired one, judged on the browser's clock only.** Comparing the server-clock `exp` with
    `Date.now()` logged out anyone whose clock ran fast. So `SessionStore` records `Date.now()` at
    `store()` (persisted under the second key), reads the lifetime as `exp - iat` with `jwt-decode`,
    and drops the token once that much local time has passed. `discardIfExpired()` runs on
    construction, on every navigation (guard) and every API call (interceptor). **A token it cannot
    judge counts as expired** (not a JWT, bad `iat`/`exp`, no receipt time);
  - **one the API rejects** — the guard puts any other token to `GET /api/users/me` (via
    `CurrentUserStore.load()`, which the role check needs anyway) before anything renders.
- **Any 401 ends the session**: the interceptor clears the token, closes open dialogs (their overlay
  outlives navigation) and redirects to `/login?returnUrl=…`, which the login page follows after
  success. Three deliberate exceptions: `SKIP_AUTH` requests (a failed login shows its own error), a
  token stored while the rejected request was in flight (kept), and mid-navigation (left to the
  guard, since `router.url` still names the page being left).
- **`authGuard` is UX, not security** — the route table ships in the bundle; the API enforces.
- **`CurrentUserStore` caches per token**, dropping its user as soon as the session's token differs
  from the one it fetched with (expiry or rejection end sessions without calling `clear()`).

**Spec helpers.** `core/identity/testing/fake-access-token.ts`: `fakeAccessToken()` is a live
one-hour JWT (`{ subject }`, `{ lifetimeSeconds, issuedAt }`), `unsignedJwt(payload)` a malformed
one. **A bare string like `'a-valid-token'` is discarded on first use** — no `iat`/`exp`. Expire a
session by storing a token then `moveClock(seconds)` (`core/identity/testing/clock.ts`; fakes `Date`
only — pair with `vi.useRealTimers()` in `afterEach`). `app.routes.spec.ts` pins "every URL looks
the same to an outsider".

## Authorization

The token carries no role claim (so a demotion applies at once), so `CurrentUserStore` fetches
`GET /api/users/me` once per session and every UI decision reads `role()` off it. Two tables in
`core/identity/` hold the rules; neither is a security boundary (the API's `RolesGuard` is). A role
changed mid-session reaches the API at once (it reads the role per request) and the UI on the next
sign-in or reload — the in-memory store is not re-read on navigation.

**Nine roles** (labels in `core/i18n/role-labels.ts`, offered on the users page): the four BOM
roles — مدیر سیستم، مدیریت، بازرس کنترل کیفیت، گزارشگیر — the two maintenance roles,
`technical_manager` «مدیر فنی» and `pm_inspector` «بازرس PM», which reach nothing outside
maintenance (the API refuses them every BOM, product, material and component read), and
`factory_manager` «مدیر کارخانه» (issue #130), who reaches **every page but `users`** — both sides,
the audit log included — and writes and approves wherever Management, the Technical Manager and the
inspectors do, but holds none of the System Admin's own powers (`permissions.ts`' admin-only lists).
The two sales roles (ADR 0012), `sales_accountant` «حسابدار فروش» and `sales_manager` «مدیر فروش»,
reach only home and «مالی» (`FINANCE_STAFF` in `navigation.ts`: them and the System Admin — no
other role, the Factory Manager included); see [Finance](#finance).
`navigation.ts`'s `EVERYONE` means the BOM-side roles (the four plus the Factory Manager), not every
role — keep it that way; `OVERSEERS` is `EVERYONE` but the QC Inspector (the API's
`PRODUCTION_OVERSIGHT_ROLES`): orders, standard BOMs and the daily dashboard. Since issue #130 the
**QC Inspector** reaches only `boms` and `qc-inspection` (plus home). Home alone is `ANY_ROLE`, and
each role sees only its own shortcuts there.

- **`navigation.ts` decides which _pages_ a role may reach.** `NAVIGATION` is a tree of categories
  and pages, roles on pages only; a category shows when one of its pages is reachable. Four
  consumers read it, so none can drift: the drawer (`navigationFor`), the home page's shortcuts
  (`shortcutsFor`, below), the toolbar breadcrumb in `ui/app-shell` (`breadcrumbFor`, built from
  `trailTo`), and `app.routes.ts` (`guardedRoute` → `canReach`). Home sits outside the tree; the
  toolbar brand links there. A page opened from another with no entry of its own (an equipment's
  folder, `pm-plans/:equipmentId`) is listed in that page's `within` patterns (`:param` = one
  segment): it follows its rule and stands in its place in drawer and breadcrumb (`standsAt`). The
  breadcrumb's only link is home («صفحهٔ اصلی», `linksHome`): the
  categories on the way are plain text, since a category has no page of its own. For a signed-in
  user a withheld route renders not-found **in place** rather than redirecting — a redirect would
  prove the page exists.
- **Home is each role's shortcuts, not the menu tree** (issue #79). `SHORTCUTS` in `navigation.ts`
  is a `Record<Role, …>` — a new role fails the typecheck until it has a row; a new shortcut is one
  entry in it. A shortcut names a page by `path`, optionally with a `label` override (two are
  deliberate: `pm-schedule/overview` is «وضعیت تعمیرات و نگهداری» and `pm-plans` «برنامه PM
  تجهیزات», the stakeholder-approved names — the menu keeps its own), `queryParams`, `creates`,
  `primary` (a primary operational action, drawn in the action colour — `creates` implies it; the QC
  Inspector's «اسکن QR تجهیز» sets it, second after «ثبت آنالیز روزانه جدید», issue #131, and so
  does the PM Inspector's own «اسکن QR تجهیز», `SCAN_PM_EQUIPMENT_QR`, first before «برنامه روزانه
  PM», issue #161 — two rules with one label, one per role, never both on one home), and
  an extra `allows` rule (e.g. `canManageBoms`). `shortcutsFor(role)` keeps those the role passes
  `canReach` and `allows` for, groups each under the top-level category holding its page (derived,
  never restated), groups in menu order and shortcuts in row order, and drops empty groups. The
  markup is a contract: one `<section aria-labelledby>` per group, named by an `h2` holding exactly
  the category label, holding only the shortcuts' `<a>`s, each named exactly by its label (icons
  `aria-hidden`), under the page's one `h1` greeting. Every other reachable page stays in the
  drawer.
- **`/boms?register=true` opens the registration form** — the target of the «ثبت آنالیز روزانه
  جدید» shortcut. `BomsPage`'s `register` input opens the same `BomFormDialog` as «افزودن آنالیز
  روزانه», once, only for `canManageBoms` and only after the MIs it picks from
  have loaded; then it drops the parameter with `replaceUrl`, so a reload or back does not reopen
  it (for every role).
- **`/qc-inspection?scan=true` starts the QR scan** — the target of the QC Inspector's «اسکن QR
  تجهیز» shortcut (issue #130). `QcInspectionPage`'s `scan` input calls the same `startScan()` as
  its own «اسکن QR تجهیز» button, once, after the first render (so focus can return to that
  button), then drops the parameter with `replaceUrl`.
- **`/pm-schedule/daily?scan=true`** is the target of the PM Inspector's «اسکن QR تجهیز» shortcut
  (issue #161: a PM is recorded only after a scan); the daily page's `scan` input is described
  under the PM schedule.
- **The BOM preview's «مشاهده در داشبورد روزانه»** shows only for a role that `canReach` the
  dashboard — not the QC Inspector, who registers daily BOMs but no longer reaches it.
- **The top-level order is a rule, not a list** (issue #78): «اطلاعات پایه» (`MASTER_DATA`) is
  always second-to-last and «مدیریت سیستم» (`SYSTEM_ADMINISTRATION`) always last, for every role; a
  new category goes in `WORK_AREAS`, which precede both. `navigation.spec.ts` pins it.
- **`permissions.ts` decides which _actions_ a role may take on a page it reaches.** The role
  decides only whether افزودن/ویرایش/حذف are offered. Matching the backend's `@Roles()`:
  `canManageBoms` admits بازرس کنترل کیفیت، مدیریت، مدیر کارخانه، مدیر سیستم;
  `canManageStandardBoms` all but the first. `canApproveBoms` (مدیریت، مدیر کارخانه، مدیر سیستم)
  decides who approves, rejects and corrects weights on the dashboard — same roles as
  `canManageStandardBoms` today, kept separate so neither moves with the other. `canManageOrders`
  is the same three. `canRevertMaterialImports` is مدیر سیستم alone. So are issue #110's three
  exceptions to the dependency rule — Technical Manager and Factory Manager included, nobody else: `canCorrectRecordsInUse` (asked to
  confirm a correction, above), `canDeleteMaintenanceRecords` (PM executions, deactivated plan rows,
  retired equipment) and `canReactivateEquipment`. Separate functions over one list, like the BOM
  pair. `canImportPmPlans` (issue #127, «بارگذاری از اکسل» on `/pm-plans`) is مدیر سیستم alone too,
  on its own list — not one of issue #110's exceptions. `canManageProductTree` (a product tree
  folder's «ویرایش کد») is مدیر سیستم alone, on its own list too. `/product-classification` needs no
  per-action check: who reaches it (مدیر سیستم، مدیر کارخانه, in `navigation.ts`) may do everything on
  it but one — `canSwitchTemporaryProducts` (issue #152, the «ثبت محصول موقت» switch) is مدیر سیستم alone.
  `canManageProducts` (issue #139) is the product writers — مدیریت، مدیر کارخانه، مدیر سیستم, the
  same three who reach `/products` today — and gates every write to a product, on its row and on its page.

A page computes `canManage()` and passes it to its detail dialog as data, so card and row hide the
same buttons. **Dialogs still map a 403 to an access-denied message** — a role can change
mid-session. A page spec seeds the role the way `guardedRoute` does: `SessionStore.store(…)`, then
`CurrentUserStore.load()` with `GET /api/users/me` flushed, then create the component
(`boms-page.spec.ts`, `app-shell.spec.ts`) — `signInAs(role, httpMock)`
(`core/identity/testing/sign-in-as.ts`) does exactly that.

## Finance

Finance area 0 (ADR 0012, design
`docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md`): one category
«مالی» (`id: 'finance'`, in `WORK_AREAS` after «فنی») first holding one page, `finance/proformas`
«پیش‌فاکتورها», for `FINANCE_STAFF` — the System Admin and the two sales roles. Home shortcut
«مالی › پیش‌فاکتورها» for all three; the System Admin's comes after its existing rows.

- **The whole section is a startup toggle.** `GET /api/features` → `{ finance }` (any signed-in
  user) is read by `FeatureFlagsStore` (`core/features/`), **once per session** (re-read when the
  token changes). `guardedRoute` awaits it beside `CurrentUserStore.load()`, so every signed-in page
  waits for it and the drawer and home (which read `features()`) know it by first render. A failed
  read answers every section off and is not cached (the next navigation asks again); it keeps what
  the same session already read but never the previous session's. A page carries its section as
  `feature` in `navigation.ts`; `navigationFor`, `shortcutsFor` and `canReach` take the features
  (default: all off), so while finance is off the category, page and shortcut exist for no role.
- **A bookmark to a page of a section that is off redirects home** (`switchedOnGuard` in
  `guarded-route.ts`, via `isSwitchedOff`) — for every role alike, so it reveals nothing about one's
  own access. A role without access while it is on still gets not-found in place, like every page.
- **Caveat:** the not-found catch-all does not read the features, so after a hard reload on an
  unknown URL the drawer lacks «مالی» until a real page is opened.
- **The page** (`features/finance/proformas-page.ts`, via `ProformasGateway`) is read-only: an `h1`
  «پیش‌فاکتورها», a data sheet whose `<table mat-table>` is named «پیش‌فاکتورها» (`aria-label`),
  columns «شماره» (Latin digits), «تاریخ», «اعتبار تا» (`null` → «ثبت نشده»), «مشتری» (unknown →
  «نامشخص»), «کد تفصیلی» (unknown → «—»), «مبلغ نهایی (ریال)» (`persianNumber`), and area 1's
  «وضعیت» and «هشدار» (below); Jalali via `formatJalaliCalendarDate`; the API's order kept. Loading is the sheet's
  progress bar; none is `app-empty-state` «پیش‌فاکتوری یافت نشد». **Two error alerts, by problem
  type:** 503 `sales-data-unavailable` (`PROBLEM.salesDataUnavailable`) → «اطلاعات نوسا در دسترس
  نیست.»; anything else (403, 404 once finance is switched off mid-session, 500, network) → «فهرست
  پیش‌فاکتورها بارگذاری نشد.» — both `app-error-banner` with «تلاش دوباره».

**Area 1, pro-forma status** (issue #168, design
`docs/superpowers/specs/2026-12-20-finance-proforma-status-design.md`; the markup contract is the
plan's "Pinned contract"). Statuses `awaiting` «در انتظار تأیید», `approved` «تأییدشده», `void`
«باطل», `closed` «مختومه»; the vocabulary (statuses, flags and their Nosa fixes, move labels and
dialog titles, the «وضعیت» filter's choices) is `features/finance/proforma-labels.ts`.

- **The list** gained «مبلغ نهایی (ریال)» (the unit settled), «وضعیت» (`app-proforma-status-badge`)
  and «هشدار» (one `app-proforma-flag-tag` per flag in a `<ul>`, empty for none). Both are
  icon-and-word pills like `app-approval-status-badge` — **not `mat-chip`s**, nothing about them is
  interactive — their text exactly the label. The number is a link named by the number alone, to
  `/finance/proformas/:reference`, its hit area stretched over the row (the `/orders` pattern, never
  a click handler on the `tr`), so a click anywhere opens it; a phone's card shows a decorative `next`
  arrow at its end edge. A `mat-select` «وضعیت» in the sheet's filter slot filters in the
  browser: «باز» (awaiting + approved, the default), «همه», then each status; counts, the empty state
  and `PagedRows` (restarting on the filter) follow the filtered rows.
- **`/finance/proformas/:reference`** (`ProformaPage`, `guardedRoute`, title «پیش‌فاکتور · کابلان»;
  `within` the list's entry, so the list's rule, breadcrumb and switched-off redirect apply): back
  link, `<h1>` «پیش‌فاکتور <number>», a facts `<dl>` (تاریخ، اعتبار تا، مشتری، کد تفصیلی، مبلغ نهایی
  (ریال)، وضعیت، تاریخ تأیید — «-» when none), the moves as one button per `allowedMoves` in a
  `role="group"` «تغییر وضعیت», a region «هشدارها» (only with flags; each `<li>` the tag, then its fix),
  and the history table «سابقه» (کاربر، تاریخ و زمان on Tehran's clock، تغییر، دلیل، تاریخ تأیید;
  «-» for nothing; no table but a note when empty). 404 renders `app-not-found-page` in place; 503
  `sales-data-unavailable` the list's Nosa alert.
- **The moves.** `ProformaApprovalDialog` «تأیید پیش‌فاکتور»: «تاریخ تأیید», a date-only
  `app-jalali-datetime-field` (bound name = label), today by default, its calendar closed before the
  pro-forma's date and after today — `[notAfter]` is the field's upper twin of `[notBefore]`.
  `ProformaReasonDialog`, titled by the move («ابطال پیش‌فاکتور», …), one required «دلیل» (≤ 500,
  spaces are blank). Both send the status the page showed as `expectedStatus` and close `true` on 204;
  the page then re-reads and focuses its `<h1>`. Refusals are the dialog's alert
  (`features/finance/server-errors.ts`, worded client-side); 409 `proforma-status-changed` also
  re-reads the page behind the dialog and disables «ثبت».
- **Area 2, settlement terms** (issue #172, design
  `docs/superpowers/specs/2026-12-21-finance-settlement-terms-design.md`, contract in its plan): the
  page adds three data sheets between «هشدارها» and the history (renamed «سابقه تغییرات», table still
  «سابقه»): «برنامه تحویل», «شرایط تسویه» (a `<dl>` of Nosa's payment text and description, the
  terms' state and sum, then the table «شرایط تسویه» or a note) and «تعهدات» (active first).
  «برنامه تحویل» comes before «شرایط تسویه» (2026-12-22 design
  `docs/superpowers/specs/2026-12-22-proforma-deliveries-above-terms-design.md`): deliveries are set
  first, terms follow from them. Wording is `settlement-labels.ts`; amounts and days Persian, **row
  and delivery numbers Latin** («ردیف 1», «تحویل 2», like the server's titles «قسط 1»). While awaiting or approved, «ویرایش شرایط تسویه» /
  «ویرایش برنامه تحویل» open `ProformaTermsDialog` / `ProformaDeliveriesDialog` (`dialog--wide`):
  one `<fieldset>` per row named by its `<legend>`, «دلیل» only once approved, the page's `version`
  sent as `expectedVersion`; 409 `proforma-changed` re-reads the page behind the dialog and disables
  «ثبت». Form models and their mapping are `settlement-form.ts`; refusals `settlementRefusal`. The
  facts helper in the page spec reads `.facts-panel dl`, since the page now has two.
- **Area 3, invoice conversion** (issue #174, design
  `docs/superpowers/specs/2026-12-21-finance-invoice-conversion-design.md`, contract in its plan): a
  fourth data sheet «فاکتورها» before the history — table «فاکتورها» («شماره», «تاریخ», «مبلغ برای
  این پیش‌فاکتور», «مبلغ کل فاکتور», «وضعیت» «تبدیل‌شده» / «تبدیل‌نشده», a `.visually-hidden`
  «اقدامات»), or «فاکتوری از این پیش‌فاکتور در نوسا صادر نشده است.». An invoice Nosa no longer has
  reads «<reference> (در نوسا یافت نشد)», «-» for its date and amounts. Row buttons show «تبدیل» /
  «برگشت تبدیل», named by `aria-label` «تبدیل فاکتور <number> به تعهد قطعی» / «برگشت تبدیل فاکتور
  <number>» (number, else reference; `invoice-labels.ts`), offered only on `canConvert` / `canUndo`.
  «تعهدات» gains «عنوان» after «نوع» (`obligationTitle`: «قسط 1 فاکتور 10347», the API's rule) and
  «فاکتور» after «روش پرداخت»; out-reasons `converted` «تبدیل به قطعی، فاکتور <number>»
  and `conversion-undone` «برگشت تبدیل». History `convert-invoice` / `undo-conversion` add the invoice
  (`historyEntryLabel`). Flags `invoice-to-convert` «فاکتور تبدیل‌نشده» (attention) and
  `invoice-mismatch` «مغایرت فاکتور» (error), with fixes in «فاکتورها».
  - `ProformaConversionDialog` (`dialog--wide`) reads `GET …/conversion-proposal` itself (progress bar
    meanwhile): a `<dl>` of four facts, one `<fieldset>` per firm row «تعهد قطعی <termTitle>» («مبلغ
    (ریال)», Jalali «سررسید», methods as text) and per forecast «کاهش پیش‌بینی <termTitle>» («مبلغ فعلی»
    and live «مبلغ پس از کاهش» as text, «کاهش (ریال)», Jalali «تاریخ مانده»), a second `<dl>` of live
    totals «جمع تعهد قطعی» / «جمع کاهش پیش‌بینی» (typed sum «از» target), «دلیل», «انصراف» / «تبدیل».
    It sends `proposal.version` and `invoice.amountForProforma`, every row, `reason` left out when
    blank; a reason is required (field error) only once a row differs from the proposal, totals are
    the API's. Models are `conversion-form.ts`; refusals `conversionRefusal`. **On 409
    `proforma-changed` / `invoice-amount-changed` (`isConversionStale`)** the page re-reads, the
    dialog re-reads its proposal and its rows start over from it, the alert saying why — «تبدیل» stays
    enabled with the new version (unlike area 2). A refused proposal is the alert, «تبدیل» disabled.
  - `ProformaUndoConversionDialog`: required «دلیل», «انصراف» / «ثبت», the page's `version`; 409
    `proforma-changed` re-reads the page and disables «ثبت», as area 2.
  - Both close `true`; the page re-reads and focuses its `<h1>`. Areas 1–2's dialogs word the new
    refusals `proforma-has-converted-invoices` and `settlement-terms-locked-by-conversion`.
- **Area 3b, invoices without a pro-forma** (issue #185, design
  `docs/superpowers/specs/2026-12-22-finance-invoices-without-proforma-design.md`): `finance/invoices`
  «فاکتورهای بدون پیش‌فاکتور», after «پیش‌فاکتورها» (`FINANCE_STAFF`, icon `instalments`, no home
  shortcut), with `finance/invoices/:reference` in its `within`. Wording is `sales-invoice-labels.ts`
  (`invoice-labels.ts` is area 3's, a pro-forma's own invoices).
  - The list opens on «بدون شرایط تسویه»; its summary counts and sums those whatever is chosen or
    searched. An invoice Nosa dropped shows «-» for its number, still a link (`aria-label` «فاکتور <reference>»).
  - The terms dialog is `invoice-terms-dialog.ts`; it shares `settlement-form.ts` with the pro-forma's,
    but has no «نوع» or «تحویل». The live «جمع (ریال)» rounds as the API does (`invoiceTermsTotal`); a
    wrong sum is still the API's refusal. «کل مبلغ در تاریخ فاکتور» fills one row and sends nothing.
  - A save carries the version **and** the amount seen; either one stale (`isInvoiceStale`) has the page
    read again and disables «ثبت». `obligation-settled` has it read again too, but leaves «ثبت» enabled.
  - Nothing is offered while something is paid on the invoice (`canSaveTerms`, `canRemoveTerms`); the
    terms' sheet then says why. Accounts other than the customer's that paid it (`otherPayingAccounts`)
    are linked there and beside `customer-mismatch` as «حساب مشتری <code>»; a dropped invoice's are all.
  - An open pro-forma of the same customer is a warning on the page and in the dialog, never a refusal.
  - **On the account**, an obligation has a pro-forma or an invoice (`AppObligationRef`, one reference
    `null`). An invoice's shows «-» under «پیش‌فاکتور», its title links to the invoice, and a settlement
    row sends exactly one of the two references.
  - **In «تراز فروش»**, `recordLink` leads to the invoice; the notice counts the invoices without terms
    and links to the list.
- **Area 4, receipts, allocation and customer credit** (issue #175, design
  `docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md`, contract in its plan). A
  second page under «مالی», `finance/customer-accounts` «حساب‌های مشتریان» (`FINANCE_STAFF`, icon
  `account`, no home shortcut), with `finance/customer-accounts/:detailCode` in its `within`. Wording is
  `account-labels.ts`; reads and writes go through `CustomerAccountsGateway`.
  - **The list** (`CustomerAccountsPage`): `h1` and table «حساب‌های مشتریان» — «کد تفصیلی», «مشتری» (a
    link named by the name, the code when Nosa has none), «دریافت تخصیص‌نیافته», «اعتبار حساب», «تعهد
    قطعی باقی‌مانده», «هشدار» (labels joined «، », «-» for none); «حسابی یافت نشد.» when empty. Once
    it holds an account, one search box «جستجوی نام یا کد تفصیلی» narrows it in the browser by name or
    detail code only (`matchesSearch`; never by an amount or a warning); no match is «حسابی با این نام یا
    کد تفصیلی یافت نشد.» with «پاک کردن جستجو». The customer link's hit area covers its row and the
    phone's card has the `next` arrow, as on the pro-formas list.
  - **The detail code holds «/»** («02/1/002»). A `routerLink` array encodes it into one segment
    (`02%2F1%2F002`) and the router hands the page the decoded value. The API reads it as a query
    parameter (`GET /customer-account?detailCode=`), so the a11y stub matches it with a pathname
    predicate, not a glob.
  - **The page** (`CustomerAccountPage`, title «حساب مشتری · کابلان»): `<h1>` «حساب مشتری <name>
    (<code>)». A facts panel holds the page's **only `<dl>`** — «اعتبار حساب (ریال)», «اعتبار اولیه
    (ریال)», «دریافت تخصیص‌نیافته (ریال)», «تعهد قطعی باقی‌مانده (ریال)». The suite reads every `dl dt` /
    `dl dd` on the page in pairs, so the warnings are a `<ul>` and nothing else on the page may hold a
    `<dl>`. Then come «هشدارها» (only when flagged, `app-account-flag-tag` and the follow-up) and five
    data sheets, each holding a table of the same name, or a sentence and no table while empty:
    «دریافت‌ها» (15 columns with area 5's, «-» for anything missing; a receipt Nosa no longer holds reads «<reference>
    (در نوسا یافت نشد)» in «شرح»; one set aside reads «خارج از فرآیند فروش» in «وضعیت»), «تعهدات قطعی»,
    «تسویه‌های فعال», «سابقه» (Tehran clock), and area 7's «مرجوعی‌ها» after the receipts. The sheets show no count, which would put
    a `role="status"` region per sheet on one page. Its actions columns hold their buttons in a `.cell-actions` `<div>` inside
    the `<td>`, so a wrapped «شرح» or «هشدار» doesn't break the row's line; on a phone that `<div>` is a
    block, so the buttons wrap.
  - **Receipt labels.** Settlements and history carry the server's label (`ReceiptRefView.label`). A
    receipt row has none, so `receiptLabels()` builds it by the server's rule and lets the server's
    label win wherever one exists: «چک <number>» for a split cheque; «دریافت سند <voucher>» for a
    line, plus « (k)» when the customer has several lines in that voucher; «دریافت <reference>» once
    Nosa has lost the receipt. Keep the rule in step with the backend's `receiptLabel`.
  - **Row buttons show short text; `aria-label` holds the full name.** «تخصیص» / «انتقال به اعتبار» /
    «خارج کردن» / «بازگرداندن» / «برگشت» are named «تخصیص <label>», «انتقال <label> به اعتبار»,
    «خارج کردن <label> از فرآیند فروش», «بازگرداندن <label> به فرآیند فروش», «برگشت <settlement>».
    Each is offered only when the API's `can*` flag allows it. The dialog it opens is titled exactly
    that name. The page's «تسویه از اعتبار» appears only while there is credit; «ثبت اعتبار اولیه» only
    for `canSetOpeningCredit` (System Admin alone).
  - **Three generic dialogs, given a `send` closure and no gateway.** The page builds each closure
    with the account's detail code and the `version` it read (`expectedVersion`), so the dialogs never
    know which write they make:
    - `AccountSettleDialog` (`dialog--wide`) serves allocation and credit spend. A `<dl>` holds
      «مانده دریافت (ریال)» or «اعتبار حساب (ریال)» and a live «جمع (ریال)». The table «تعهدات قابل
      تخصیص» lists obligations still owed, by due date then pro-forma number, with their methods
      shown but not enforced. Each row has an input with `aria-label` «مبلغ <title> پیش‌فاکتور <n>».
      A blank row is not sent, and at least one row is needed.
    - `AccountAmountDialog` serves «مبلغ (ریال)» (opens with what the receipt still has) and «اعتبار
      اولیه (ریال)» (zero allowed, with a required «دلیل»).
    - `AccountReasonDialog` serves the undos, set aside and bring back.

    Amounts are `type="text"` `inputmode="numeric"`, group as they are typed (`appRialAmount`, as do
    the conversion and settlement-terms dialogs' amounts) and read Persian or Latin digits, grouped or
    not (`parseRialAmount`, `rialAmountError`). Limits are the API's. Refusals come from `accountRefusal`;
    on 409 `customer-account-changed` (`isAccountChanged`) the page re-reads and «ثبت» is disabled.
    Done, a dialog closes `true`, and the page re-reads and focuses its `<h1>`.

  - **The pro-forma page**: «تعهدات» gains «تسویه‌شده» and «باقی‌مانده» after «فاکتور» («-» for a
    forecast, whose values are `null`). Under the table comes one `<table>` per firm obligation with
    settlements, named «تسویه‌های <title>»: «از» shows the receipt label and « (description)», or
    «اعتبار حساب مشتری»; then «مبلغ». A «حساب مشتری» link sits in the facts panel, outside its `<dl>`.
    The flag `customer-mismatch` reads «مغایرت مشتری» (error tone). Areas 1–3's refusal maps word
    `obligation-settled`, naming the titles in its `obligations` extension.
- **Area 5, cheques** (issue #183, design
  `docs/superpowers/specs/2026-12-22-finance-cheques-design.md`, contract in its plan) extends area 4's
  customer account; wording is `account-labels.ts` too.
  - «دریافت‌ها» gains «وضعیت چک» after «سررسید چک» (`chequeStateText`): the split cheque's state, plus
    the Jalali day it bounced for `bounced` and `handed-back` only (a cheque sent out again says where it
    is, though its bounce is still in force); «-» for anything else.
  - Two decisions on a bounced cheque something is settled from, first in the row and each only while its
    `can…` is true: «برگشت <label> به پرداخت‌نشده» (`POST cheque-returns`, undoes everything the cheque
    settled) and «در انتظار وصول <label>» (`POST cheque-waits`, undoes nothing). Both are an
    `AccountReasonDialog`; only a stale version makes the page re-read, every other refusal just shows in
    the dialog.
  - Flags `bounced-cheque` «چک برگشتی» (error tone) and `bounced-cheque-awaiting` «چک برگشتی در انتظار
    وصول» (attention), last on receipts, accounts and pro-formas. The pro-forma's follow-up points to
    «حساب مشتری», where the decision is made.
- **Area 6, the sales cash plan** (issue #184, design
  `docs/superpowers/specs/2026-12-22-finance-sales-cash-plan-design.md`, contract in its plan):
  `finance/sales-plan` «تراز فروش», first under «مالی» (`FINANCE_STAFF`, icon `cash-plan`, no home
  shortcut). Read-only; wording is `sales-plan-labels.ts`, and a missing value reads «—» here, not «-».
  - **One read** (`SalesPlanGateway.plan`) answers the rows, the records behind them, the decisions and
    the notices, so a figure's dialog filters the answer on screen and never asks again.
  - **Figures never belong to an older choice.** `query` is a computed; a new one cancels the read before
    it, and the previous plan stays meanwhile with its figures disabled. A refused range (either side)
    shows no plan. The toggle clears the range in the same step, so it asks once.
  - A figure's button is the amount alone, with no icon (an exception to #77); its `aria-label` is
    `figureName`. «تخصیص‌نیافته» and the «جمع» `tfoot` are plain text; «جمع» is the range's, from the API,
    whatever the page.
  - 503 `sales-data-unavailable` replaces everything under the header, the filters included. Any other
    failure sits in the sheet, the filters still usable.
  - The dialog closes itself on `NavigationStart`: Material closes a dialog on Back, not on a router link.
- **Area 7, sales returns** (issue #186, design
  `docs/superpowers/specs/2026-12-22-finance-sales-returns-design.md`, contract in its plan). A return is
  decided on the customer's account and only shown elsewhere; wording is `return-labels.ts`, the model
  `core/finance/return-part.ts` (`AppReturnPart`: the part of a return of one invoice and one pro-forma).
  - **«مرجوعی‌ها» on the account**: a return that can be decided has the button «تعیین تکلیف مرجوعی <n>
    فاکتور <m>», a decided one «برگشت تصمیم مرجوعی …», a blocked one the reason in the button's place.
    Its two settlements (`return`, `return-credit`) have no undo of their own (`isUndoableSettlement`).
  - **`ReturnDecisionDialog`** opens with the server's proposal in the API's order. The reductions must
    add up to `proposal.reduction` (checked on «ثبت», so nothing is refused between two amounts), the
    credit is fixed, and a row of 0 is not sent: the API refuses one. The forecast's two fields show only
    once ticked, and the tick only when `mayForecast`. The undo is an `AccountReasonDialog`. Both treat
    `isReturnStale` as overtaken: every refusal the dialog can't put right, so the page reads again. A 503
    or no answer can be sent again.
  - **`app-invoice-returns`** says «مرجوعی: <n> (<amount> ریال) · <status>» under the pro-forma's
    «فاکتورها» and in the invoice's «مرجوعی‌ها», linking to the account.
  - **An invoice wholly of pro-formas** has a page only when it has a return, and isn't in the list. A
    sentence stands in for its terms and obligations; one Nosa lost is told by its returns, each of a
    pro-forma. `termsLockedText` says whether a payment, a decided
    return or both hold an invoice's terms.
  - Flags `undecided-return` (attention) and `return-mismatch` (error) come last on accounts, pro-formas,
    invoices and the sales plan's decisions; `return-before-start` (neutral) is the account's alone.
- **Area 7b, changes of agreement** (issue #187, design
  `docs/superpowers/specs/2026-12-22-finance-agreement-changes-design.md`, contract in its plan). Wording
  is `link-labels.ts`, which imports none of its neighbours, so all of them may use it.
  - **Ending a pro-forma moves money.** `ProformaEndingSummary` (table «اثر بر پیش‌پرداخت», nothing when
    neither amount moves) sits in the void, close and replacement dialogs, and each **sends back the two
    amounts it showed**, always as numbers: the API refuses a `null`. A blocked void or close has its
    sentence under the move buttons (`blockedEndings`).
  - **Region «پیوندها»** (`ProformaLinks`), before «برنامه تحویل», only with a link or `canLink`. An item says
    the relation, status and reason; who and when are the history's. A removal goes to the link's
    `holder` with `holderVersion`, whichever page asks, and brings nothing back.
  - **`ProformaLinkDialog`** reads its choices as it opens; a refused one is a disabled option with its
    reason. On a refusal `linkStaleness` says what is old: the chosen one (the choice is cleared and the
    choices read again) or the page's own pro-forma (nothing more is sent). `ProformaReasonDialog` treats
    `isProformaMoveStale` as the latter. None keeps old figures on screen,
    and none opens on them: while the page reads again its move and link buttons are disabled
    (`disabledInteractive`, so focus stays), and the link dialog offers no choice while its list loads.
  - An add-on's terms dialog opens on `termsProposal`, under a note, while it has no terms of its own.
  - What a close released is a line under «تعهدات» on both pages, and on the account an active settlement
    `release` with no undo of its own (a reopening undoes it). `free-proforma` comes in the account's
    history once for the credit in all (no obligation) and once per release (with it).
- **Area 8, follow-up** (issue #188, design
  `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md`, contract in its plan). All read-only.
  - **`/finance/follow-ups` and `/finance/cheques` read once and filter in the browser.** Filters live in
    the query (`keepInAddress`, `address-filters.ts`), read only after the answer is in: an unknown value
    counts as absent. On cheques a missing `from` is the API's `today`, an empty one no start.
  - **A query-only navigation is not a new page:** `app.ts` compares paths, and moves focus to `<main>`
    and announces the title only when the path changes. Otherwise each filter change would steal focus.
  - Follow-ups: the kinds' labels, order and closing lines are `follow-up-labels.ts`. A panel header is
    named exactly by its group title, so the hidden `role="status"` says counts only, never a kind.
  - Cheques: a set-aside cheque is counted only in its own total. The empty state offers a second
    «پاک کردن بازه» when the chosen state has cheques outside the range.
  - Clearing from an empty state removes the button pressed, so focus goes to a `mat-select` filter
    first (the customer box would open its list).
  - **`CustomerStatement`** («صورت‌حساب تعهدات») replaces «تعهدات قطعی» on the account and reads
    `account.statement`; the settling dialogs still take `account.obligations`, the firm ones alone.
  - A zero is «۰» in the statement's and cheques' rows, «—» in totals and on follow-ups (`rialsOrNone`).
- **Audit log**: record type `Proforma` «پیش‌فاکتور»; actions `Voided` «ابطال» (delete-toned),
  `Closed` «مختومه کردن», `Reopened` «بازگشایی»; each move named for the pro-forma («تأیید پیش‌فاکتور»,
  «برگشت پیش‌فاکتور به در انتظار تأیید», …, `RECORD_ACTION_LABELS`); fields `proforma`, `status`,
  `approvalDate`, `reason`, whose values the API already writes in Persian. Area 3 adds actions
  `InvoiceConverted` «تبدیل فاکتور» (create-toned) and `ConversionUndone` «برگشت تبدیل فاکتور», and
  fields `invoice`, `invoiceAmount`, `prepaymentShare`, `firmObligations`, `forecastShrinks`,
  `surplus`. Area 4 adds record type `CustomerAccount` «حساب مشتری» and nine actions:
  - `ReceiptAllocated` «تخصیص دریافت», `MovedToCredit` «انتقال به اعتبار» and `CreditSpent` «خرج اعتبار»
    (create-toned);
  - the rest update-toned: their undos («برگشت تخصیص», «برگشت انتقال به اعتبار», «برگشت خرج اعتبار»),
    `ReceiptSetAside` «خارج کردن از فرآیند فروش», `ReceiptBroughtBack` «بازگرداندن به فرآیند فروش» and
    `OpeningCreditSet` «ثبت اعتبار اولیه».

  Its fields are `receipt`, `allocations`, `obligation`, `amount` and `openingCredit`. Area 5 adds
  `ChequeReturnedToUnpaid` «برگشت چک به پرداخت‌نشده» and `ChequeAwaitingCollection` «در انتظار وصول چک»
  (update-toned), with the same fields and `reason`. Area 3b adds record type `SalesInvoice` «فاکتور فروش»
  with `InvoiceTermsRegistered`, `InvoiceTermsChanged` and `InvoiceTermsRemoved` (create-, update- and
  delete-toned), and fields `settlementTerms` and `reason`. Area 7 adds `ReturnDecided` «تعیین تکلیف
  مرجوعی» (create-toned) and `ReturnDecisionUndone` «برگشت تصمیم مرجوعی» (update-toned), with fields
  `salesReturn`, `obligations`, `credit` and `forecast`. Area 7b adds
  `LinkedAsReplacement`, `LinkedAsAddOn` (create-toned) and `LinkRemoved` (delete-toned) on `Proforma`,
  `ProformaMoneyFreed` and `ReleaseUndone` (update-toned) on `CustomerAccount`, and fields
  `linkedProforma` and `released`.

## Maintenance (CMMS)

Equipment, a catalog of maintenance activities, per-equipment preventive-maintenance (PM) plans, the
daily list of due work and the overall status (issue #69), and the technical manager's dashboard
(issue #89). Six menu pages in `navigation.ts`, plus each equipment's folder opened from `pm-plans`:

| Path                     | Label               | Category          | Roles                           |
| ------------------------ | ------------------- | ----------------- | ------------------------------- |
| `equipment`              | تجهیزات / دستگاه    | `master-data`     | system_admin, technical_manager |
| `maintenance-activities` | فعالیت های PM       | `master-data`     | system_admin, technical_manager |
| `pm-dashboard`           | داشبورد مدیریتی فنی | «فنی › گزارشات»   | system_admin, technical_manager |
| `pm-plans`               | پرونده فنی تجهیزات  | `technical` «فنی» | system_admin, technical_manager |
| `pm-plans/:equipmentId`  | (no entry: within)  | `technical` «فنی» | as `pm-plans`                   |
| `pm-schedule/daily`      | برنامه روزانه PM    | `technical`       | + pm_inspector                  |
| `pm-schedule/overview`   | برنامه PM           | `technical`       | + pm_inspector                  |

`factory_manager` (issue #130) reaches every one of them too, as a `TECHNICAL_MANAGERS` member.

- **The API owns every schedule rule.** "Today" is the Tehran date of its clock; due dates, statuses
  (`on_time` بموقع، `late` با تاخیر، `missed` انجام نشده، `overdue` عقب افتاده، `due` سررسیده،
  `upcoming` آینده), days overdue and which occurrence a recording lands on all come computed. The
  pages never filter or derive by the browser's date. Where a page itself needs "today" — the
  overview's default month and range, «ماه جاری», «امروز» and the calendar's today mark — it is
  `tehranToday()` (`core/date/tehran-today.ts`): the Asia/Tehran calendar day via `Intl`, as a local
  midnight, **read when needed, never captured once** (a UTC browser at 00:30 Tehran time is still
  on yesterday, and on the last day of a month on the month before; a page left open past midnight
  must move on). Never `new Date()` for it.
- **Equipment** is renamed or retired; retired equipment stays listed with a «کنار گذاشته شده»
  pill and, for everyone but the System Admin, no row actions but its folder link. Issue #112's
  row: the name (semibold), its status as `app-equipment-status`, then «مشاهده پرونده فنی» (a
  `matButton` link to `/pm-plans/:id`, `aria-label` «مشاهده پرونده فنی {name}», for every row while
  the role passes `canReach('pm-plans')`), the low-emphasis «ویرایش {name}», and the «عملیات بیشتر
  برای {name}» menu — dangerous items under a `mat-divider`, `menu-item--danger`. The form is titled
  and submitted «ثبت تجهیز» on create, «ذخیره تغییرات» on edit; `EquipmentGateway.register` answers
  the new id and the dialog closes with `{ id }`, so the page's snackbar «تجهیز ثبت شد.» offers
  «مشاهده پرونده فنی» (an edit gets «تغییرات ذخیره شد.»). Editing equipment the list says a plan
  holds (`activePlanItemCount > 0`) shows a `.dialog-notice` before saving, except to the System
  Admin; a plan of deactivated rows alone is not in that count, so it is still learned on save. The
  retire confirmation says the equipment leaves active status, its PM stops while retired, history
  stays and only the System Admin can reactivate it — never that it is irreversible. The System Admin (issue #110) still
  gets «ویرایش {name}» on a retired row, and its «عملیات بیشتر برای {name}» menu offers «کپی
  شناسه», «فعال سازی دوباره» (`canReactivateEquipment`) and «حذف تجهیز»
  (`canDeleteMaintenanceRecords`) instead of «کنار گذاشتن»:
  - `ConfirmDeleteEquipmentDialog` first reads `GET /equipment/:id` and its history and says what
    goes — «N ردیف برنامه PM («…»، «…») و M سابقهٔ انجام» — with «حذف تجهیز» disabled until it has;
    `DELETE /equipment/:id` (the one cascade: rows, executions, the name freed). On success the list
    re-reads and focus goes to «افزودن تجهیز», since the row is gone.
  - `ReactivateEquipmentDialog` reads `GET /equipment/:id` and lists each **active** row (deactivated
    ones stay so and are not offered) as a `mat-radio-group` named exactly by the activity
    (`aria-labelledby`): «ادامه برنامه قبلی» (default) / «تعیین اولین موعد تازه»; the latter shows a
    date-only `app-jalali-datetime-field` labelled «اولین موعد تازه {activity}» with
    `[notBefore]="today"`, required only while chosen (`required`'s `when`). «فعال سازی دوباره»
    sends `POST /equipment/:id/reactivation` with `rescheduledItems` for the restarted rows only
    (`{}` when none); the list re-reads.
  - Both show the API's refusals (`equipment-not-retired`, `reactivation-first-due-date-in-past`,
    `invalid-reactivation-item`, 403, …) as the dialog's alert (`features/equipment/server-errors.ts`)
    and stay open; the menu trigger is their `restoreFocus`.
- **`/pm-plans` is a shelf of equipment folders** (issue #92, replacing #81's plan board) — the
  digital form of the technical unit's per-machine binders. The board is an `app-data-sheet` region
  «تجهیزات فعال» holding a CSS grid (`auto-fill`, `minmax(min(100%, 15rem), 1fr)`) of
  `app-equipment-folder-card`s (`ui/`, shared with `/qc-equipment`) — one per **non-retired** equipment, plan or no plan, in the API's order,
  drawn from `GET /api/equipment` alone (never a request per card). A card is a **link**
  (`<a href="/pm-plans/:id">`, drawn as a folder: tab, folder tile, name, chevron), **named exactly
  by the equipment**: its line — «N فعالیت فعال» (Persian digits) when `activePlanItemCount > 0`,
  else «بدون برنامه PM» — is `aria-hidden` and reaches assistive tech as `aria-describedby`; keep it
  out of the name, the acceptance suite finds cards by role and bare name inside that region.
  **Retired equipment** is never on the board: an always-present `mat-expansion-panel` «تجهیزات کنار
  گذاشته شده» (collapsed) holds its folders (line «کنار گذاشته شده», neutral tile), with a note when
  there are none. «جستجوی تجهیز» (`app-table-search`) narrows the board and the archive by name
  (`matchesSearch`); a search that finds retired equipment opens the archive (a `linkedSignal` over
  the search, so the visitor can still toggle it) and says so on the board — «N تجهیز دیگر در
  «تجهیزات کنار گذاشته شده» پیدا شد.» (`role="status"`) beside active matches, or the empty state
  «هیچ تجهیز فعالی با این نام نیست؛ N تجهیز در «تجهیزات کنار گذاشته شده» پیدا شد.» (issue #112). The board has no plan, history or «تعریف برنامه برای تجهیز» of its own any more,
  and `AddPmPlanItemDialog` has no equipment picker: the first activity is added from the folder.
- **Bulk import of PM plans from Excel** (issue #127, `canImportPmPlans`: System Admin only). The
  board's header carries «بارگذاری از اکسل» (outlined, `upload` icon) over a hidden
  `<input type="file" accept=".xlsx">`, the materials import's pattern: the input is emptied on
  every choice (the same file fires `change` again), the button is disabled and the sheet's progress
  bar says «در حال بررسی فایل اکسل» while `PmPlanImportGateway.preview` (`core/maintenance/`,
  `POST /api/pm-plan-imports/preview`, multipart `file`) runs, and a refused check is an
  `app-error-banner` under the header (`pm-plan-import-errors.ts`: 403, 413, `pm-plan-import-file-unreadable`).
  Otherwise `PmPlanImportDialog` opens (`dialog--wide`, 56rem, `restoreFocus` the button) with the
  file and the report. Its markup is the acceptance suite's contract:
  - title «بارگذاری برنامه PM از اکسل»; a headline «N برنامه قابل ثبت است» (Persian digits; «N
    برنامه ثبت شد.» after the import);
  - each part a `<section aria-labelledby>` named exactly by its `h3`, drawn only when it has rows,
    each one framed `mat-table` (`pm-plan-import-tables.ts`, `appStackedTable`): «خطاها» — «شیت»،
    «خانه»، «ردیف»، «ستون»، «مقدار» (empty «—»)، «علت» (the server's `message`, the one place this
    feature shows API text: the reason is the backend's per cell); «برنامه‌های قابل ثبت» («برنامه‌های
    ثبت شده» after) and «از قبل موجود» — «تجهیز»، «فعالیت»، «دوره (روز)»، «اولین موعد»; «اختلاف با
    برنامه موجود» — «تجهیز»، «فعالیت»، «اختلاف» (exactly «دوره» / «اولین موعد» / «دوره و اولین
    موعد», `differenceLabel`), then the file's and the active row's interval and first due date.
    The suite tells the errors table by its «علت» column and the differences by «اختلاف» — keep
    those headers. Sheet, cell, column and row number keep Latin digits (as Excel shows them);
    intervals and dates are Persian, dates Jalali;
  - footer «انصراف» / «تایید»; «تایید» is disabled while there are errors (a `.dialog-notice` says
    why) or `counts.toCreate` is 0. It re-sends the same file (`PmPlanImportGateway.import`,
    `POST /api/pm-plan-imports`); success replaces the report with the result, the footer with a
    lone «بستن» that closes `true` (the board re-reads), and sets `disableClose` so the board is
    never left stale. A 400 `pm-plan-import-has-errors` replaces the errors table with its `errors`
    extension and shows the alert; any other refusal is the alert, and «تایید» stays to retry.
  - **The head has no close button** (`[showClose]="false"`): `app-dialog-head`'s is named «بستن»,
    and the suite waits for «بستن» to appear as the sign the import answered — present from the
    start, it would end that wait before the answer.
  - `a11y/accessibility.spec.ts` grades the check (every section, errors included) and the result,
    reached by giving the hidden input a file over stubbed `pm-plan-imports` routes.
- **`/pm-plans/:equipmentId` is `EquipmentFolderPage`**, a page of its own (lazy, `guardedRoute`,
  title «پرونده فنی تجهیز · کابلان»). It has no menu entry: `navigation.ts` lists the pattern in the
  board's `within`, so `canReach` gives it the board's roles, the breadcrumb ends at «پرونده فنی
  تجهیزات», and the drawer keeps that entry activated (`standsAt`; Material's `activated` writes
  `aria-current="page"` on a link itself). The route param arrives as the `equipmentId` input. Its
  header: a «بازگشت به پرونده‌ها» link (`matButton`, `back` icon) to `/pm-plans`, a folder tile, the
  `<h1>` = the equipment's name («پرونده فنی تجهیز» until it is known), and `app-equipment-status`
  («فعال» / «کنار گذاشته شده», `role="status"`). Under it (issue #112) a `role="group"` «خلاصه
  پرونده» of three `app-stat-tile`s — «فعالیت‌های فعال PM», «عقب افتاده» (rows whose `nextDueDate`
  is before Tehran's today; error-coloured when non-zero) and «نزدیک‌ترین موعد PM» («—» with «بدون
  برنامهٔ فعال», or «PM متوقف است» when retired) — counted by `folderSummary` from the equipment
  already read. Then the **sections, one `mat-tab` each** (issue #157, the product page's tab group),
  each its own component and its own data sheet, labelled by its heading word for word, no counts:
  `PmHistorySection` «سابقه PM» **first — every folder opens on it**, also when the route names
  another equipment (`tab` is a `linkedSignal` on `equipmentId`; no address or memory per tab) —
  then `PmPlanSection` «برنامه PM» and `PmInactiveItemsSection` «فعالیت‌های غیرفعال». The identity
  and the summary stay above the tabs. **A future section (failures, repairs, parts, documents) is
  one more tab** — no placeholders for them. **The tabs' content is never `matTabContent`**: with
  ordinary content Material only detaches a closed tab's elements, so its component stays alive —
  the history keeps its filters and page, and `PmHistorySection.reload()` (via `viewChild`) still
  works while the plan's tab is open; lazy content would destroy both. A closed tab's section is
  not in the DOM, so a spec or an audit opens the tab first (`tabNamed` in
  `testing/pm-plans-queries.ts`; `openFolderTab` in the a11y spec). The page owns `GET /api/equipment/:id` (`rxResource` keyed on the param:
  another folder resets it, so two folders never mix) and renders the sections only once it is in;
  an unknown id (404/400) is one «این پرونده پیدا نشد.» banner, 403 the access message, anything else
  a retry — the back link stays throughout. `PmPlanSection` takes the equipment as an input and
  emits `changed` after a dialog changed the plan; the page then re-reads the equipment (history
  never moves). `PmHistorySection` reads its own history keyed on `equipmentId`, the shape a new
  section should copy. In the plan section «افزودن فعالیت» (outlined since issue #112: managing
  the plan is secondary to reading it) sits in the sheet's own title bar, even on an empty plan; each row's «عملیات بیشتر برای {activity}» menu offers «ویرایش» / «غیرفعال‌سازی» (issue #91 —
  for everyone but the System Admin a row only leaves the plan by deactivation: `POST …/pm-plan-items/:itemId/deactivation` behind
  `ConfirmDeactivatePmPlanItemDialog`, which says the row's schedule and history are kept and it can
  never be reactivated; on success focus goes to «افزودن فعالیت», since the row and its menu button
  are gone). `PmInactiveItemsSection` lists the equipment's `inactivePlanItems` read-only — «فعالیت»,
  «دوره (روز)», «اولین موعد», «زمان غیرفعال شدن» — in the API's order, no actions, an empty note
  when none, for retired equipment too. Its tables show at once: the «نمایش» / «پنهان کردن» toggle
  it opened collapsed behind (issue #112) went with the tabs (issue #157), whose own tab keeps it
  out of the plan's way. Its deactivation time is `formatTehranJalaliDateTime`
  (`core/date/jalali-datetime.ts`): Jalali date and `HH:mm` on **Tehran's** wall clock, not the
  viewer's, as the business states it. The 409 `pm-plan-item-deactivated` (deactivating again,
  changing the interval, recording an execution) is mapped in both `server-errors.ts`. The add
  dialog keeps «افزودن فعالیت به برنامه» and closes with `true`. Retired equipment's plan is
  read-only — no add, no actions column — under a note «…فقط برای مشاهده است.». The add dialog's
  «فعالیت» picker offers **every** activity, ones already in the plan included — "once per plan" is
  the API's 409, shown as the dialog's alert. Interval is whole days (`wholeDays` in
  `features/pm-plans/server-errors.ts`; an emptied number input is `NaN` = missing); the API's
  `operating_hours` unit is never sent. The «سابقه PM» table has no notes column: each row's
  «جزئیات» (`aria-label` «جزئیات {activity} {Jalali due date}») opens `PmExecutionDetailsDialog`
  from the row's own data. **Missed due dates are history too** (issue #114): the API returns them
  as entries `kind: 'missed'` (`AppMaintenanceHistoryEntry` = `AppMaintenanceExecution` |
  `AppMissedOccurrence`, no id/performer/time); such a row reads «انجام نشده», «-» for «انجام
  دهنده» / «زمان انجام», has an error stripe on its start edge (`history-row--missed`) and offers
  neither «جزئیات» nor «حذف سابقه». Anything that counts executions (`ConfirmDeletePmExecutionsDialog`,
  `ConfirmDeleteEquipmentDialog`) counts `kind === 'executed'` only. Its filters (issue #112,
  `history-filter.ts`), ANDed, as `app-active-filters` chips with «پاک کردن همه»: «جستجوی فعالیت»
  and «تخصص» in the browser over both kinds; «از تاریخ» / «تا تاریخ» go to the API as `from`/`to`
  (`historyRange`; an open end closed at `2000-01-01` / `2100-12-31`, since the API takes both or
  neither), which places work by its Tehran performed day and a missed one by its due date. The
  rows last read stay on screen during a new range's read (a `linkedSignal`), and the filters stay
  while a range found nothing. **The rows left show 10 at a time** (issue #157, `PagedRows` with
  every filter as `restartOn`): a new filter starts from the first page, the re-read after a deletion
  keeps the page; «N نتیجه» and the empty messages count them all. Nothing matching is «سابقه‌ای با این فیلترها یافت نشد.» with «پاک
  کردن فیلترها». In the bar every filter is 40px
  (density -3, like the search) and top-aligned, the date fields with `subscriptSizing="dynamic"`
  (an `app-jalali-datetime-field` input): the reserved error row had lifted them (issue #114). The dialog shows the five facts, «مقدار تاخیر» and «توضیحات» (`pre-line`, «—» when blank).
  **The System Admin's deletions** (issue #110, `canDeleteMaintenanceRecords`): the page passes
  `[canDelete]` to all three sections, and each confirms in its own dialog (`ConfirmHead`, the
  filled `danger` button named like the action, refusals as the dialog's alert via
  `mapPmDeletionError`):
  - «سابقه PM»: per row a «حذف سابقه» button → `ConfirmDeletePmExecutionDialog` (activity, due date,
    performer) → `DELETE …/pm-plan-items/:planItemId/executions/:id` (history rows carry `id` and
    `planItemId`).
  - «برنامه PM»: «حذف همه سوابق» in the row menu, on a retired equipment's plan too (its only item
    there, so that plan keeps an actions column for the System Admin) →
    `ConfirmDeletePmExecutionsDialog`, which names the row (activity and interval) and counts that
    row's executions from the history before its button enables → `DELETE …/executions`.
  - «فعالیت‌های غیرفعال»: an actions column (System Admin only) with «حذف همه سوابق» (same dialog) and
    «حذف ردیف» → `ConfirmDeletePmPlanItemDialog` → `DELETE …/pm-plan-items/:itemId`
    (`pm-plan-item-active` said in the dialog).
  - In-row buttons are named exactly by their action and told apart by `aria-describedby` → the
    row's activity and due-date/interval cells (`button--danger` for the destructive ones).
  - **Re-reads:** a plan change (`PmPlanSection.changed`) re-reads the equipment only — history never
    moves. Deleting executions (`PmPlanSection.executionsDeleted`, `PmInactiveItemsSection.changed`)
    re-reads the equipment **and** the history (`PmHistorySection.reload()`, via `viewChild`). An
    execution deleted from the history re-reads the history itself, and `PmHistorySection.changed`
    re-reads the equipment, whose next due date moves.
    Specs share `features/pm-plans/testing/pm-plans-queries.ts` (region by heading, control by name).
- **«مقدار تاخیر»** (issue #80) is the API's `daysLate` — a positive whole number only when `late`,
  else `null` — worded once by `pmDelayLabel` (`core/i18n/pm-delay-labels.ts`): «۲ روز», or a plain
  hyphen `-` (`NO_DELAY`, never blank). The history dialog and the overview's table column (after
  «وضعیت», end-aligned as a quantity) both use it. The overview's occurrence details dialog is the
  exception: there an absent delay is «—», like the other missing facts around it.
- **Dates and quantities in these tables are `.cell-end` in the header too** (`<th><span
class="cell-end">موعد</span></th>`), as on every other report table — an end-aligned value under a
  start-aligned header reads as the next column's. `ui/testing/end-aligned-columns.ts` pins it in
  the page specs.
- **Empty must be tellable from not-loaded.** Both schedule pages show the data sheet's progress
  bar until the rows are in. The overview's table is then always drawn, even empty, with its
  message _under_ it. The daily list (grouped, below) draws **no table** on an empty day — only the
  `<p>` «امروز کار سررسیده یا عقب افتاده‌ای نیست.», which the acceptance suite waits for. A loaded
  day shows its equipment, closed; an equipment's tables are drawn only once it is opened. **Never
  `*matNoDataRow`** for such a message: Material gives that row the `mat-mdc-row` class too, so
  anything counting `tr.mat-mdc-row` reads it as a data row.
- **Every activity has a specialty** (issue #108): `electrical` «برق» / `mechanical` «مکانیک», `null`
  «تخصص تعیین نشده» for one registered before specialties existed (`core/i18n/specialty-labels.ts`).
  Grouped views use `groupBySpecialty` (`core/maintenance/specialty-groups.ts`: برق, مکانیک, then
  unassigned, empty groups dropped, the API's order kept inside each) and `app-specialty-group`,
  **one table per group with every column**:
  - `/pm-schedule/daily` (issue #158): a `mat-accordion multi` of **closed** panels, one per
    equipment. The header (a button with `aria-expanded`) holds `.equipment-tasks__title` (the
    name), `.equipment-tasks__count` «N فعالیت برای انجام» and `.equipment-tasks__overdue`
    «M عقب افتاده» — **always written, «۰» included**: plain secondary text at zero, and the error
    pill with an alert glyph (`.equipment-tasks__overdue--any`) above it. Count and overdue sit in
    one `.equipment-tasks__sums` group pinned to the end edge (`margin-inline-start: auto`) with a
    fixed `--cablan-space-3` gap before the expand arrow (the head's `padding-inline-end`), so every
    row's counts line up against their arrow; under a long name they wrap to their own line, still
    end-aligned (issue #162). Below 40rem of the page column (the `pinned-actions` container) every
    equipment header is two lines, the name over the end-aligned counts, and the name is never
    truncated (issue #164). Equipment with overdue work comes first, each part in the API's order
    (`byEquipment`, re-applied on every read). Opening a panel draws its groups (`matExpansionPanelContent`), `h3`s in `MECHANICAL_FIRST` order (issue
    #112: مکانیک, برق, then unassigned); several may be open. **The open equipment ids live in the
    page** (`openEquipment`), not only in the panels: a failed re-read replaces the list with the
    error banner, and after «تلاش دوباره» the same equipment opens again; after a recording its
    equipment stays open — also when it moves down for having nothing overdue left — and leaves the
    list once it has no work. Nothing is remembered after leaving the page. The panel names the
    equipment, so its tables have no «تجهیز» column: «فعالیت», «موعد», «وضعیت», «روزهای تاخیر» —
    **view only**, no row action (issue #161, below). An overdue row (`task-row--overdue`) adds an
    error stripe on its start edge and an alert glyph by its days, besides its status pill. The
    accessibility gate opens «اکسترودر نمونه» before grading the tables.
  - The equipment folder's «برنامه PM» and «فعالیت‌های غیرفعال»: groups as `h3`s in the sheet, each
    a framed box (`[framed]`) in `.specialty-boxes` (`_layout.scss`, issue #114): side by side
    wherever two 26rem columns fit, stacked below that, «تخصص تعیین نشده» on a row of its own; long
    activity names wrap in their cell.
  - The activity dialog's «تخصص» is a required `mat-radio-group` named exactly «تخصص»
    (`aria-labelledby` a span; the asterisk sits outside it). It is outside any `mat-form-field`,
    so its `mat-error` («تخصص فعالیت را انتخاب کنید.») is rendered beside it on submit and the
    group gets `aria-invalid`/`aria-describedby`; submit never disables. `PATCH` sends
    `{ name, specialty }`; the list has a «تخصص» column.
- **«تعیین تخصص فعالیت های قبلی»** (`SpecialtyAssignmentDialog`): `SpecialtyAssignmentPrompt`,
  injected by `App`, asks `GET /maintenance-activities/unassigned-specialties` once per session
  token when the signed-in user is a System Admin (after sign-in and on load) and opens the dialog
  with `disableClose` only if the list is non-empty — no "done" flag is stored anywhere. The prompt
  starts with the app, so it `import()`s the dialog only then (`import type` alone otherwise): a
  static import put its radios and signal forms in the initial bundle and broke the 1 MB budget. One row per
  activity: a radiogroup named exactly by the activity's name, «برق» / «مکانیک». «ثبت تخصص ها»
  stays enabled; a missing choice marks its row and shows the alert «تخصص همه فعالیت ها باید تعیین
  شود.» (the same sentence for the API's 400 `specialty-assignment-incomplete`), sending nothing.
  «بعداً» closes it on purpose; it returns at the next sign-in. On success the prompt re-opens the routed page (a `skipLocationChange` detour through `/`) so its lists read the new specialties. The a11y spec stubs the endpoint
  `[]` on every route and grades the dialog on its own (`stubUnassignedSpecialties`).
- **`/pm-schedule/overview` is «برنامه PM»** (issue #90; «گزارش PM» before it — the home shortcut
  keeps «وضعیت تعمیرات و نگهداری»). Every occurrence in a stretch of time, past or future, as a
  **calendar** (default) or a **table**, chosen with a single-selection `mat-button-toggle-group`
  («تقویم PM» | «جدول PM», rendered as `role="radio"`) in the page header. `PmOverviewPage` owns
  the view, the filters, the table's range and the calendar's month, so switching views loses none
  of them; the month and the range are independent. Each view reads through its own `rxResource`
  whose `params` are `undefined` while the other view is shown — so only the visible view asks, and
  its progress bar appears in the same render that changes the choice.
  - **Shared filter bar** above both views: five `mat-select`s (`subscriptSizing="dynamic"`) —
    «تجهیز» and «تخصص» always shown; «فعالیت», «وضعیت», «انجام دهنده» behind the «فیلترهای بیشتر»
    disclosure (issue #112; `aria-expanded`, in the DOM only while open) — bound by `[formField]` to a signal form whose «همه» is
    `''` (never `null`); options from `GET /pm-schedule/filter-options`, retired equipment as
    «{name} (کنار گذاشته شده)», statuses in `PM_STATUS_LABELS` order, specialties «برق» / «مکانیک».
    They go out as query parameters (`equipmentId`, `activityId`, `status`, `performedById`,
    `specialty`; «همه» is left off by `PmScheduleGateway`), ANDed by the API. Every filter set, hidden
    ones too, is an `app-active-filters` chip («وضعیت: با تاخیر») under the bar; «پاک کردن همه»
    puts all five back on «همه». A `.pm-date-note` under it says which date the visible view goes by.
  - **Table** (`pm-schedule-table.ts`, `GET /pm-schedule/overview?from&to…`, rows by due date):
    the seven columns plus a row action «جزئیات» (`aria-label` «جزئیات {activity} {due date}», the
    calendar's details dialog); the equipment's name links to `/pm-plans/:id` for a role that passes
    `canReach('pm-plans')` (not the PM Inspector). The page sorts the whole answer by due date,
    then equipment, then activity (`sortedByDueDate` in `pm-schedule-order.ts`, issue #131), and
    pages it with a `mat-paginator` in the sheet's footer (10/25/50/100, 25 by default) — back on the
    first page after every read, so a filter or range change resets it — inside a data sheet whose `[sheetFilters]` hold
    «از تاریخ» / «تا تاریخ» (date-only `app-jalali-datetime-field`s, bound name = label) and «ماه
    جاری». Both bounds are `required` plus `dateRangeSchema`; any valid change reloads (no apply
    button); an invalid range asks nothing and the sheet says «برای دیدن موعدها، بازهٔ درستی انتخاب
    کنید.». A bound picked in the popup is not "touched" until focus leaves it, so an `effect` marks
    both touched on every range change — otherwise a back-to-front range would sit unexplained.
  - **Calendar** (`pm-calendar.ts`, `GET /pm-schedule/calendar?from&to…` with the shown month's
    bounds; chips placed by the API's `calendarDate` — the day done when late, else the due date):
    a `<section aria-label="تقویم PM">` whose only `h2` is the month («آبان ۱۴۰۵»), with «ماه قبل»
    / «امروز» / «ماه بعد». Saturday first from the start edge. **Each in-month day is a
    `role="group"` named by its Jalali date** («۱۴۰۵/۰۸/۰۳»); padding days are `aria-hidden` with
    neither role nor name, so the acceptance suite's `[role="group"][aria-label]` counts only the
    month. Today: `aria-current="date"`, a filled number and the word «امروز». A day shows three
    `app-pm-occurrence-chip`s (a button: «equipment · activity» over the status pill, with a status
    stripe on its start edge), then «+N مورد دیگر», which opens `PmDayOccurrencesDialog`. Choosing
    an entry there **closes it with the occurrence** and the calendar opens the details in its place
    (one dialog at a time; `restoreFocus` is the overflow button, since the list is gone). Below
    40rem of its own width (a container query) the grid becomes one column, each day with its
    weekday, and the padding days drop out. Material has no month grid with content, so the grid
    and the chip are built from tokens.
  - **`PmOccurrenceDetailsDialog`** lists eight facts as one `<dl>` — تجهیز، فعالیت، موعد (the
    original due date)، زمان انجام، وضعیت، مقدار تاخیر، انجام دهنده، توضیحات — «—» when absent; its
    «بستن» is `app-dialog-head`'s close button (no second one, or the name would be ambiguous). Two
    facts to a row so all eight fit at 720px tall, and `mat-dialog-content` carries `tabindex="0"`:
    a taller dialog scrolls, and axe's `scrollable-region-focusable` fails a scrolling region with
    nothing focusable in it (the close button sits outside the content).
  - **Jalali months are `JalaliMonth`** (`core/date/jalali-month.ts`), a value object over
    `date-fns-jalali` (the datepicker adapter's library): `containing(date)`, `of(year, month)`,
    `firstDay`/`lastDay` as local midnights (feed them to `toIsoCalendarDate`), `title`, `plus(n)`,
    `equals`, and `weeks()` (Saturday-first, padded with `inMonth: false` days). Both views take
    their bounds from it — the default range and the calendar's request — and the current month is
    always `JalaliMonth.containing(tehranToday())`.
- **PM work is recorded only after a QR scan** (issue #161, design
  `docs/superpowers/specs/2026-12-19-pm-scan-only-recording-design.md`; QC's flow is the precedent,
  see [Production QC](#production-qc)). Nothing else records: the daily list and the dashboard are
  view-only, and `RecordExecutionDialog` is gone.
  - **The daily list's «اسکن QR تجهیز»** (filled, `qr-code`) is the one such button on the page, in
    a `.pinned-actions__bar` on a `.pinned-actions` column — pinned to the bottom of a phone's
    screen (see "Phones"). `_pinned-actions.scss` also raises `scroll-padding-block-end` to both bars'
    height on any page with pinned actions, so a focused equipment header never lands under them.
    `?scan=true` (the PM Inspector's home shortcut) starts the scan once after the first render, then
    drops the parameter with `replaceUrl`.
  - **`PmScanDialog`** («اسکن QR تجهیز»): `QrCameraScanner` and `equipmentIdInQrPayload` from
    `core/qc/`, QC's camera messages (`CAMERA_MESSAGES`, `INVALID_QR`) and stylesheet. A recognised
    code re-reads `GET /pm-schedule/daily` and closes with that equipment's rows (`rowsOf`: overdue
    first, then due, the API's order) — no new read endpoint. With none (nothing due, retired,
    unknown) it closes all the same, and the page opens no recording dialog but says «برای این تجهیز
    کار سررسیده یا عقب افتاده ای نیست» (`NOTHING_DUE`, written as the suite and the design give it, no
    ZWNJ) in a `role="status"` note under its header until the next scan. A foreign code keeps the
    dialog open with «QR نامعتبر است…».
  - **`PmRecordingDialog`**: `app-dialog-head` titled exactly the equipment's name, no head close
    button, footer «پایان»; Escape and the backdrop close it too (open with `disableClose: true`),
    always with whether anything was sent — the page then re-reads, keeping `openEquipment`. A
    `mat-table` «کار» | «وضعیت»; each row (`tr`) holds a `mat-checkbox` named «{activity} {Jalali
    due date}» (`formatJalaliCalendarDate`, as the list writes it, the date inside the label) and
    the row's `app-pm-status-badge`. A ticked row adds «توضیحات {activity}» (≤ 2000) and «ساعت کارکرد
    {activity}» (suffix «ساعت»). Its outlined «ثبت انجام» says «دست کم یک کار باید انتخاب شود»
    (`role="alert"`) with nothing ticked; otherwise a submit stacks `PmSubmissionDialog`. After a
    sending, the recorded rows are unticked and today's list is re-read, so they leave the dialog;
    with none left it says `NOTHING_DUE`. Nothing in it is named «بستن».
  - **`PmChecklist`** (page-scoped, one per equipment, like `QcChecklist`) holds `rows` — the
    recording dialog's **signal-form model** (`applyEach`: hours validated only while ticked) —
    re-aligned to what is offered (`offer`), plus the pending submission: an unsettled sending is
    `hold`, and the next «ثبت انجام» on exactly the same ticks, notes and hours (after «پایان» and a
    rescan too) reuses its `submissionId` (`newSubmissionId` from `core/qc/`).
  - **`PmSubmissionDialog`** («ثبت انجام کارهای PM», the equipment as subtitle, no head close button)
    has nothing to ask, so it **sends as it opens** through `PmScheduleGateway.recordExecutions`
    (`POST /equipment/{id}/pm-executions`, `{ submissionId, items }`, blank notes and absent hours
    left out). The answer replaces the list inside a `role="status"`: one `<li class="result">` per
    item, «ثبت شد», or «ثبت نشد» and `pmRefusalReason` (`server-errors.ts`: `pm-plan-item-deactivated`
    ««…» در برنامهٔ «…» فعال نیست.», `pm-plan-item-not-found`, `equipment-retired`,
    `pm-occurrence-already-recorded`), then «بستن» alone — a per-item refusal is final. No answer
    (0, 5xx) is the alert with «انصراف» / «ارسال دوباره» (same id, same body); a whole-submission
    refusal (403, 404 `entity-not-found`, 409 `pm-submission-mismatch`) the alert with «بستن». «بستن»
    appears only with an answer — the suite's sign that it is in.
  - **Operating hours** are **`type="text"` `inputmode="decimal"`, never `type="number"`** — the
    acceptance suite types «دوازده», which a number input silently drops.
    `features/pm-schedule/operating-hours.ts` reads Persian/Arabic digits and «٫», ≥ 0, ≤ 1,000,000,
    ≤ 2 decimals; anything else is the field's `mat-error` on submit (nothing is sent); empty omits
    `operatingHours`. `subscriptSizing="dynamic"` lets the sentence wrap at 375px.
  - The history dialog (`PmExecutionDetailsDialog`) adds «تخصص» and «ساعت کارکرد دستگاه» — «N ساعت»
    or «ثبت نشده» (`operatingHoursLabel`, never 0 for `null`) — and, now that it can scroll, its
    content carries `tabindex="0"` (axe `scrollable-region-focusable`).
- **`/pm-dashboard` is «داشبورد مدیریتی فنی»** (issue #89), in «فنی»'s «گزارشات» folder (issue #108), title «داشبورد مدیریتی
  فنی · کابلان»; since issue #112 it is the Technical Manager's fourth home shortcut (group «فنی»). One `GET /pm-dashboard` with
  `periodDays` and `equipmentId` (`PmDashboardGateway`) answers every panel, so all stand on the API's one "today";
  the page derives no figure. «بازه زمانی» (7/30/90, default 30) and «تجهیز» («همه تجهیزات», then
  `GET /equipment`, retired marked) are `mat-select`s on a signal form; a change shows the progress
  bar in the same render and keeps the previous figures on screen until the answer (a
  `linkedSignal` over the `rxResource`). «آخرین به‌روزرسانی» is `generatedAt`; «به‌روزرسانی»
  re-reads. The markup is the acceptance suite's contract:
  - the four cards («سررسید امروز», «عقب افتاده», «انجام شده امروز», «موعدهای ازدست رفته») are
    `aria-pressed` buttons whose text is title, figure, note — joined by `&ngsp;`, since Angular
    drops whitespace between elements and «سررسید امروز۱» would not match a name starting with the
    title; only the last card's note has digits, after the figure;
  - each panel is a `<section aria-labelledby>` named by its `h2`; «عملکرد PM» and «پوشش برنامه
    PM» give their figures as one `<dl>` of `<dt>`/`<dd>` pairs (`pm-dashboard-figures.ts`: «۷۰٪»,
    «داده کافی وجود ندارد», coverage «—», average «۳ روز» / «۳٫۵ روز» / «-»);
  - «فاقد برنامه» (`aria-expanded`) unfolds the list of links to `/pm-plans/:id` in the panel, in
    the DOM **only while open** — the suite counts the links to decide whether to click;
  - «بیشترین عقب افتادگی» and «برنامه هفت روز آینده» are `mat-table`s, empty message under them;
    the latter's equipment links to `/pm-plans/:id` (issue #112). Each pages its rows in the browser
    through its own `PagedRows` (issue #159): 10 at first, an `app-rows-paginator` under the table
    inside its panel (outside `.pm-panel__table`, which folds into cards on a phone). A new «بازه
    زمانی» or «تجهیز» starts both over from the first page, keeping their size; «به‌روزرسانی» keeps
    the page (or the last one left). The empty messages read the
    whole lists;
  - «درصد پایبندی» and «درصد تکمیل» are the panel's key figures (`pm-figure--key`, the cards' size),
    each `dt` holding an icon button «توضیح درصد …» whose `matTooltip` (toggled on click too, for
    touch) is its `aria-describedby`: on time, and done at all, as shares of the period's past due
    dates (issue #112). The `dt`'s text stays exactly the label.
    Panels take a row each, so these tables have the page's width and fold into cards only on a
    phone (half-width panels fell under `appStackedTable`'s 40rem on a desktop).

  **«فعالیت های نیازمند پیگیری»** (`PmFollowUpSheet`) filters in the browser, from the same
  response: a card, a trend point or a «بیشترین عقب افتادگی» row's «پیگیری» sets a `focus`
  (`pm-follow-up.ts`, shown as a removable «نمایش» chip; a new period or equipment lifts it), ANDed
  with «وضعیت» and «جستجو» (`matchesSearch`); `matSort` on every column but «عملیات»; paginated.
  Rows offer «جزئیات» (`PmOccurrenceDetailsDialog`, from the row's data) only — **no recording from
  the dashboard** (issue #161): a PM is recorded only after scanning its equipment's QR on the daily
  list. `recordable` still decides which due and overdue rows the cards count.
  «خروجی اکسل» is the client-side CSV (see [File downloads](#file-downloads)).

  **The trend chart (`PmTrendChart`) and the coverage donut are hand-built SVG, not a chart
  library.** Maintained Angular chart libraries draw to a canvas or write colours as inline
  attributes, so their colours could not be the `--mat-sys-*` `light-dark()` tokens that
  `make lint-styles` demands, nor follow the colour scheme; Material has no chart. Lines are SVG strokes
  (`vector-effect="non-scaling-stroke"`, x mirrored for right-to-left: time runs from the start
  edge), markers HTML placed with `inset-inline-start`, all coloured by the stylesheet. The token
  palette has no colour-blind-safe pair (primary green and tertiary copper fail deuteranopia), so
  adherence is solid with round markers and completion dashed with square ones, both in the legend.
  The plot is `aria-hidden`; its pointer hit areas (`tabindex="-1"`) carry a `matTooltip`, a
  crosshair and a click that selects the point (a `role="status"` caption states it) and narrows
  the table. **«جدول روند»** (an expansion panel, `appStackedTable`) lists every point with its own
  «نمایش موعدهای {range}» button — the text alternative and the keyboard's way in. «روزانه» /
  «هفتگی» is a button toggle, weekly first (a 90-day period is 89 daily points). The donut is one
  ring: the covered share in primary over a neutral track, so it reads by length, not a second hue.

- `[formField]` refuses a static `min` attribute (NG8022) — put bounds in the schema.
- **The audit log reads maintenance entries in the pages' words**: record types `Equipment`
  «تجهیز», `MaintenanceActivity` «فعالیت تعمیرات و نگهداری», `PmPlanItem` «برنامه PM»,
  `MaintenanceExecution` «انجام PM»; actions `Retired` «کنار گذاشتن» and `Deactivated`
  «غیرفعال‌سازی» (delete-toned badges, the record kept) and `Reactivated` «فعال سازی دوباره»
  (update-toned, «دوباره فعال‌شده» in the changes dialog); field keys as the column labels, and
  `dueDate` / `firstDueDate` / `performedAt` values in Jalali (`fieldValue`). A reactivation's
  `firstDueDate:<activity>` line reads «اولین موعد تازه {activity}», its value Jalali too. The «نوع
  رویداد» column names some entries by their record (`actionLabel(recordType, action)` in
  `action-labels.ts`; the filter options keep the bare `ACTION_LABELS`): `MaintenanceExecution`
  `Deleted` «حذف سابقه انجام», `PmPlanItem` `Deleted` «حذف ردیف غیرفعال برنامه», `Equipment`
  `Deleted` «حذف تجهیز», `Equipment` `Reactivated` «فعال سازی دوباره تجهیز». `AppRecordType` and `AppAuditAction` are unions every label map
  is a `Record` over, so a new backend value fails the typecheck until it is labelled everywhere
  (four maps, the changes dialog's «…‌شده» subtitle among them).

## Production QC

Quality-control activities defined once, assigned to equipment, and recorded as done by scanning the
equipment's QR code (issue #119). The API keeps QC in its maintenance module; «کنترل کیفیت» is a
frontend grouping. Four menu pages plus each equipment's QC folder:

| Path                        | Label                 | Category                | Roles                                  |
| --------------------------- | --------------------- | ----------------------- | -------------------------------------- |
| `qc-activities`             | فعالیت‌های QC         | `master-data`           | system_admin, management               |
| `qc-equipment`              | پرونده QC تجهیزات     | `quality-control`       | system_admin, management               |
| `qc-equipment/:equipmentId` | (no entry: within)    | `quality-control`       | as `qc-equipment`                      |
| `qc-inspection`             | بازرسی حین تولید      | `quality-control`       | system_admin, management, qc_inspector |
| `qc-executions`             | پایش بازرسی حین تولید | «کنترل کیفیت › گزارشات» | system_admin, management               |

`factory_manager` (issue #130) reaches every one of them too, wherever `management` does. Home
shortcuts (issue #130): the QC Inspector's «بازرسی حین تولید» and «اسکن QR تجهیز»
(`/qc-inspection?scan=true`, see [Authorization](#authorization)), the Factory Manager's «بازرسی حین
تولید». Deleting a QC record is `canDeleteQcRecords` (System Admin alone).

- **`/qc-activities`**: h1 «فعالیت‌های QC», «تعریف فعالیت QC», a table «عنوان فعالیت» | «تجهیزات
  تخصیص‌یافته», rows' «ویرایش {name}» / «حذف {name}». The dialog's one field is «عنوان فعالیت»; a blank
  title (spaces too) is its `mat-error` on submit, «ثبت» stays enabled; the field stops at the API's 200
  characters (signal forms' `maxLength` writes `maxlength`), and the API's 400 for the field is worded
  missing or too long by the title sent — it names the field, not the rule; a taken title
  (`qc-activity-name-taken`) sits on the field. In-use refusals are the dialog's alert via
  `recordHasDependentsMessage`; a rename saves through `CorrectionConfirmation` (always correctable —
  the title is the only field). Nobody deletes an activity in use.
- **`/qc-equipment`** is `/pm-plans`' shelf over `GET /qc-equipment` (line «N فعالیت QC» / «بدون فعالیت
  QC», retired equipment in the archive panel). **`/qc-equipment/:id`** (`QcEquipmentFolderPage`) has
  two sections in **two tabs, the records first** (issue #157, as in the technical folder: ordinary
  tab content, never `matTabContent`; every folder opens on the records; the tab group sits inside
  `@if (shownEquipment())`, so a failed re-read's banner stays above it): `QcExecutionHistory`
  «سوابق انجام فعالیت‌ها» for that equipment, then `QcAssignedActivitiesSection` «فعالیت‌های QC تجهیز»
  («آخرین انجام» or «بدون سابقه»; «افزودن فعالیت» picks from the catalog minus what is assigned; per
  row «حذف تخصیص», told apart by `aria-describedby`, its confirmation saying the records stay) —
  read-only with a note for retired equipment.
- **`QcExecutionHistory`** (`features/qc-executions/`) is shared by the folder (`equipmentId` set) and
  the report (`equipmentId` `null`, adding an «تجهیز» filter and column). Filters go to
  `GET /qc-executions` (`qc-history-filters.ts`): «فعالیت», «ثبت کننده», «شماره ردیابی» (asked 400ms
  after typing pauses), and «از تاریخ» / «تا تاریخ» as whole **Tehran** days
  (`core/date/tehran-day-bounds.ts`, UTC+03:30 — the API takes strict ISO instants). Under them the
  counts table, then the records: activity, «ثبت کننده», «زمان انجام», «فاصله از انجام قبلی» — **10
  at a time** (issue #157, `PagedRows` over the API's whole answer, the filters as `restartOn`;
  «N نتیجه» and the counts table stay on every record). A row's
  «جزئیات» («جزئیات {activity} {time}») is stretched over the row like `/orders`; it opens
  `QcExecutionDetailsDialog` (adds «انجام قبلی», «شماره ردیابی», «توضیحات»), whose System Admin
  footer «حذف سابقه» confirms in a stacked dialog and closes the details with `'deleted'`.
- **`/qc-executions` is the inspection monitoring dashboard** (issue #145, renamed from «سوابق
  فعالیت‌های QC»; path and roles unchanged). One `GET /qc-executions/dashboard` per filter change
  (`QcExecutionsGateway.dashboard`) answers every tile, table and chart. «بازه زمانی»'s presets go as
  `period` (the server's now); «بازه دلخواه» reveals two `app-jalali-datetime-field`s whose picked
  fields are read as **Tehran** wall clock (`core/date/tehran-wall-clock.ts`, the end minute taken
  whole) and sent on «اعمال بازه» only (`qc-dashboard-range.ts`: both bounds, end not before start). The
  line under the filters states the answer's `from`/`to`. Three `mat-tab`s, each table sorted and
  paged in the browser by `TableView` (`table-view.ts`, missing values last): «پایش تجهیزات»
  (default; no visit is a **neutral** «بدون ثبت در این بازه» tag — never a warning colour, by
  rule), «پایش بازرسین» plus `QcVisitDistributionChart` (a hand-built strip plot: one track per
  inspector, each mark a button named «{inspector}، {equipment}، {time}», one tab stop per track,
  arrows walk it), and «آخرین بازدیدها و سوابق» — the visits, or (a button toggle) the unchanged
  `QcExecutionHistory`, whose delete reloads the dashboard. The equipment and inspector details
  dialogs open with `panelClass: 'dialog--wide'`; the inspector's is derived client-side
  (`qc-inspector-profile.ts`). Gaps are worded by `formatQcGap` (`null` → «قابل محاسبه نیست»).
- **Every QC time is on Tehran's wall clock** (`core/qc/qc-time.ts` → `formatTehranJalaliDateTime`),
  as the business states it; never the viewer's zone here. **`/qc-inspection` says how long ago**
  instead (`qcTimeAgo(iso, nowMs)`, `qcLastVisit(lastPerformedAts, nowMs)`): the largest whole unit
  only, rounded down, Persian digits — «همین الان» under a minute (and for an instant a little ahead
  of the browser's clock, never a negative number), «N دقیقه پیش», «N ساعت پیش», «N روز پیش» from 24
  hours on (a day is 24 hours, not a calendar day). `null` is «بدون سابقه»; an equipment none of whose
  activities was recorded is «بدون بازدید» (`NO_VISIT`). The recording dialog's checklist keeps
  `qcLastExecution`'s exact time, as do the history, the folder and the dashboard.
- **The interval** (`core/qc/qc-interval.ts`): the API's whole `intervalMinutes` as its non-zero day,
  hour and minute parts joined by « و », Persian digits — «۱ روز و ۳ ساعت و ۲۰ دقیقه», «۲ ساعت»; `0` is
  «۰ دقیقه», `null` «بدون سابقه قبلی». The API computes it over every record, so no filter changes it.
- **`/qc-inspection`**: h1 «بازرسی حین تولید», filled «اسکن QR تجهیز», then a data sheet holding one
  `mat-accordion.qc-equipment-list[multi]` of **closed** panels, one per equipment
  (`GET /qc-inspections`, the API's order), as `/pm-schedule/daily` does. The header (a button with
  `aria-expanded`) is one line: `.qc-equipment__title` (exactly the name; it takes the free space and
  wraps only when very long) and `.qc-equipment__last-visit` (a clock glyph and the time since the
  equipment's last visit — the latest `lastPerformedAt` of its activities — via `qcLastVisit`; plain
  secondary text, «بدون بازدید» included, never a warning colour; `nowrap`, at the end edge before the
  arrow — no «از آخرین بازدید» label, it ran too long on a phone). Opening a panel draws
  (`matExpansionPanelContent`) a table with exactly «فعالیت» | «آخرین انجام», activity cells **plain
  text**, each last execution worded by `qcTimeAgo`; there is no `<section>` or `h3` per equipment.
  Nothing is open at first; several may be. **The open ids live in the page** (`openEquipment`), so a
  re-read after a recording, or a failed one then «تلاش دوباره», keeps the same equipment open;
  nothing is remembered after leaving. A `now` signal, moved on every minute by a `setInterval`
  cleared through `DestroyRef`, keeps the times current. The accessibility gate opens «اکسترودر
  نمونه» (`openQcEquipment`) before grading the table. Keep the shape and
  keep it free of other progress bars (the sheet's is the "loading" signal). **Recording starts from
  a scan only** (issue #119, restored after #132 had made the list itself recordable): the code on
  the machine is the proof the person stood at it, so the page has no checkbox, no notes and no
  «ثبت انجام», and there is no fallback (no manual pick, no image upload). A scan closing with an
  equipment opens `QcRecordingDialog` for **that equipment alone** (`restoreFocus` «اسکن QR تجهیز»,
  `disableClose: true`); when it closes having sent something, the list is re-read. On a phone the
  button is pinned to the bottom of the screen (issue #160, `.pinned-actions` — see "Phones"); it
  stays the only «اسکن QR تجهیز» on the page.
- **`QcRecordingDialog`**: `app-dialog-head` titled exactly the equipment's name — its accessible
  name — with **no head close button**; its body is the equipment's checklist; its footer one text
  button «پایان» (`close` icon). Escape and the backdrop go through the dialog too, so every way out
  closes with whether anything was sent. After a sending it re-reads the equipment
  (`GET /qc-inspections/{id}`) so its «آخرین انجام» moves. **Nothing in it may be named «بستن»** —
  that is the submission dialog's "answer is in" signal (below).
- **The checklist** (`QcEquipmentChecklist`, the recording dialog's body; state in `QcChecklist`): the
  table «فعالیت» | «آخرین انجام», each activity cell a `mat-checkbox` named exactly by the activity
  (no equipment heading of its own — the dialog names it); a ticked row adds an optional «توضیحات
  {activity}» textarea (2000 characters). Plain signal state, not a signal form. Its outlined «ثبت
  انجام» says «دست کم یک فعالیت باید انتخاب شود.» (`role="alert"`) with nothing ticked, else opens
  `QcSubmissionDialog` stacked over the recording dialog, with `disableClose: true` — the dialog
  handles Escape and backdrop itself (ignoring both while a sending is on its way), so every way out
  closes with `{ sent, recorded, settled, trackingNumber }`. On close the recorded activities are
  unticked (refused ones stay ticked). **`QcChecklist` is page-scoped**: the page keeps one per
  equipment (a `Map` by id) and hands it to each recording dialog, so ticks, notes and a pending
  submission survive closing the dialog and scanning the same equipment again.
- **The submission id belongs to the checklist, not the dialog** (`core/qc/submission-id.ts`:
  `crypto.randomUUID`, with a `getRandomValues` fallback for a non-secure context). A dialog closed
  unsettled — its last sending got no answer, so some activities may be recorded — leaves the
  submission **pending** in `QcChecklist` (`hold`): the next «ثبت انجام» on exactly the same ticks
  and notes — after «پایان» and a fresh scan of the same equipment too — reopens it with the same id and its tracking number, locked, under a `.dialog-notice`.
  It is released once every activity got an answer (or the whole of it was refused), or as soon as
  a tick or a note changes — then the next one is new. Never draw the id in the dialog: an
  «انصراف» after a lost answer would make the resend a new submission and record twice.
- **`QcSubmissionDialog`**: «شماره ردیابی» (required, blank or spaces refused on the field), the
  ticked activities, «انصراف» / «ثبت», sent through `QcInspectionsGateway.recordTogether`
  (`POST /qc-equipment/{id}/executions`) under the checklist's id. The tracking number locks once
  sent (unlocked only by a 400 on it — nothing recorded). The answer replaces the list:
  per activity «ثبت شد» or «ثبت نشد» and the reason (`qcRefusalReason`), then «بستن», plus «ارسال
  دوباره» — same id, same body — while something was refused. No answer (status 0, 5xx) is the alert
  — some activities may already be recorded, «ارسال دوباره» is safe — with «انصراف» / «ارسال دوباره»; a whole-submission refusal (403, 404, `equipment-retired`,
  `qc-submission-mismatch`) is the alert with «بستن» alone. The head has no close button: «بستن»
  appearing is the acceptance suite's sign that the answer is in, so nothing else may carry that name.
- **The QR payload is `CABLAN-EQ:<equipment uuid>`**, plain text, owned by the frontend
  (`core/qc/equipment-qr.ts`: `equipmentQrPayload` / `equipmentIdInQrPayload`); the backend only ever
  sees the id, so a rename never invalidates a printed code. Change it in that one file.
- **The camera is a thin adapter**: `QrCameraScanner` (`core/qc/qr-camera-scanner.ts`, abstract,
  `useExisting` `ZxingQrCameraScanner` — `@zxing/browser` on the back camera, `import()`ed on start).
  It has no wording or parsing; `cameraFailureOf` maps `getUserMedia`'s errors to
  `denied`/`missing`/`busy`/`unsupported`/`failed`. `QcScanDialog` holds every message («QR نامعتبر
  است…» while scanning on; a retired equipment, one with nothing assigned, an unknown one, each camera
  failure, with «اسکن دوباره»), releases the camera on destroy, and closes with the equipment; the page
  then opens its recording dialog. Specs provide a fake `QrCameraScanner` that "shows" a text; a
  browser fakes the camera itself (below) — the product carries no test hook. Camera access needs a secure context (https or localhost).
- **«دانلود QR تجهیز»** is an item of `/equipment`'s row menu, in-service equipment only.
  `EquipmentQrSheet` (`core/qc/equipment-qr-sheet.ts`) builds an A5 PDF: the equipment's name drawn
  **on a canvas in Vazirmatn** (the browser shapes the Persian and lays it right to left) and embedded
  as an image — `jspdf`'s own text cannot shape Arabic script — then the QR as vector squares, the
  payload in small Latin type under it; `compress: true` (uncompressed it was ~0.5 MB). Saved as
  «QR {name}.pdf» through `FileSaver`. **`qrModules` reads every code back before printing it**
  (issue #134): ZXing's reader fails, at some module sizes, on ~5% of the codes its own encoder
  makes (by text, so that sticker would never scan; `TRY_HARDER` changes nothing, 0.23 is the latest).
  It renders the matrix at several module sizes, whole and fractional, and on a miss re-encodes in
  each other mask pattern (then EC Q, H) — the port has no mask hint, so `encodeWithMask` replays
  `QRCodeEncoder.encode`'s public steps. Same text, same printed size. Its spec proves it over 200
  seeded ids plus a known failing one. Headless Chromium saves any non-ASCII download name as
  `download` — the Excel exports too; a real browser keeps it.
- **Dependents** (`recordHasDependentsMessage`): `qc-assigned-equipment` «N تجهیز («…»)»,
  `qc-activity-execution` «N سابقه انجام QC», `qc-assigned-activity` «فعالیت های QC («…»)» (no count),
  `qc-equipment-execution` «سوابق انجام QC (N سابقه)».
- **Audit log**: record types `QcActivity` «فعالیت QC», `QcExecution` «انجام QC» (`Deleted` «حذف سابقه
  انجام QC»); an assignment is an `Equipment` edit with field `qcActivity` «فعالیت QC».

## Manufacturing information (MI)

An MI («روش تولید») is a product's recipe: a unique MI code, a standard length («متراژ
استاندارد») and the composition (components, each with its materials, in order) — the composition
moved here from the product (design `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`,
ADR 0011). A product may have several MIs; standard BOMs, orders and daily BOMs all refer to an MI.
`core/manufacturing-instructions/` holds `ManufacturingInstructionsGateway` (`list(productId?)` —
`GET /manufacturing-instructions`, `{ items }`, optionally narrowed by `productId` — `register`,
`update` (`PATCH` answers the read model), `delete`). Writers are `canManageManufacturingInstructions`
(مدیر سیستم، مدیریت، مدیر کارخانه); the API lets every production role read.

- **`/manufacturing-instructions`** (`features/manufacturing-instructions/`), menu «روش تولید (MI)»
  under «اطلاعات پایه», directly above «محصولات», for `MANAGERS`. h1 «مدیریت روش‌های تولید (MI)»,
  description «برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه», filled «افزودن
  روش تولید (MI)» (writers), a data sheet «فهرست روش‌های تولید (MI)» searched by «جستجوی کد MI یا
  محصول»;
  columns «کد MI», «محصول» (full name), «کد محصول» («-» when null), «متراژ استاندارد» (Persian
  digits), and the row menu «عملیات بیشتر برای {miCode}»: «ویرایش», «تعریف روش تولید (MI) مشابه»,
  «تعریف آنالیز استاندارد» (`canManageStandardBoms`), then «حذف» under a divider. Writers also read
  products, components and materials for the form. After a delete the list re-reads and focus goes
  to «افزودن روش تولید (MI)».
- **`MiFormDialog`** («ثبت روش تولید (MI) جدید» / «ویرایش روش تولید (MI) {miCode}», submit «ثبت
  روش تولید (MI)»; a similar MI opens under the registration title):
  the product picker («<full name> — <full code>», the full name once chosen; a fixed product is a
  plain «محصول:» line), «کد MI» (taken: `mi-code-already-exists` on the field), «متراژ استاندارد»
  (blank until typed, above zero), then the composition editor: «افزودن جز», per component a
  material list with «افزودن مواد اولیه», and «انتقال {name} به بالا/پایین» buttons to reorder
  (focus follows the moved row). An MI with no component is refused at the form root before sending.
  In use, edits are refused (`recordHasDependentsMessage()` at the form root), except the System
  Admin's correction (issues #136, #147) — see [Gateways](#gateways-how-features-reach-the-api).
- **`ConfirmDeleteMiDialog`** («حذف روش تولید (MI)», head and button) names the MI; an MI in use
  shows the refusal in the dialog.
- **Products**: a product's page lists its MIs and their standard BOMs and writes them through these
  same dialogs, the product fixed (see [The product pages](#the-product-pages)); a new product is
  offered its MI (the chain under [Directory layout](#directory-layout)).
- **Standard BOMs** pick an MI («روش تولید (MI)», a searchable select of «<MI code> — <product>»), and
  their composition is the MI's, read-only, with only the weights typed; the MI is locked in the edit
  form, which never sends `manufacturingInstructionId`. The list adds «تاریخ ثبت» (Jalali, viewer's
  zone) and «جاری» («بله»/«خیر»: the MI's newest standard BOM is its current one), and is ordered by MI code, then
  registration, oldest first; the report's detail shows both facts. Refusals
  `standard-bom-manufacturing-instruction-not-found` / `-immutable`, `standard-bom-weight-repeated`
  and `standard-bom-line-not-in-mi` are worded at the form root.
- **Daily BOMs carry `miCode` and `standardBomId`** — the standard BOM pinned at registration, or
  `null` when the MI had none. Unpinned, the analysis is **«بدون آنالیز استاندارد»**: the preview
  says so in a `.dialog-notice` instead of differences, the dashboard card in a
  `p.analysis__no-standard` (its standard weights «-», no pills), the report detail in an «آنالیز
  استاندارد» fact; the dashboard's `score`, `standardWeight` and `difference` are nullable for it.
  `BomFormDialog` picks from the MIs (`GET /manufacturing-instructions`), not standard BOMs and
  products; the daily-BOM report filters by `miCodes`.

## The product tree

`/products` shows a tree of folders beside the list of products (issue #151, [below](#the-product-pages)).
The tree is a **projection of the product classification** (issue #149, [below](#product-classification)): a folder per family, then one per
value in the family's tree order. Nothing on the page creates, names, moves or deletes a folder, and
products are rows of the list, never tree nodes. `fullName` and `fullCode` (the codes, «/»-joined) are the server's, stored,
never derived here. **Every other page shows a product by its `fullName`** — pickers, the daily-BOM
form, MI-code options — through `AppProduct.fullName` or the `productName` snapshots.

- **Unclassified products** are the ones from before families: `familyId` `null`, no `attributes`, at
  the root, a manual name ending in « *», code `TMP-<n>`. They can be edited and cloned; nothing puts
  one in a family.
- **Core.** `ProductFoldersGateway` (`core/products/product-folders-gateway.ts`) only lists, and
  updates a code. The tree is pure functions in `core/products/product-tree.ts`:
  `buildFolderTree(folders, products)` (siblings by code, each with its products counted to the bottom;
  a folder whose parent is unknown lands at the root, never lost) and `productTreePath`.
- **The server assigns every code** (issue #148): the smallest free of 01–99 under one parent, so the
  create form neither has «کد» nor sends one. The two edit forms keep it, **checked and sent only when
  changed** (`changedTreeNodeCode`, `core/products/tree-node-code.ts`: trimmed, digits made Latin),
  because `TMP-<n>` may not be typed but must survive a rename. A changed code is two digits, 01–99
  (`CODE_REFUSED`). **Order** (`compareTreeNodeCodes`): two-digit codes, any other code, none, then
  `TMP-<n>` last by `n`; ties by name.
- **The tree is a flat `mat-tree`**: only open folders' children are in the DOM, so a folder under a
  closed one is not a `treeitem` at all. Each `treeitem` carries `aria-label` = its own name — its
  content would otherwise add the code, the count and the buttons' names. A reload after a write keeps
  the page on screen (`firstLoad` is `status() === 'loading'`, not `isLoading()`), so open folders and
  focus survive. Arrow keys are the CDK's and follow `dir`: in RTL **ArrowLeft opens** a folder and
  ArrowRight closes it.
- **A folder's menu** holds «ویرایش کد» alone, so its button renders only with `canManageProductTree`.
- **Project one element per `@if` into `[pageHeaderActions]`**: a control-flow block with two root
  elements is not projected and renders nothing.
- **`ProductFolderDialog`** («ویرایش کد پوشه») asks «کد» alone and saves through
  `CorrectionConfirmation`, always correctable: it changes the full code of every product below.
- **`ProductFormDialog`, creating**: «خانواده محصول», then one `mat-select` per attribute, labelled by
  the attribute's name, in tree order. Each offers what the choices before it allow
  (`valuesAllowedIn`) and stays disabled until they are all made. It opens with what the
  selected folder already says (`classificationOf`). `settleChoices` drops a value the new branch no
  longer allows and keeps the ones another family shares; each dropped one is named under its attribute
  in a `role="status"`, judged again at every change, so a refusal the branch no longer makes goes away. A similar product opens with
  its source's choices; an unclassified source leaves the family to choose, and keeps its manual name.
- **`ProductFormDialog`, editing**: family and attributes are read-only facts — another combination is
  «تعریف محصول مشابه». Only naming, name and «کد» are sent, through `CorrectionConfirmation`.
- **Temporary products** (issue #152, design
  `docs/superpowers/specs/2026-12-16-temporary-product-registration-design.md`): a create form reads
  `GET /temporary-product-registration` each time it opens. While it is on, «روش ثبت» comes first, the
  classified way chosen; «محصول موقت (بدون طبقه‌بندی)» leaves «نام کامل» alone and needs no family.
  - The other way's fields are `hidden` in the form schema, not emptied, so neither way loses anything.
    The temporary name is a field of its own (`temporaryName`), which a similar product starts without
    its star; the name is sent as typed and the server adds « *».
  - `temporaryProductName` (`core/products/temporary-product-name.ts`) repeats the server's rule for the
    hint, Latin digits included — change both.
  - The family waits for this read too, so «روش ثبت» can't appear above it and shift it under a click.
    A failed read is a `.dialog-notice` with a retry, **not an alert**: `appRevealFormErrors` focuses
    the first alert, which must be the refused save's own.
- **A save with no family defined** is refused in an alert where the family select would be: there is no
  field to hold a `mat-error`.
- **Naming** (issue #141): `AppProduct.naming` is `'automatic'` (what a read without it means) or
  `'manual'`. The `mat-radio-group` «نحوه نام‌گذاری» (ZWNJ in the word) has «خودکار» / «دستی», bound by
  `[value]` + `(change)` rather than `[formField]` so a switch to manual can start from the automatic
  name. «نام کامل» is an `<output>` in automatic naming (`automaticProductName`, the server's rule: the
  family's name, then the values shown in names, in name order) and the required text field in manual.
  `name` is sent only in manual naming. An unclassified product's edit has no radios: always manual.
- **Product-tree refusals go to the form-level alert, never a field `mat-error`** — a taken code or
  full name, a full parent, a value missing or not allowed. A `mat-error` is no alert: a save refused
  under a field looked unanswered to anything waiting for the dialog to close or alert. Client-side
  validation and the server's 400 field errors still sit under their fields. Wording shared with the
  classification is `classificationRefusal` (`core/products/classification-refusal.ts`). Kind
  `product-in-use` reads «N محصول زیر این پوشه» for `recordType: 'ProductFolder'` only, and «N محصول
  دارای روش تولید» otherwise.
- **`SearchableSelectOption.chosenLabel`**: what the box shows once the option is picked, when
  shorter than the list's `label`. The MI form lists «<fullName> — <fullCode>» (filtered by
  either) and shows the full name alone once chosen.
- **`app-searchable-select` in a filter bar** takes `floatLabel="always"`, so its empty box shows the
  placeholder («همه مشتریان») at rest, and `subscriptSizing="dynamic"`, which reserves no error line.
- **`app-searchable-select` anchors its list below its error.** Focus opens the autocomplete list,
  and Material anchors it under the box — over the field's `mat-error`. So while an error shows
  (`showsError`: touched and invalid) `matAutocompleteConnectedTo` is the whole `mat-form-field`
  (`matAutocompleteOrigin`), error line included; otherwise it is unset and Material uses the box.
  It matters because `appRevealFormErrors` focuses the first invalid picker after a refused submit.
  Material types the input without `undefined`, hence the one commented cast in `listOrigin`.
- **`code`/`fullCode` may still be `null`** (`AppProduct`, the snapshots' `productCode`): shown as
  «-», listed after every code but `TMP-<n>`, matched by its full name alone.
- **The 48px touch-target trap on phones.** A 32px in-row icon button keeps Material's 48px touch
  target, which overhangs it by 8px each side. Flush with a scroll container's edge, it makes that
  container scroll sideways (the tree's sheet held 333px in 325px at 375px wide). The tree sits
  inset by `--cablan-space-2` (on `.folders`, not the rows: `matTreeNodePadding` owns each
  row's start padding). Any new row with edge-to-edge icon buttons needs the same inset.
- **`/boms` gained «کد محصول»** right after «نام محصول» (`productCode`, «-» when null), and nowhere
  else lists a product code. A full code wraps only after a «/» (`codeSegments`: each segment a
  no-wrap span, a `<wbr>` after it, so the cell's text stays the code). Even so the row was ~2rem
  wider than a 1280px sheet with the drawer open whenever a row offers «نمونه گیری مجدد», so between
  58rem and 64rem of sheet width the cells condense to `--cablan-space-1` a side, the outer edges
  keeping `--cablan-space-4` — **a deliberate deviation from issue #131's `--cablan-space-2`**, in
  that band only.
- **Audit log**: record types `ProductFolder` «پوشه محصولات», `ProductFamily` «خانواده محصول» and
  `ProductAttribute` «ویژگی محصول». Two kinds of field names carry data and are matched by pattern in
  `field-labels.ts`: `value:<attribute>`, and `allowedValues:<attribute>[:<branch>]`, the branch
  joined with « › ». Keep the labels nothing writes any more — folder registrations, deletions,
  `Moved` «انتقال», `parent` «پوشه والد» — old entries still need them. A new
  audit record type or action needs an entry in every label map — `RECORD_TYPE_LABELS`,
  `ACTION_LABELS`, the changes dialog's `ACTED_LABELS` and the page's `ACTION_KINDS`; once it is in
  the gateway's `AppRecordType` / `AppAuditAction` union, a missing entry is a compile error.

## The product pages

Issue #151, design `docs/superpowers/specs/2026-12-16-product-management-ux-design.md`: `/products`
finds a product, `/products/:id` («پرونده محصول») shows one in full. Both are in `features/products/`.

- **The list is derived, never fetched narrowed**: pure functions in `core/products/product-list.ts`
  over the complete reads. What the visitor chose is `ProductListStore` — in root, so it survives going
  to a product and back (scroll position included), and a `linkedSignal` on the session token, so
  nobody inherits another person's search. A chosen folder or filter value that is gone by now is
  dropped by derivation (`liveBranch`, `liveFilters`); the store is not rewritten.
- **The MIs are read beside the list, and their failure is not an empty answer**: the count is «نامشخص»,
  never 0, the «روش تولید (MI)» filter is off (a kept one is ignored) and a banner offers a retry. On the
  product's page a failed standard-BOM read likewise leaves the MIs, and a tab without its read has no
  count.
- **A write marks its row** («تازه ثبت شد» / «ویرایش شد») and says so in `.list-note`, a live region that
  stays rendered while empty. The mark is dropped on leaving the list, but an edit made on the product's
  page sets it for the return. `page: { of, otherwise }` is the page a product is on, `otherwise` once it
  is in no result; the page settles it to a number before each row action and on leaving.
- **`ProductActions`** (provided by each of the two pages) is register / edit / delete / offer an MI,
  shared by the row menu and the product's page; the page itself re-reads. After «تعریف محصول مشابه» on
  the product's page the navigation comes **before** the MI offer, since the shell moves focus on
  navigation and would take it out of the dialog.
- **Under 75rem the panes stack** (`STACKED` in `products-page.ts` and the same width in its
  stylesheet — change both). The tree starts hidden, and choosing a folder scrolls the list into view,
  instantly under `prefers-reduced-motion`; the tree stays open. 75rem is where the open drawer would
  leave the table under its 40rem stacking width.
- **What scrolls is the document or `mat-sidenav-content`, whichever overflows** — ask `scrollerOf`
  (`page-scroll.ts`), don't assume.
- **The filter selects float their labels always**, with «همه» as placeholder: in a narrow column the
  resting label lies over the select's centre and takes the click meant for it.
- **An accordion header with several spans needs `&ngsp;` between them**: Angular drops the whitespace,
  which runs the MI code into the next word in the header's accessible name.

## Product classification

Issue #149, design `docs/superpowers/specs/2026-12-15-product-classification-design.md`: a product is
registered by a **family** and a value for each of its **attributes**. `/product-classification` lists
the families and the attributes with their values, which every family shares;
`/product-classification/families/:id` is one family's structure. The second has no menu entry of its
own (`within` in `navigation.ts`).

- **«ثبت محصول موقت»** (`TemporaryRegistrationSection`, issue #152): the System Admin's switch, above the
  lists so their loading doesn't move it, its row drawn empty at full height until it is read so that it
  doesn't move them, and shown whatever their reads do. Its `aria-checked` is the
  **saved** state: drawn once read, moved only by the API's answer. A `mat-slide-toggle` flips itself on
  a click, so the section provides `MAT_SLIDE_TOGGLE_DEFAULT_OPTIONS` with `disableToggleValue`.
- **Rules are pure functions over `AppProductFamily`**, in `core/products/product-family-rules.ts`. A
  **branch** is one value id per attribute _before_ this one, in tree order; `null` is all branches. A
  branch's own list **replaces** the general one, never adds to it, so an empty own list closes the
  branch. `valueCoverage` names the first branch left without a value. Branches multiply: list them
  with `branchesOf`, which is capped and says `more` — never enumerate them in a template.
- **`product-classification-change-unconfirmed` is a prompt, not an error.** Every structure change
  that can alter products saves through `ClassificationConfirmation.save(send, returnFocusTo)`: the 409
  names the products, «تایید تغییر محصولات» shows what becomes of each, and «تایید و اعمال» sends the
  same body with `confirmed: true`. Any other refusal is thrown to the caller. It is not
  `CorrectionConfirmation`: the flag is `confirmed`, and the Factory Manager is asked too.
- **Refusals** are worded by `classificationErrorMessage(error, 'edit' | 'delete')`
  (`features/product-classification/server-errors.ts`) and shown in the alert of the open dialog, or of
  the section that was saved. In `NameDialog` and the new-family dialog only a 400 on `name` goes
  under the field (`mapNamedFormError`).
- **A family page's sections save separately and lose nothing.** An order, and each attribute-and-branch
  list, keeps its draft through a refusal, a declined confirmation and the reload another section
  causes. List drafts are dropped only when the family's attributes or tree order change, since a
  branch is then no longer the same one.
- **Trap: give such a `linkedSignal` a `computed` as its `source`, and read nothing else tracked in
  `computation`.** With an inline `source: () => …join()`, or a signal read in `computation`, every
  reload recomputes it and wipes the draft, even when the joined value is equal.
- **Trap: `disabledInteractive` does not stop a click.** The button keeps focus after a save that
  leaves nothing to save, but still fires, so its handler must check for itself.
- **Trap: reset a `mat-select` used as "add to the list" by hand** (`select.value = null`). `[value]`
  bound to a constant `null` never changes, so the option chosen last could not be chosen again after
  being removed.
- **Names on the page are a contract**: a family's link is named exactly by the family; buttons carry
  what they act on («تغییر نام مقدار مس», «بالا بردن مارک»); the sections are regions «مقادیر مجاز»,
  «ترتیب در درخت» and «ترتیب در نام»; an allowed value's checkbox is named exactly by the value, beside
  «نمایش <value> در نام».

## Orders and the daily-BOM form

An order («سفارش», issue #101) is a unique number with the MI codes (MIs) assigned to it;
a daily BOM is registered only for a defined order, with one of its codes. `core/orders/` holds
`OrdersGateway` (`list`, `findByNumber` — `null` on 404, the number trimmed, its digits Latin and
URI-encoded — `define`, `addMiCode`, `update`, `delete`).

- **Menu**: «برنامه ریزی» (`planning`, first of `WORK_AREAS`; a plain space, not a ZWNJ — the
  approved home scenarios name the group so, issue #130) → «سفارشات» (`/orders`), `OVERSEERS` — not
  the QC Inspector, whose daily-BOM form still finds an order through `findByNumber`
  (`GET /orders/by-number/:n`, still open to it). The Factory Manager's one home shortcut here.
  Writes are `canManageOrders` (مدیریت، مدیر کارخانه، مدیر سیستم).
- **`/orders`** (`features/orders/`, issues #111, #114) — a list, each order's details in a modal.
  The markup is the acceptance suite's contract:
  - **One search, client-side** over the whole `GET /orders` answer (`order-search.ts`):
    `app-table-search` «جست‌وجوی سفارش», the same field as `/materials`', matching the order number
    or any of its product names (`matchesSearch`, so digits fold) — not the MI codes, which the list
    doesn't show. No other filter (issue #114 dropped «محصول», which the search covers, and «آنالیز
    روزانه»). No match is the empty state «هیچ سفارشی با این جست‌وجو پیدا نشد.» with «پاک کردن
    جست‌وجو».
  - **The table**: `orderNumber` «شماره سفارش» (the cell's text is exactly the number, inside an
    icon-less button named «جزئیات سفارش <n>» — the one exception to "every button carries an
    icon", by the stakeholder's call), `products` «محصول» (each distinct product, a `<li>` each),
    `miCodeCount` «تعداد روش تولید (MI)». No daily-BOM column, **no row actions**. The hint above it is two
    sentences, switched by the cards' container query (`@container stacked-table (width < 40rem)`):
    «برای مشاهده جزئیات هر سفارش روی ردیف آن کلیک کنید.» for the table, «برای دیدن جزئیات هر سفارش
    روی کارت آن بزنید.» for the cards (issue #166). The button's hit area is stretched over its row
    (`::after`, `tr[mat-row] { position: relative; cursor: pointer }`), so a click anywhere on the
    row opens the details through the one control the keyboard reaches — never a `(click)` on the
    `tr`. On a phone each card also shows an `aria-hidden` `next` arrow (`mat-icon.order-chevron`)
    beside the button — not inside it, where Material's with-icon padding would shift the desktop
    button — at the card's end edge, `pointer-events: none` so the row's one hit area still takes
    the tap; the card keeps end padding so no value runs under it.
  - **The header**: the description is `description` + `descriptionDetail` (see "Phones"), so a
    phone reads only «هر سفارش و روش‌های تولید تخصیص‌یافته به آن». For writers the page column is
    `.pinned-actions` and «تعریف سفارش» sits in a `.pinned-actions__bar`, pinned to the bottom of a
    phone's screen; a reader gets neither, so no empty bar and no reserved room.
  - **`OrderDetailsDialog`** (`MatDialog`, 34rem; backdrop click and Escape close it): headed «جزئیات
    سفارش <n>» (`app-dialog-head`, so that is the dialog's name; its close is «بستن»), the list «روش‌های
    تولید (MI)» — each code beside its product in one row, a subgrid so the codes line up and a long name
    wraps in its own track — and, for writers, a footer «افزودن روش تولید (MI)», «ویرایش», «حذف» (named by
    their text alone; «حذف» `button--danger`, pushed to the far end). Below 40rem of viewport it
    opens full screen (issue #165, `panelClass: 'dialog--full-on-phone'`, see "Phones"): the codes
    scroll between a fixed head and footer, each code over its product at full width, «افزودن روش
    تولید (MI)» and «ویرایش» in one row and «حذف» alone under them, all 48px. No daily-BOM count. **One dialog
    at a time**: an action closes the details with `{ action, order }` and the page opens that
    action's dialog; when it closes the page re-reads if something was saved and reopens the details
    on the same order (cancelled too), except after a delete — then focus goes to «تعریف سفارش». The
    dialog reads the order through a signal over the page's list (`selected`, by **id**), so it shows
    the order as it now is and closes itself if the order is gone. Focus is restored by hand
    (`restoreFocus: false`): to the row's button, or — when an edit took the order out of the
    search's results — to the search box, else «تعریف سفارش»; a reopened dialog would otherwise
    hand focus back to a vanished button.
  - **The dependency rule shows before the attempt**: for anyone but the System Admin
    (`canCorrectRecordsInUse`), an order with `dailyBomCount > 0` has «ویرایش» and «حذف» disabled
    with `disabledInteractive` (focusable, `aria-disabled`; the click handlers ignore them) and
    `aria-describedby` → the visible reason `orderInUseReason(n)` (which still states the count — a
    warning, not a statistic). «افزودن روش تولید (MI)» stays open.
  - Writers also read `GET /manufacturing-instructions`: `miCodeOptions()` (`mi-code-option.ts`)
    names each MI code by its **product** («1001 — کابل 2.5») — every MI, one without a standard BOM
    included — and the dialogs take those options, not MIs.
- **`OrderFormDialog`** («تعریف سفارش» / «ویرایش سفارش …»): «شماره سفارش» and «روش‌های تولید (MI)», a
  `mat-chip-grid` (bound with `[formField]` — signal forms' CVA interop) whose input is a
  `matAutocomplete` combobox: typing narrows the options by code or product (`offeredMiCodes`), a
  pick becomes a `mat-chip-row` with a remove button «برداشتن <code>», a chosen code is no longer
  offered. Submit «ثبت» stays enabled; both required client-side (a run of spaces is blank). An edit
  sends the number and the **whole** list. An order with daily BOMs (only the System Admin gets
  here) has its codes locked — `disabled()` on the field, chips without remove, the hint
  `MI_CODES_LOCKED_HINT`. Saves through `CorrectionConfirmation` with `correctable` = the MI codes
  unchanged as a set. **`AddOrderMiCodeDialog`**: names the order, lists its codes with products,
  then «روش تولید (MI)», a single-value `matAutocomplete` (`[formField]` on the input) offering only codes the
  order lacks; the text must name one of them exactly (typed whole, any digits, or picked) or it is
  `MI_CODE_NOT_OFFERED`; submit «افزودن». **`ConfirmDeleteOrderDialog`**: names the order, «این کار
  قابل بازگشت نیست.», submit «حذف»; for the System Admin and an order with daily BOMs it adds «N
  آنالیز روزانه همراه آن حذف می‌شود.» — the API cascades for him alone.
  Dialog specs drive the autocompletes with `features/orders/testing/autocomplete.ts`
  (`typeInto` focuses then types, so the panel opens in jsdom; `pickMiCode` clicks the option).
- **`BomFormDialog`**: «شماره سفارش» comes first and is looked up (a `toSignal` pipeline, not
  `rxResource`, whose pending task would hold `whenStable()` until a spec flushes it) 400ms after
  typing pauses and at once on `blur`; an edit form looks its own number up as it opens; a
  re-sampling looks nothing up. «کد MI» is a `mat-select` of the order's codes — while registering
  the only code of a one-code order is chosen, a code the new order lacks is cleared (with the
  composition), and an undefined order is an `app-error-banner` in the form. In edit mode it offers
  the order's codes of the daily BOM's own product plus the current code (so a changed number never
  blanks the select); choosing one re-clones the composition, keeping each weight whose
  component/material pair both share, and the PATCH carries `miCode` and `components`.
  `bom-order-not-defined` lands on «شماره سفارش», `bom-mi-code-required` and
  `bom-mi-code-not-in-order` on «کد MI». A `mat-select`'s label has no `for`: specs find its field
  by `mat-label` text. **Layout is load-bearing**, because the acceptance suite's `isVisible()` is
  an occlusion check (`elementFromPoint` at the element's centre): «شماره سفارش» has a row of its
  own — half-width, its empty field's unfloated label (asterisk) sat at the input's centre and every
  registration timed out — and «کد MI» shares a row with «شماره ردیابی» (short labels, clear at
  half width). That shared row keeps a one-material registration inside the dialog at 1280×720:
  one field to a row overflowed, typing the weight scrolled «شماره سفارش» out of the scrollport,
  and the suite read "the form is gone" while the POST was still in flight. Two browser checks in
  `a11y/accessibility.spec.ts` pin both (empty fields hit at their centre; the order number still
  hit after a one-material composition's weight is typed). **«کد MI» is disabled while it has no
  options** (lookup pending, nothing typed, undefined order): a `mat-select` with none never opens
  its panel, so a click landing before the lookup answered was lost. A disabled field is not
  validated, so in that state an empty MI code is refused at the form root (`ORDER_FIRST`); root
  errors show only after a submit (`submitAttempted`), not while the number field is left. Edit
  mode always lists the current code, so it stays enabled.
- **The sample length** (issue #143, design `docs/superpowers/specs/2026-12-01-sample-length-design.md`).
  Registering and re-sampling take «طول نمونه (سانتی‌متر)» (ZWNJ; `type="number"`, a spinbutton) and
  the **sample** weights; the API stores the weight of one metre, `sample × 100 ÷ length` rounded
  half-up to 2 decimals. `core/boms/sample-length.ts` holds the same arithmetic for display
  (`perMetreWeight`, `rescaledWeight`, `isSampleLength`), done on exact decimal fractions (`BigInt`),
  never binary floats: 0.1 g over 80 cm is 0.13, not 0.12. The model holds `NaN` for empty.
  - **Validation**: whole centimetres above zero, no upper bound. Empty is `required`'s «طول نمونه را
    وارد کنید.»; 0, negatives and fractions are «طول نمونه را به صورت عدد صحیح بزرگ‌تر از صفر وارد
    کنید.» (`SAMPLE_LENGTH_*` in `server-errors.ts`, which also binds the API's `validation-error`
    on field `sampleLength` to the field). Nothing is sent while it is wrong.
  - **Layout**: it shares a `.field-row` with «نام محصول», so the form is no taller than before and
    the one-material fit at 1280×720 (above) holds; with no product name yet (create, before an MI
    code) it takes the row alone, when there is no composition to push down. At half width its long
    label would lie over the empty input's centre, so the field is `floatLabel="always"`. Moving it
    back to a row of its own fails `a11y/accessibility.spec.ts`'s «شماره سفارش» in-view check.
  - **«وزن یک متر»**: while registering and re-sampling each weight field's `mat-hint` reads «وزن یک
    متر: ۲۰ گرم», computed live from the length and the weight, or «وزن یک متر: -» while either is
    unusable. The edit form has none — its weights already are per metre.
  - **Edit**: the field opens with `AppBom.sampleLength`; a daily BOM from before it (`null`) opens
    empty and the field is optional there (still integer ≥ 1 if typed). Weights stay per metre.
    Changing a stored length rescales the weight fields on screen **from the weights the form opened
    with** — `rescaledWeight(opened, openedLength, newLength)`, the API's own rule, so typing 20
    then 30 gives the same as typing 30 — and the person may still override them. An empty or
    invalid length rescales nothing and is refused (clearing a stored length shows the required
    error and saves nothing); a legacy daily BOM given a length rescales nothing. The PATCH carries
    `sampleLength` **only when it changed**, with the final weights in `components`, so the API
    (which rescales only when no `components` are sent) never rescales twice.
  - **Where it is shown**: the row's «جزئیات» (`BomReportDetailDialog`, «طول نمونه (سانتی‌متر)», «-»
    for `null`). **No `/boms` column**: `reporting-bom.feature` pins the list's nine headers
    exactly. The dashboard's inline weight edit is unchanged (per metre, no length).
  - `material-weight-too-small` (a per-metre weight that rounds to 0) is the form's alert, worded
    client-side («وزن یک متر یکی از مواد اولیه به صفر گرد می‌شود؛ …»). The audit log labels field
    `sampleLength` «طول نمونه»; the edit details' «طول نمونه از … به … تغییر کرد» is API text.
- **Registering is not approving** (issue #113). `BomPreviewDialog` (after a registration or a
  re-sampling) says «آنالیز روزانه ذخیره شد و در انتظار بررسی مدیریت است.» (`role="status"`), names
  the analysis — product, «شماره سفارش», «شماره ردیابی», read with `GET /boms/:id` — links «مشاهده در
  داشبورد روزانه» to `/boms/dashboard`, and closes with the footer's filled «بستن» (the head has no
  close button, so the name is single); «ویرایش» is unchanged. Nothing there is named «تایید». The
  form says up front what it does: in resample mode a `.dialog-notice` that a fresh analysis is
  registered and the rejected one stays in the history; in edit mode, when the page passes the
  analysis's `approvalStatus` and it is reviewed, that saving a change returns it to «در انتظار
  تایید». A disabled «کد MI» says why in its `mat-hint` («ابتدا شماره سفارش را وارد کنید.», «در حال
  یافتن سفارش…», «این سفارش کد MI ندارد؛ در «سفارشات» تعیین می‌شود.»).
- **Dependents**: kind `order` reads «N سفارش» (a standard BOM an order holds). The audit log names
  record type `Order` «سفارش» and field `miCodes` «روش‌های تولید (MI)».

## Daily-BOM approval

Management and System Admin review daily BOMs on the dashboard — approve or reject, once; only an
edit sends a reviewed one back to pending (there is no revoke). The report and the dashboard both
show the result.

- **One vocabulary, `core/i18n/approval-labels.ts`**: `approvalStatusLabel` (`pending` «در انتظار
  تایید», `approved` «تایید», `rejected` «عدم تایید»), `reviewerLabel` (the name, or `NO_REVIEWER` —
  a plain hyphen `-`, not the em dash other missing values use, so report, dashboard, export and
  audit log read alike), `NO_MANAGEMENT_NOTE` (the same hyphen). The reviewer is labelled «تایید/رد
  کننده» everywhere; the management note («توضیحات مدیریت») is a rejection's reason or the reviewer's
  own edits noted on approval, one line each — render it with `white-space: pre-line`.
- **Issue #113's dashboard reading**: under the header a `<section>` «آنچه نمایش داده می‌شود»
  (`dashboard-scope.ts#dashboardScope`) lists the range, «وضعیت تایید» — «فقط در انتظار تایید
  (پیش‌فرض)» while the default is untouched — and any reviewer or number search, with «پاک کردن
  فیلترها» while there are products (with none the empty state carries it, so the name is never
  doubled). The tiles say they count «مطابق بازه و فیلترها». A card's lines read «وزن استاندارد» |
  «وزن ثبت‌شده» | «اختلاف وزن», the difference a **neutral** pill with its direction in visible words
  (the Gherkin keeps it unsigned: «… نیز مثبت است»). A rejected card's note is a prominent
  «دلیل عدم تایید» band (`.analysis__rejection`; still `.analysis__management-note`). A card's write
  emits a `DailyBomChange` and the page's snackbar names the analysis and its new status
  (`reviewFeedback`), adding «با فیلتر فعلی «وضعیت تایید» دیگر در فهرست نیست.» when it leaves.
- **The panel says which numbers are live** (issue #126, the System Admin corrects a standard BOM
  in use): above the cards a plain `.panel__note` (info icon, muted, no role) that `ul.analyses`
  names via `aria-describedby` — differences (and the score-desc order) use the standard's
  **current** weights, while the approval status is the decision recorded earlier. It never says
  «امتیاز»: the page shows no score (issue #38) and its spec pins that.
- **Each analysis is `app-daily-bom-card`** (`features/bom-dashboard/daily-bom-card.ts`): the header
  names it (order number, tracking number `.analysis__tracking-number` beside it, time, operator,
  status, reviewer); the body holds the description, the
  management note when there is one, the lines table — component, material, `standardWeight`, the
  `difference` as an `app-weight-difference` pill (none when zero), the actual weight — and, for
  `canApproveBoms` only, a pencil per line and, **while pending only**, «تایید» and «عدم تایید». The
  buttons live in the body because the expansion header is itself a button; each is told apart from
  other cards' by `aria-describedby` → the card's order number.
- **«عدم تایید» opens `DailyBomRejectionDialog`**, which sends `POST /boms/:id/rejection` with
  `{ reason }`. «دلیل عدم تایید» is required and a run of spaces counts as blank, like the API's
  `rejection-reason-required`, which is shown on the same field; the submit button is named «عدم
  تایید» too (the page behind is `aria-hidden` while it is open). It closes with a
  `DailyBomRejectionOutcome`: `'rejected'` on success, `'already-reviewed'` on a 409 (below); other
  refusals show a banner in the dialog (`features/bom-dashboard/server-errors.ts`).
- **A review of a non-pending BOM answers 409 `bom-already-reviewed`** — someone got there first.
  For approve and reject alike the card says so (`ALREADY_REVIEWED`) and re-reads anyway, so the
  list shows who.
- **The description has its own pencil** («ویرایش توضیحات», `canApproveBoms` only), opening
  `DailyBomDescriptionDialog`, which sends `PATCH /boms/:id` with `{ description }` (`''` clears it)
  plus its «دلیل ویرایش» field as `editReason` and `editSource: 'dashboard'`, closes with `true` on
  success, shows `edit-reason-required` on the reason field, shows a `record-has-dependents` refusal
  (a re-sampled BOM) as an alert banner at the top, and stays open with a snackbar on any other
  failure.
- **Every write re-reads; nothing patches the card.** A review changes what the filters let through,
  and a weight correction moves the score and sends a reviewed BOM back to pending, so the card
  emits `changed` and the page reloads; cards stay on screen under a slim progress bar
  (`rxResource` status `reloading`).
- **Focus survives the reload**: the card remembers the pencil, or — after a review, whose buttons
  vanish — its expansion header, and focuses it once the new `bom` input has rendered.
- **The inline weight edit sends the whole composition** — `PATCH /boms/:id` replaces `components`
  wholesale, so `core/bom-dashboard/material-weight-edit.ts` rebuilds it from the card's lines,
  grouped by component, plus `miCode`. **«ذخیره» does not send it**: a valid weight opens
  `DailyBomEditReasonDialog` (textarea «دلیل ویرایش», «انصراف» / «ثبت»), which sends that body plus
  `editReason` and `editSource: 'dashboard'`. It closes with `true` on success — the card then closes
  its input, focuses the pencil and emits `changed`; cancelling leaves the input as typed. Its
  refusals map in `mapDashboardEditError` (`server-errors.ts`): `edit-reason-required` on the field,
  `bom-composition-entry-not-found`, 403 and anything else as a banner in the dialog.
- **Reviewer filters (`reviewers`) carry a blank option, «بدون تایید/رد کننده» (value `''`).** A
  pending BOM matches no named reviewer; without it, ticking every listed reviewer collapses to "no
  filter" under the checkbox dialog's all-checked rule and still shows pending rows. The report adds
  it while `filter-options` lists a pending status and sends `''` as given; the dashboard does the
  same (`features/bom-dashboard/approval-filters.ts`). A reviewer matches their approvals and
  rejections alike.
- **The dashboard's approval filters narrow the whole dashboard, server-side.** «وضعیت تایید» (pending,
  approved, rejected, in that order) and «تایید/رد کننده» sit in a `role="group"` named «فیلتر
  تایید» beside the date range, take their values
  from the report's `filter-options`, and go out on both `POST /boms/dashboard` and the selected
  product's `…/daily-boms` (`BomDashboardGateway`, `AppBomDashboardFilters`). A dialog's «اعمال»
  applies at once. A product the filters or range drop from the list has its panel closed for good
  (it does not reopen if the product returns).
- **«شماره سفارش» and «شماره ردیابی» search the whole dashboard, server-side.** Two plain
  `matInput type="text"` fields (not `app-table-search`, whose `type="search"` is a `searchbox`, not
  a `textbox`) in a `role="group"` named «جست‌وجوی شماره» in the filter bar, labelled exactly by
  those names. Their text goes out as `orderNumber` / `trackingNumber` on both requests, ANDed with
  everything else; the API matches a case-insensitive substring. It applies with «اعمال بازه» (which
  reads the fields as they stand, so typing then applying the range is one request), by itself
  400ms after typing pauses, and at once on Enter; text differing only in surrounding spaces asks
  nothing new. The gateway trims it, turns its digits Latin (`toLatinDigits`) and omits it when
  blank. A search that leaves no product offers «پاک کردن فیلترها», which empties both fields.
- **«وضعیت تایید» opens on «در انتظار تایید»**, dashboard only (`DEFAULT_DASHBOARD_APPROVAL_FILTERS` in
  `approval-filters.ts`; the `/boms` report opens unfiltered). It is a plain filter value — sent on
  both requests, ticked in the dialog, counted on the button — held in the page component so every
  visit resets it; never move it to a service, the URL or storage. Until the visitor applies
  «وضعیت تایید» themselves, a reviewer filter without «بدون تایید/رد کننده» lifts it (`withReviewers`:
  a pending BOM has no reviewer, so the two together would match nothing); statuses they chose stay.
  «پاک کردن فیلترها» lifts it too
  (all approval filters and both number searches, i.e. everything but the range). Because of it, a card's write re-reads **both** lists, so
  a reviewed BOM leaves the panel and its product leaves the list when nothing pending remains;
  the product list's progress bar shows only on a first load (`status() === 'loading'`), not on that
  re-read, and focus lost with a dropped card goes to the panel heading, else the first product.
- **The audit log names review events in the same words** (`features/audit-log/action-labels.ts`,
  `field-labels.ts`): `Approved` «تایید», `Rejected` «عدم تایید», `ReturnedToPending` «بازگشت به در
  انتظار تایید»; fields `reviewedBy` «تایید/رد کننده» and `managementNote` «توضیحات مدیریت» (empty →
  `-`); a weight-only edit's `materialWeight:<component>:<material>` line reads «وزن جز {component}
  مواد اولیه {material}». Entries from before the review keep reading: `ApprovalRevoked` «لغو تایید»,
  field `approvedBy` as «تایید/رد کننده», status `unapproved` as «در انتظار تایید».

## Unmeasured daily-BOM lines

The System Admin's correction of an MI in use (issue #136, now on the MI) adds its new lines to
every daily BOM of the MI **unmeasured**: `weight: null` on `GET /boms/:id` and `GET /boms`
materials, `actualWeight` and `difference` `null` on the weight-difference and dashboard lines. The
`App*` types carry it as `number | null` (`measuredOrNull` in `core/boms/unmeasured-weight.ts`:
absent still reads `0`, `null` stays `null`).

- Wherever a weight is shown — the report's detail, the post-registration preview, the dashboard
  card — it reads `UNMEASURED_WEIGHT` «ثبت نشده», and the line has **no difference pill**.
- The `/boms` edit form opens such a line's weight **empty** (`NaN`) and required like any other:
  that form saves measurements only. The dashboard's inline edit opens it empty too, and
  `materialWeightEdit` sends every **other** unmeasured line back as `weight: null`
  (`UpdateBomMaterialDto`), which the API keeps unmeasured.
- The edit details (`editHistory` changes) are API text, shown as is.

## Daily-BOM edit details

Every edit of a daily BOM carries a reason (issue #73). `PATCH /boms/:id` takes `editReason` and
`editSource` (`BomEditSource`: `'dailyBoms'` for `/boms`, the post-registration preview included;
`'dashboard'` for the card). A correction from `/boms` lands in the BOM's `editHistory`; a reviewer's
dashboard edit goes to the management note on approval instead, so it never appears there.

- **The reason is server-decided, never required client-side.** A save that changes nothing must go
  through without one, and only the API knows whether anything changed. An edit that does change
  something without a non-blank reason answers 400 `edit-reason-required`
  (`PROBLEM.editReasonRequired`), always shown on the «دلیل ویرایش» field as `EDIT_REASON_REQUIRED`
  («نوشتن دلیل ویرایش لازم است», `core/boms/bom-edit-history.ts`), with the dialog left open. The
  reason is sent as typed; the API trims it.
- **`/boms` form**: `BomFormDialog` shows the «دلیل ویرایش» textarea in **edit mode only** —
  registration and re-sampling neither show nor send it (`BomFormModel.editReason` stays `''`).
  `toUpdateBomDto` adds `editReason` and `editSource: 'dailyBoms'`; `mapBomFormError` binds
  `edit-reason-required` to `form.editReason`.
- **The history is mapped once**: `toAppBomEditHistory` fills `editHistory` (`AppBomEditRecord[]`,
  oldest first, `[]` when never corrected) on `AppBomReportRow`, `AppBomDetail` and
  `AppBomDashboardDailyBom`. Each record's `heading` is rendered by the API (who, Jalali date and
  time in Asia/Tehran, why) — **show it as is, never format the date here**. `editHistoryLines`
  flattens records to lines: heading, then each change, record after record.
- **`app-edit-history`** (`ui/edit-history/`) renders those lines as a plain `<ul>` (Material has no
  flat mixed-weight list), one `<li>` per line: `.edit-history__heading` semibold,
  `.edit-history__change` indented behind a hairline. Name it with `labelledBy` (a visible
  heading's id) or `label`.
- **`/boms` row**: a row with a non-empty `editHistory` offers «جزئیات ویرایش» as an item of its
  «عملیات بیشتر برای {order}» menu, after «ویرایش» (issue #135), for **every role** (it only reads).
  It opens `BomEditDetailsDialog` from the row's own data (no request), `restoreFocus` the menu's
  trigger: titled «جزئیات ویرایش», the order number as subtitle, the list `aria-label`led «جزئیات
  ویرایش», closed by the head's «بستن» or Escape. «نمونه گیری مجدد» stays in the row as a small text
  button, told apart from other rows' by `aria-describedby` → the order number.
- **Dashboard card**: a BOM with edit history shows, under the lines table, an `<h3>` «جزئیات
  ویرایش» (per-card id) and `app-edit-history` `aria-labelledby` it, so the list's accessible name
  is «جزئیات ویرایش». Every role sees it.

## Accessibility

**It MUST pass all AXE checks and follow all WCAG AA minimums, including focus management, colour
contrast and ARIA attributes.** Gated, not aspirational — by `make lint-accessibility`, by
`make lint`, and by you.

### `make lint-accessibility` — the browser gate

Playwright runs everything in `a11y/` (`testDir`) against the dev server in headless Chromium:

| Path                              |                                                                             |
| --------------------------------- | --------------------------------------------------------------------------- |
| `a11y/accessibility.spec.ts`      | axe over every route: `wcag2a/2aa/21a/21aa/22aa` (see `wcagAaTags` for why) |
| `a11y/design-tokens.spec.ts`      | every colour in `design/tokens.json` vs the painted theme, both schemes     |
| `a11y/design-foundations.spec.ts` | type tokens, control shape, density, page columns — computed styles         |
| `playwright.config.ts`            | runner config; `baseURL` from `A11Y_BASE_URL`, set by Compose               |
| `Dockerfile.a11y`                 | the gate's image — the dev Node base plus Chromium                          |
| `tsconfig.a11y.json`              | so the editor and `tsc` see `a11y/`; lists the `src/` modules it imports    |
| `a11y/report/`, `a11y/.output/`   | **generated**, gitignored, root-owned; CI uploads the report as an artifact |

It is a browser rather than Vitest because jsdom has no layout or cascade: axe's `color-contrast`
can only return _incomplete_ there, and `light-dark()` can't be resolved. Don't move it into a unit
test.

**Every route is audited per colour scheme** (`colourSchemes`, `page.emulateMedia`), both named
explicitly so Chromium's default can't silently decide which half is covered. The usual failure is a
`--mat-sys-*-fixed` token — it does not change between schemes, so its text stays dark on dark.
**And again at phone width** (375×812, both schemes), where it also fails on any sideways scroll in
any scroll container (see [Phones](#phones)) — the only place the stacked tables are graded. The
phone run also checks the card layout on `/orders` (a titled, framed card per row, the value as wide
as the card, a gap between cards, a tap anywhere on the card opening the order; issue #166: each
card's arrow at its end edge, centred, clear of the values and letting a tap on it through, the
touch hint, the one-sentence description, and «تعریف سفارش» pinned, 48px and hit at its centre with
the paginator above it once a 30-order list is scrolled to its end), the order
details' full-screen layout (the dialog spans the screen, its close at the top, each code over its
product, two footer rows of 48px buttons) and the actions footer's divider on `/users`; desktop
checks keep `/orders` a table with no arrow, the pointer hint, the full description and «تعریف
سفارش» in the header, and its details a 34rem dialog with codes beside products.

**The drawer's names are measured too**, at 1280px and 375px: none may be cut off, leave its row or
overlap the next. A long name wraps and its row grows (`.entry` in `app-shell.scss`), so a new
`navigation.ts` entry needs no shortening.

**The app bar is driven too**, over the daily PM list made long by `stubLongDailyList`: at 375px it
tucks on the way down and returns on a pull up (issue #171); at 1280px it never tucks, and scrolled
to the end of the list the bar, the account button, the menu and «بازگشت به بالا» stay in view and
clickable without scrolling the page, a menu taller than a 480px window scrolls on its own, Tab
backwards leaves the control below the bar, focus on the bar's controls moves nothing, and the menu
still closes (issue #173, both schemes audited there).

**So is the band under it** (issue #182): on ten list pages at 960, 1100, 1280 and 1600px,
`bandDefects` checks that the bar lies right under the app bar and spans its sheet, that the page's
actions sit inside it over none of its controls, and that every control is hit at its own centre;
`/boms` also for the dialog, Tab backwards, the menu closing, resizing and nothing moving.

**When you add a page, add its route to `publicRoutes` or `authenticatedRoutes`** — a page in
neither is unchecked. Every route but `/login` is guarded, so the authenticated block seeds a
session and **stubs every API call the audited pages make** with `page.route` (fulfilled in the
browser, so no backend or database is needed). **A new authenticated page must have its endpoints
stubbed there too** — otherwise it audits an error state. The seeding is via `page.addInitScript`
(before any page script — `SessionStore` reads on construction), with a `fakeAccessToken()` and a
receipt time of the browser's `Date.now()`, or the store discards it and every route quietly audits
the login page. The keys and token are imported from `core/identity/` modules kept dependency-free
for exactly this. This proves each page's _markup_, not any real payload; a form's **error state is
not reachable by `goto`** and is left to the manual pass — unless a click-reached audit drives it
there (`auditRoute`'s `reachState`). Those exist for the dashboard's open panel, its rejection
dialog submitted empty, its edit-reason dialog refused (a test-local `PATCH /api/boms/*` stub
answering `edit-reason-required`), `/manufacturing-instructions`' registration form refused
empty, its edit form, its standard-BOM offer after a registration and its `StandardWeightsDialog`
refused empty (issue #136: a test-local `PATCH /api/manufacturing-instructions/mi-1` stub answering
`record-has-dependents`, a second material stubbed for the picker), `/products`' MI offer after a
registration, the MI form it opens, the create form with every
attribute chosen, the edit of an unclassified product and a folder's code refused under its field and
by the server, the list and a product's page in their other states (`productStates`, desktop
and phone: a folder open, filters and chips, nothing found, MIs unread, a marked row, each tab with a
panel open, not found, a dropped value in the form, and the form's temporary way — its switch is
stubbed on), the product classification's dialogs, change
confirmation and refusals, and its temporary registration switch off and refused
(`classificationStates`, desktop and phone), `/finance/invoices` with every invoice shown, an invoice's terms and removal dialogs, `/finance/customer-accounts` searched with no match
(desktop and phone), a `/finance/sales-plan` figure's dialog (desktop and phone), the `/boms` preview, the `/boms` edit-details dialog, `/orders`' details panel (desktop and
phone) and its «افزودن روش تولید (MI)» autocomplete, and
`/pm-schedule/overview`'s table view, occurrence details dialog and busy-day list, and the QC
pages' define dialog refusing a blank title, a record's details dialog, the scan dialog,
`/qc-inspection` with an equipment open (desktop and phone; scrolled to the end of a long list at
375px, one card's long name wrapping beside its whole last-visit time), the `/qc-inspection`
recording dialog (its "choose one" alert, and a ticked row's notes — desktop and
phone) and its submission dialog answered (a test-local `POST …/executions` stub, one activity
recorded, one refused), and the same three for `/pm-schedule/daily` (issue #161: its recording
dialog's "choose one" alert and a ticked row's hours refused — desktop and phone — and its submission
dialog answered, over `stubDailyOfScannedEquipment`), its nothing-due note, and the daily list
scrolled to the end at 375px with its scan button and last equipment header hit at their centre,
focused too. **The audit's Chromium has no camera**, so the scan dialog alone is graded
in its no-camera state; the recording dialog is reached by a real scan through `fakeCameraShowing`:
an init script replaces `navigator.mediaDevices.getUserMedia` with `canvas.captureStream()` of a
canvas painting the QR (`@zxing/library`'s encoder, payload from `core/qc/equipment-qr.ts`), which
the app's own ZXing reader decodes — the scanned id is a UUID the `qc-inspections/*` stub answers
as «اکسترودر نمونه». To drive a real scan by hand, use
Chromium's `--use-fake-device-for-media-stream --use-fake-ui-for-media-stream
--use-file-for-fake-video-capture=<a Y4M showing a QR>` and the camera permission granted. **Requests with
query parameters need a predicate, not a glob**: `'**/api/pm-schedule/overview'` does not match
`…/overview?from=…`, so the two schedule reads (and the folder's history, which takes `from`/`to`
since issue #114 and holds a missed row to grade) are stubbed by `url.pathname`, as are
`/api/manufacturing-instructions` (a product's page asks `?productId=`, and `ofQuery` narrows the stub by it) and
`/api/standard-boms` (the MI correction asks `?manufacturingInstructionId=`), and their rows are
generated from the request's own `from` (`pmOccurrencesFrom`) — every status, and five occurrences on
one day — so whatever month the browser's clock opens on, the calendar has chips and a «+N مورد
دیگر» to grade. One
report row and one dashboard card in the stubs carry `SAMPLE_EDIT_HISTORY`, so the edit-details dialog
has a row menu to open from and the card's list is graded; another report row is `resamplable`, so its «نمونه
گیری مجدد» button is graded on the bare route too; keep both when editing the stubs.

**The audit waits for the DOM to go quiet** (`waitForRenderToSettle`): zoneless Angular writes
bindings like `<label for>` a pass after creating elements, and axe landing in between flaked
`/boms` ~1 run in 40. `Testability` can't answer "settled" without a zone.

`make lint-accessibility` starts the dev server itself and leaves it running (`make down` after).
The `a11y` service shares the app's network namespace (`network_mode: service:app`) and uses
**`http://localhost:4200`** — not `http://app:4200`, which Chromium HSTS-upgrades (`.app` is a
preloaded TLD; you get a misleading `ERR_SSL_PROTOCOL_ERROR`) and Vite's `allowedHosts` 403s. The
image is the dev Node base plus `npx playwright install --with-deps chromium`, **not**
`mcr.microsoft.com/playwright` — one browser, and no image tag to keep in step with `package.json`.
It sits behind a Compose profile so `make up` ignores it. A `403 … not available in your location`
on build is Playwright's geo-blocked CDN: set `PLAYWRIGHT_DOWNLOAD_HOST` (see
`docs/environment-troubleshooting.md`).

### `make lint` — the static layer

`eslint.config.js` extends `angular.configs.templateAccessibility` and adds `no-positive-tabindex`
and `button-has-type`. `lintFilePatterns` covers `src/**/*.ts`, `src/**/*.html` **and
`a11y/**/*.ts`**; the generated client is excluded on purpose.

### The part no tool checks

Automated rules catch roughly a third of WCAG failures, and **focus management is mostly in the
rest**. For any UI with state, check by hand in the browser review that `frontend-design` ends in:

- Opening a dialog, menu or drawer moves focus into it; closing returns it to the trigger.
  **A dialog opened from a `mat-menu` item loses this**: `MatDialog` restores focus to the item,
  which is gone with the menu, so focus lands on `<body>`. Remember the row's menu trigger on its
  `(click)` and pass it as the dialog's `restoreFocus` (`features/equipment/equipment-page.ts`,
  `features/pm-plans/pm-plan-section.ts`). Older row menus (materials delete and the like) still have
  the bug.
- While a modal is open, Tab is trapped and Escape closes it.
- Focus is visible everywhere — never `outline: none` without a `:focus-visible` replacement at 3:1.
- Tab order is DOM order; no CSS reordering that walks the keyboard sideways.
- A `novalidate` form still renders its accessible errors on submit (jsdom can't show this).
- A skip link precedes repeated navigation.
- Async page changes announce themselves (a live region); errors move focus to the first invalid
  field.

**Never trigger `alert`, `confirm` or `prompt` while driving the page** — a modal dialog blocks the
Chrome extension for the rest of the session. A green gate means no _detectable_ violation: a floor,
not a pass mark.

## Editor / host node_modules

Nothing runs from a host `node_modules`; the editor needs one, synced with
`PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci` (never `npm install`). Real dependency changes happen in
the container (`make sh` → `npm install`). Details: `docs/environment-troubleshooting.md`.

## Angular & TypeScript rules

The `angular-developer` skill has the detail; these are the rules this project holds to.

- **Zoneless because Angular 21 defaults to it** — no `provideZonelessChangeDetection()`, no
  `zone.js`, no `polyfills` entry, and all three absences are correct. Don't "fix" them.
- Standalone components without `standalone: true`; `ChangeDetectionStrategy.OnPush` on every
  component; `input()`/`output()`, not decorators; host bindings in the `host` object, never
  `@HostBinding`/`@HostListener`; `inject()`, not constructor injection; `providedIn: 'root'` for
  singletons; lazy feature routes.
- Signals for state, `computed()` for derived state, `set`/`update` (never `mutate`). Strict types;
  `unknown`, not `any`.
- **Bridge Observables into signals, not the async pipe**: `toSignal` for a stream you just read
  (`app.ts`), `rxResource` for a request whose loading/error states the template needs. There is no
  `AsyncPipe` in the codebase; don't add the first.
- Native control flow (`@if`, `@for`, `@switch`); `class`/`[style.x]` bindings, never
  `ngClass`/`ngStyle` or a `style="…"` attribute. Inline templates are fine for small components;
  inline styles never are. External file paths relative to the component.
- Reach for a `mat-*` component before building one — a custom version of something Material ships
  is a violation. Images use `NgOptimizedImage` (`ngSrc`), as the login page's logo does.
- **Signal Forms** (`@angular/forms/signals`) for every form — never `FormControl`/`FormGroup`/
  `FormArray`/`FormBuilder`. Read `references/signal-forms.md`. The control is
  `<mat-form-field appearance="outline">` with `matInput`. Four traps:
  - **`<form novalidate>` is mandatory.** `[formField]` writes real `required`/`minlength`
    attributes, so without it the browser's validation swallows `submit` and the accessible error
    region never renders. **jsdom does not reproduce this** — specs stay green on a broken page.
  - The directive selector is **`[formField]`**, not `[field]`.
  - **`f.email` is the field; `f.email()` is its state** — `f.email().errors()`, in templates too.
  - **Never `null` or `undefined` as an initial value.** Use `''`, `0`, `[]`.
