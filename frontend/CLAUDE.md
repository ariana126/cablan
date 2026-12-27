# CLAUDE.md

The frontend of Cablan: an Angular 21 app. The root `../CLAUDE.md` has the cross-cutting picture.

## Skills

Invoke the ones that fit before writing code:

- **`cablan-design-system`: read it first for anything that renders.** Tokens, the `mat-*` component for each pattern, the
  `make lint-styles` rules, the design gotchas. It is ours, so edit it as the design changes. **It wins wherever a
  vendored skill disagrees**: `angular-developer` and `angular-new-app` both recommend Tailwind, for one, and Cablan has
  none and wants none.
- **`angular-developer`**: vendored and pinned. Read its `references/*.md` page for the topic at hand. Ignore the
  `@Service()` of `creating-services.md`: the installed `@angular/core` has no such decorator, so use `@Injectable`.
- `handbook:oop-guideline`, `handbook:test-guideline`, `superpowers:test-driven-development`, and
  `frontend-design:frontend-design` for new UI. Look at the rendered page in a browser: templates can't be judged by
  reading them.

**The Angular skills assume a host `ng`; there is none.** `ng <cmd>` is `docker compose run --rm app npx ng <cmd>`. "Run
`ng build`" is `docker compose run --rm app npm run build`, since `make build` rebuilds the Docker image.

**Prefer the `angular-cli` MCP server** over `context7`: its `search_documentation` is limited to our major version. It is
read-only, so building and testing stay in Docker.

## Read these before working in their folders

A nested `CLAUDE.md` loads by itself only for its own folder. Read the row's file first when you work in any other
folder of the row:

| Read                                                                                                      | Before working in                                                                                                                                                                                                                                                 |
| --------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [core](src/app/core/CLAUDE.md)                                                                            | anything that calls the API, words an error, checks a role, adds a page, or shows a date or number                                                                                                                                                                |
| [ui](src/app/ui/CLAUDE.md)                                                                                | any page, dialog or form                                                                                                                                                                                                                                          |
| [manufacturing-instructions](src/app/features/manufacturing-instructions/CLAUDE.md)                       | `features/standard-boms`, `core/manufacturing-instructions`, `core/standard-boms`                                                                                                                                                                                 |
| [products](src/app/features/products/CLAUDE.md)                                                           | `core/products`                                                                                                                                                                                                                                                   |
| [product-classification](src/app/features/product-classification/CLAUDE.md)                               | `core/products` for families, attributes and branches                                                                                                                                                                                                             |
| [orders](src/app/features/orders/CLAUDE.md)                                                               | `core/orders`                                                                                                                                                                                                                                                     |
| [boms](src/app/features/boms/CLAUDE.md), daily BOMs                                                       | `core/boms`, `ui/edit-history`, `ui/weight-difference`                                                                                                                                                                                                            |
| [bom-dashboard](src/app/features/bom-dashboard/CLAUDE.md), their review                                   | `core/bom-dashboard`, `core/i18n/approval-labels.ts`                                                                                                                                                                                                              |
| [finance](src/app/features/finance/CLAUDE.md)                                                             | `core/finance`, `core/features`, and `core/identity/navigation.ts` for a finance page                                                                                                                                                                             |
| [pm-plans](src/app/features/pm-plans/CLAUDE.md), the shared maintenance rules                             | `features/equipment`, `features/maintenance-activities`, `features/pm-schedule` ([its own](src/app/features/pm-schedule/CLAUDE.md)), `features/pm-dashboard` ([its own](src/app/features/pm-dashboard/CLAUDE.md)), `core/maintenance`, `ui/equipment-folder-card` |
| [qc-executions](src/app/features/qc-executions/CLAUDE.md), the shared QC rules and recording after a scan | `features/qc-activities`, `features/qc-equipment`, `features/qc-inspection` ([its own](src/app/features/qc-inspection/CLAUDE.md)), `core/qc`, and `features/pm-schedule` for recording                                                                            |

## Commands and guardrails

Everything runs in Docker through the `Makefile`; `make help` lists the targets. **The frontend's guardrails are `make
lint`, `make lint-styles`, `make format`, `make run-unit-tests` and `make lint-accessibility`.** A bare target reads only
and its `fix-` twin writes.

- All but `lint-accessibility` run in a throwaway container and need nothing up. `make sh` and `make npm <script>` run
  inside the running container, so they need `make up`.
- **Keep `--watch=false` in `npm test`**, or the target and CI hang.
- **A new kind of check** needs a root target, a CI job and a line in `run-guardrails`.
- **The editor needs a host `node_modules`**, synced with `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1 npm ci`, never `npm install`.
  A dependency changes in the container (`make sh`, then `npm install`).
- A strange failure of the environment: `docs/environment-troubleshooting.md`.

### Two stacks

One image, two Compose projects: dev (`cablan-frontend`, :4200, `.env`) and test (`cablan-frontend-test`, :4201,
`.env.test`). Each proxies `/api` to the backend's stack of the same kind. The test one exists because the backend's test
database is truncated while browser tests run.

- **`cablan-frontend-dev` is one image for every stack**, a worktree's too. `up` therefore renews the anonymous volumes, or
  a stale `node_modules` would be used. The price is a cold Angular cache after every `up`.
- **A new heavy target takes `HEAVY_GUARD` as its first recipe line**, so that it refuses where
  `CABLAN_HEAVY_CHECKS_IN_CI` is set.
- **There is no `NODE_ENV` switch**: nothing in `ng serve` reads one. Don't add it to match the backend.

### The design-system gate

`make lint-styles` refuses a hand-written colour, spacing, radius or type value, `!important`, a selector on Material's
own classes, and a physical property. Two ESLint rules close what it can't see, and are part of the same gate:
`component-max-inline-declarations` with `styles: 0`, and `template/no-inline-styles`. Weakening either reopens it.
There is no automatic fix for a token, since a guessed one is worse than an error.

**Never nudge a colour by eye.** `src/styles/_theme.scss` must agree with `design/tokens.json`, a byte copy of the design
project's file; `a11y/design-tokens.spec.ts` compares them. Sync the file again and fix the palette. `_reset.scss` zeroes
the margins of `h1` to `h3`, but not of `h4`.

## The API client is generated

orval writes `src/app/api/` from `api/openapi.json`, through npm's `pre…` hooks. Never edit either: only
`make sync-api-contract` at the root refreshes the contract, and `make lint-api-contract` compares it.

- **`retrievalClient` is `httpClient`, not `httpResource`**, which is experimental and for GET only. A read that wants a
  signal wraps the Observable in `rxResource()`.
- **There is no `baseUrl`.** Routes stay relative, and `proxy.conf.mjs` forwards `/api/**` to `API_PROXY_TARGET`: the only
  place with the backend's address. So everything is one origin, without CORS or `environment.ts`.
- The generated tree belongs to root on the host, so delete it with `docker compose run --rm app`.

## Production image

`Dockerfile.prod` builds the app and serves it with nginx, which also proxies `/api/**` to `API_PROXY_TARGET`: the same
single origin as in development. That address is set when the image runs, never when it is built.

- **`npm ci` runs none of the `pre…` hooks**, so the build stage calls `npm run generate:api` itself.
- **The production build has a 1 MB budget for the initial bundle, and none of CI's ten checks runs it.** The first to
  meet a breach is the staging deploy. Check with `docker compose run --rm --no-deps app npx ng build`, then delete
  `dist/`. **Never raise the budget to fit.**
- **esbuild splits by file, not by export.** A library file reached at start-up brings all that any lazy page uses of it. So
  an app-wide provider that names a Material token pulls that component's whole file in.
- **The app is installable, with a manifest and no service worker, on purpose**: nobody stays on an old build after a
  deploy. Adding one is a product decision (`docs/superpowers/specs/2026-11-17-installable-pwa-design.md`).
- The manifest's link keeps `crossorigin="use-credentials"`: staging is behind Authelia. Icons are fetched without
  cookies, so staging blocks them; that isn't a bug. Keep the icons opaque, since iOS fills transparency with
  black, and the maskable one's logo in the central 80%.

## Testing

Test the code that calls the generated client, not the client. Provide `provideHttpClient()` **and**
`provideHttpClientTesting()`, and assert through `HttpTestingController`.

- **The app is zoneless: never `fixture.detectChanges()`.** Act, `await fixture.whenStable()`, assert.
- **Trap: an `rxResource` request in flight holds `whenStable()` until it is flushed.** A spec that awaits first hangs for
  5 seconds, and the stuck `TestBed` fails unrelated files after it. Act, `TestBed.inject(ApplicationRef).tick()`, flush,
  and only then await. A child whose resource starts after its parent's answer needs one more `tick()`.
- **There is no `vitest.config.ts`, and one would be ignored.** Runner settings go in `angular.json`.
- **Import `describe`, `it` and `expect` from `vitest`.** The global types break WebStorm.
- jsdom has no layout and no cascade: what depends on either belongs in `a11y/`.

## Where a file goes

- **`core/`**: shared code without UI. A gateway for each domain, the session, roles, dates.
- **`features/<page group>/`**: routed pages, lazy, with their dialogs, and a `server-errors.ts` where there is a form.
- **`ui/`**: components that know no route and no gateway. Look there before writing markup.
- Specs sit beside their code. Styles are external `.scss` files.

**A new page takes four steps.** A miss in the second leaves it reachable by nobody; one in the last, unchecked.

1. Its route in `app.routes.ts`, through `guardedRoute`, **with a `title`**: a live region reads it out, which is all a
   screen reader learns of the change.
2. An entry in `core/identity/navigation.ts` with its roles, or a place in another page's `within`.
3. An icon in `ui/navigation-icon/navigation-icon.ts` for a new entry.
4. Its route in `authenticatedRoutes` or `publicRoutes` of `a11y/accessibility.spec.ts`, with **every** endpoint it calls
   stubbed.

**Query parameters arrive as `input()` signals**, but not yet at construction. So a value derived from one is a
`linkedSignal`, not a `signal`.

## Persian and RTL

**Cablan is a Persian-language product**, right to left. `index.html` carries `lang="fa"` and `dir="rtl"` for the whole
app; never set either on a component. Use logical CSS properties, and mirror layouts and directional icons rather than
aligning text. `make lint-styles` can't tell that an icon points the wrong way. Digits, dates and search are in
[core](src/app/core/CLAUDE.md).

### Naming the MI

An MI has one name on every screen, and «دستور ساخت» isn't used:

| Kind of text                                                                   | Rule                                    |
| ------------------------------------------------------------------------------ | --------------------------------------- |
| A visible label: menu entry, title, button, field, column, filter, audit label | «روش تولید (MI)» / «روش‌های تولید (MI)» |
| The action that adds one                                                       | «افزودن روش تولید (MI)»                 |
| A sentence: message, hint, empty state, error, question                        | «روش تولید», never «(MI)»               |
| A sentence that quotes a label                                                 | the label as it is                      |
| The code alone                                                                 | «کد MI»                                 |
| An `aria-label` not shown as text, and the options of a filter                 | «روش تولید», without «(MI)»             |

A field that offers the code and the product together names the thing, so it is «روش تولید (MI)». **The one exception is
the daily-BOM form's select, which stays «کد MI»**: browser tests outside this project find it by that name. In a
`RegExp`, escape the label's parentheses.

## Phones

**Every page works on a phone held upright (360 to 390px), in Chrome and Safari, with every action in reach.** Look at a
new page at 375px before calling it done.

- **The page never runs wider than the screen.** Overflow shows inside `mat-sidenav-content`, while the document's
  `scrollWidth` stays equal to the viewport: measure there.
- **A table in `app-data-sheet` folds into cards** below 40rem of container width. It is CSS over the same DOM, so never
  restructure a table's markup for a phone, or move a cell with `order`. A table outside a sheet takes `appStackedTable`
  on its wrapper.
- **The first column is the card's title: put the identifier there.** If that is a number, a code, a date or a time, the
  table also takes the class `table--labelled-title`.
- **A wide table's row actions take `stickyEnd`**, or they are named correctly but off the screen.
- **A page's main action can stay in reach**: `.pinned-actions` on the `.page` column, and the button in one
  `.pinned-actions__bar` in the header's slot. Both follow the same permission, or a reader gets an empty strip.
- **A detail dialog can fill the screen** with `panelClass: 'dialog--full-on-phone'`. Pass no `maxWidth`: an inline one
  beats the desktop's cap too.
- **A long page description** splits into `description` and `descriptionDetail`, which steps aside on a phone. They join
  with no space between, so the detail starts with its own punctuation.
- **Everything else wraps**: use `flex-wrap`, `minmax(0, 1fr)` and `min-inline-size: 0`, not fixed widths.
- A Playwright screenshot with `fullPage` at a desktop width catches the drawer in mid-animation. Use a tall viewport.

## Accessibility

**Every page passes all AXE checks and WCAG AA**, focus management, contrast and ARIA included. Fields are found by their
visible label, so every input has one, and the gate fails without it.

### `make lint-accessibility`

Playwright runs `a11y/` against the dev server in headless Chromium: axe on every route, in both colour schemes, at desktop
and phone width. At phone width any sideways scroll fails too. It starts the dev server and leaves it running.

- **A page whose endpoints aren't stubbed is audited in an error state**, or worse: a call without a stub answers 401, and
  the login page is audited instead. The stubs prove a page's markup, not real payloads.
- **A stub for a request with query parameters matches on `url.pathname`, not on a glob**, which wouldn't match. The stub
  registered last wins.
- **An error state isn't reached by opening a page.** Drive it there with `auditRoute`'s `reachState`, or check it by hand.
- **Keep `SAMPLE_EDIT_HISTORY` and the `resamplable` row** when editing the stubs: they put a dialog and a button on
  screen.
- **The audit's Chromium has no camera.** `fakeCameraShowing` paints a QR for the app's own reader to scan.
- **`waitForRenderToSettle` stays**: zoneless Angular writes some bindings a pass after the elements, and axe in between
  is flaky.
- **A `--mat-sys-*-fixed` token is the usual contrast failure**: it doesn't change with the scheme.
- **axe skips one-character text and what is off the screen, and the gate stays green over them.** Give a stub value that
  has a colour of its own two characters or more, and scroll what is below the fold into view in `reachState`.
- **The browser uses `http://localhost:4200`**, through the app container's network. `http://app:4200` fails twice: `.app`
  is a preloaded HTTPS domain, and Vite refuses the host.
- **A 403 while the image builds** is Playwright's blocked CDN: set `PLAYWRIGHT_DOWNLOAD_HOST`.

`make lint` checks the templates' accessibility statically, and covers `a11y/` too.

### The part no tool checks

Automated rules find about a third of the failures, and focus management is mostly in the rest. For any UI with state,
check by hand in a browser:

- Opening a dialog, menu or drawer moves focus into it, and closing returns it to the trigger. **A dialog opened from a menu
  item loses this**; [ui](src/app/ui/CLAUDE.md) has the fix.
- In a modal, Tab is trapped and Escape closes it.
- Focus is visible everywhere. Never `outline: none` without a `:focus-visible` replacement.
- The order of Tab is the order of the DOM.
- A refused submit shows its errors, and focus moves to the first.
- A change that arrives later is announced in a live region.
- Every name and label is in Persian, those of a library's own controls too.

**Never trigger `alert`, `confirm` or `prompt` while driving a page**: it blocks the browser extension for the rest of the
session.

## Angular and TypeScript rules

`angular-developer` has the detail. What this project holds to:

- **Zoneless is Angular 21's default.** No `provideZonelessChangeDetection()`, no `zone.js`, no `polyfills`: all three
  absences are right.
- `ChangeDetectionStrategy.OnPush` on every component, without `standalone: true`. `input()` and `output()`, `inject()`,
  the `host` object: no decorators for these.
- **Observables become signals, never the async pipe**: `toSignal` for a stream, `rxResource` for a request whose loading
  and error states the template shows.
- `class` and `[style.x]` bindings, never `ngClass`, `ngStyle` or a `style` attribute. Inline templates are fine for a
  small component; inline styles never are.
- **Use a `mat-*` component before building one.** Images use `NgOptimizedImage`.
- Strict types: `unknown`, not `any`.

### Signal Forms

Every form uses `@angular/forms/signals`, never `FormControl` or `FormGroup`. Read `references/signal-forms.md`. Traps:

- **`<form novalidate>` is mandatory.** `[formField]` writes real `required` attributes, so without it the browser's own
  validation swallows the submit and no accessible error shows. **jsdom doesn't reproduce this**: specs stay green on a
  broken page.
- The directive is **`[formField]`**, not `[field]`.
- **`f.email` is the field, and `f.email()` its state**: `f.email().errors()`, in templates too.
- **Never `null` or `undefined` as an initial value.** Use `''`, `[]`, or `NaN` for an empty number.
