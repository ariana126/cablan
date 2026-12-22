# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

**Skills.** The authority on this stack's design and anti-patterns is the `handbook:architecture-guideline`, `handbook:oop-guideline`, and `handbook:test-guideline` skills — invoke the ones that fit before writing code.

**Where things are documented.** This file covers the project as a whole. `src/framework/CLAUDE.md`
is the home of every framework abstraction's detail (the testing endpoints, the exception pipeline,
`Clock`, the ports), and each module has its own `src/modules/<module>/CLAUDE.md` — see
[Modules](#modules). The repo-root `CLAUDE.md` covers the stacks, ports and code-quality targets
across every project; only what is backend-specific is repeated here.

## Commands

The app runs in Docker; the Makefile wraps Docker Compose. Prerequisites: Docker, Docker Compose, `make`.

```bash
make up                  # build (if needed) and start both stacks (dev only when CABLAN_HEAVY_CHECKS_IN_CI is set), waiting until healthy
make down                # stop and remove both stacks' containers
make restart             # down, then up
make build               # rebuild the shared image — a rebuild changes what both stacks run
make reset               # stop both stacks and wipe both database volumes
make logs                # tail logs from the dev stack
make sh                  # open a shell in the dev stack's app container
make ps                  # status of every container in both stacks
make npm <script>        # run any package.json script inside the dev stack's app container
make run-unit-tests      # Jest unit tests (src/**/*.spec.ts), in a one-off container
make run-integration-tests  # Jest integration tests (test/integration/), against the test stack's Postgres
make help                # list all available make targets
```

Jest is configured inline in `package.json` (`rootDir: src`, `testRegex: .*\.spec\.ts$`) — there is
no `jest.config.js` to look for.

### Two stacks

`up`, `down` and `reset` act on **both** Compose projects: dev (`cablan-backend`, `.env`) and test
(`cablan-backend-test`, `docker-compose.yml` + `docker-compose.test.yml`, `.env.test`,
`NODE_ENV=test`, `LOG_LEVEL=silent`). `docker-compose.test.yml` only renames the project and swaps
the env file: the test stack is the same image with different values, and separate ports and
volumes are what make the two independent. Ports are in the root `CLAUDE.md`.

**The test database is in memory and durability-off.** `docker-compose.test.yml` runs the test
stack's `db` with `fsync=off`, `synchronous_commit=off` and `full_page_writes=off`, its data
directory on `tmpfs` (`volumes: !reset []` drops the base file's `pgdata` mount), because every
acceptance scenario truncates and reseeds it. A restart — `test-down`/`test-up`, or the container
dying — empties it completely; the acceptance suite and `run-integration-tests` both migrate on
start, so nothing is lost that they need. `test-reset` therefore has no volume left to wipe. The
dev stack (`docker-compose.yml` alone) is unchanged and keeps its `pgdata` volume.

```bash
make test-build          # build (if needed) the test stack's image, without starting it
make test-up             # build (if needed) and start just the test stack, waiting until healthy
make test-down           # stop and remove just the test stack
make test-reset          # stop the test stack and remove its volumes (the database itself is in memory)
make test-setup          # create .env.test from .env.test.example (make setup already does this)
```

**Why the split.** `TestingModule` — which exposes an endpoint that truncates every table — mounts only
when `NODE_ENV === 'test'`. So an external test runner needs a stack running at that value, and the
split guarantees the endpoint is unreachable on the dev stack while a run in progress can never touch
dev data. The same condition turns rate limiting off (see [Production image](#production-image)).

`make run-unit-tests` and every code-quality target use `docker compose run --rm --no-deps`: a
throwaway container with no database and no published ports, so they need nothing up and are safe
while `make up`'s stack owns the ports. The writing ones still land their changes in the working
tree, since the repo is bind-mounted.

**Heavy checks in CI only.** On a machine that sets `CABLAN_HEAVY_CHECKS_IN_CI` (any non-empty
value) the test stack and everything that needs it run only in GitHub Actions: `test-build`,
`test-up` and `run-integration-tests` (through its `test-up` prerequisite, so the refusal names
`test-up`) print a refusal to stderr before any `docker` command (the recipe exits 1, so make exits 2), and `make up`
starts the dev stack alone and prints a skip notice. Unset or empty, nothing changes; to run one
anyway, `CABLAN_HEAVY_CHECKS_IN_CI= make <target>`. The guard is the `REFUSE_HEAVY` macro at the top
of the Makefile, and this project carries its own copy.

`up` passes `--renew-anon-volumes` on both stacks, so the anonymous `/app/node_modules` volume is
recreated from the freshly built image rather than carrying a stale install across a rebuild.

The image is named `cablan-backend-dev` in `docker-compose.yml`, so the dev stack, the test stack and
any worktree stack (`COMPOSE_PROJECT_NAME=cablan-backend-i<N>`) share one image instead of each
project building its own copy. Tear a worktree stack down with `docker compose -p <name> down -v`.
A worktree stack on other ports sets `APP_PORT`, `POSTGRES_PORT` and `STUDIO_PORT` in the shell; the
Compose file forwards `APP_PORT` into the container, so the app listens where the healthcheck looks.

`make up` passes `--wait`, so it returns only once every container is healthy — `db` via
`pg_isready`, `app` via the `GET /api/health` liveness probe.

### Code-quality checks

The targets (`lint`, `fix-lint`, `format`, `fix-format`, `lint-architecture`, `lint-swagger`,
`generate-swagger`) are listed in the root `CLAUDE.md`. Backend-specific facts about them:

- **ESLint embeds Prettier** (`eslint-plugin-prettier/recommended`, `prettier/prettier` as an
  error), so `make lint` fails on formatting alone and `make fix-lint` reformats as it goes;
  `format`/`fix-format` are a cheap re-check of the same files. Prettier here covers only
  `src/**/*.ts` — Markdown is not formatted by anything. `simple-import-sort` is an error too, and
  reordering imports is one way to resurface the barrel crash `no-own-package-barrel` prevents.
- **The rules switched off in `eslint.config.mjs` are decisions, not oversights**; don't "clean
  them up". Most carry their reasoning in a comment (`injectable-should-be-provided` is off because
  of the barrel-spread DI convention, for instance); `no-explicit-any` and `sonarjs/todo-tag` carry
  none. All but one sit in the final rules block and apply everywhere;
  `sonarjs/no-hardcoded-passwords` is off only in its own `**/*.spec.ts` block, so production code
  is still covered.
- **`tsconfig.json` is looser than you may assume**: `noImplicitAny` and `strictBindCallApply` are
  off, only `strictNullChecks` is on, and `no-explicit-any` is disabled to match. Code written
  against a strict-TS assumption will not be caught by the compiler.
- **Prefer the targets over `make npm <script>`.** Because `lint` and `format` are real targets,
  `make npm lint` runs the linter twice (once through the passthrough, once as a second goal). The
  package.json scripts keep their own names (`format:fix`, `depcruise`);
  `.dependency-cruiser.cjs`'s header comment still says `make npm depcruise`, which is wrong for
  that reason — use `make lint-architecture`.

**The OpenAPI spec.** `docs/openapi.json`/`.yaml` are committed and drift the moment a controller,
DTO or `@Api*` decorator changes. `make lint-swagger` rebuilds the document in memory and compares;
`make generate-swagger` rewrites it. Both boot the app (`app.init()`, never `listen()`) but never
query the database — the Prisma driver adapter connects lazily, and `DefaultAdminSeeder` is invoked
only from `main.ts` for exactly this reason. Two more things: the spec is generated **without**
`NODE_ENV=test`, so the testing endpoints are absent from it despite their `@ApiTags`; the
generator turns finance **on** (in memory) before loading `AppModule`, so the spec documents
finance's routes whatever the machine's `FINANCE_ENABLED` says; and
`nest-cli.json` enables the `@nestjs/swagger` CLI plugin (`classValidatorShim`,
`introspectComments`), which injects DTO types and doc comments at **compile** time — that is why
both scripts go through `nest build` and cannot run under ts-node.

A copy of the spec is kept elsewhere in the monorepo and a root-level check compares the two. After
changing a controller or DTO, run `make fix-violations` from the repo root rather than
`make generate-swagger` here, or that check fails on a file this project does not own.

### Other scripts

```bash
make npm start:dev           # (already running via `make up`) hot reload on port 3000
make npm test:cov            # Jest with coverage
make npm db:migrate          # apply Prisma migrations to the dev stack (manual step after `make up`)
make npm db:generate-client  # regenerate Prisma client
```

`make npm` is `docker compose exec` against the **dev** stack, so `db:migrate` migrates
`cablan-backend` only (the root's `make migrate` is the same thing). The test stack migrates through
`POST /api/testing/migrations`, or `make run-integration-tests` migrates it first.

Run a single Jest test file from a shell inside the container (`make sh`): `npx jest path/to/file.spec.ts`.

## Production image

Neither Dockerfile installs a compiler toolchain (`python3`, `build-essential`): bcrypt ships a
prebuilt native binding for this platform, so `npm ci` needs none. Both images install `openssl` (Prisma's engine detection needs libssl); the dev image also keeps `procps`.

`Dockerfile.prod` is a separate, multi-stage image from the dev-only `Dockerfile` — never built by
`make up`/`make build`, only by the targets below. It compiles at build time (`nest build`) and
installs only production dependencies in the final stage, so devDependencies never ship. There is
deliberately no `db` service alongside it: production Postgres is externally managed, which is also
why CORS is out of scope — the frontend reaches this API through a same-origin reverse proxy.

```bash
make build-prod   # build the image from Dockerfile.prod
make prod-up      # build, then run it locally (forwards DATABASE_URL and JWT_SECRET from the shell)
make prod-down    # stop the locally running container
```

`make prod-up` forwards only `DATABASE_URL` and `JWT_SECRET`, but `DefaultAdminSeeder` reads
`DEFAULT_ADMIN_USERNAME`/`DEFAULT_ADMIN_PASSWORD` with `getOrThrow` right after `listen()`, so a
container started that way exits once it boots. Pass those two with `-e` by hand until the target
forwards them.

Its `ENTRYPOINT`, `docker-entrypoint.prod.sh`, runs `prisma migrate deploy` before
`exec node dist/src/main` — a production deploy is self-migrating, unlike the dev stack. That is why
`prisma` (the CLI) is a real `dependency`: it must be present in the pruned runtime image.

Two dependencies exist for hardening: `helmet`, applied in `configureApp()`, and
`@nestjs/throttler`. `app.module.ts` registers `ThrottlerModule.forRoot([{ ttl: 60_000, limit: 1000 }])`
and a global `ThrottlerGuard` as `APP_GUARD` — **except at `NODE_ENV=test`, where the guard is not
registered at all**, so no throttle applies on the test stack. `AuthController.login` overrides the
default with `@Throttle({ default: { limit: 5, ttl: 60_000 } })`, being the one unauthenticated,
brute-forceable endpoint, and `TestingController` is `@SkipThrottle()` besides.

## Environment

Neither `.env` nor `.env.test` is committed. `make setup` creates **both** from the committed
`.env.example`/`.env.test.example` (`make up` runs it), so the root Makefile can call a plain
`setup` per project without knowing the backend has a second env file. Neither copy overwrites an
existing file. The examples hold working local defaults, which is why CI runs with no secrets.

| Variable | Notes |
|---|---|
| `NODE_ENV` | `development` / `test` / `production`. Gates `TestingModule`, the `TunableClock` and the absence of `ThrottlerGuard` (`=== 'test'`), and Swagger UI + pretty logs (`!== 'production'`). |
| `POSTGRES_USER` / `_PASSWORD` / `_DB` / `_PORT` | Compose builds `DATABASE_URL` from these — don't set it directly. |
| `JWT_SECRET` | Read via `ConfigService.getOrThrow` in `AuthModule`; boot fails without it. |
| `DEFAULT_ADMIN_USERNAME` / `DEFAULT_ADMIN_PASSWORD` | The System Admin `DefaultAdminSeeder` ensures exists, read via `getOrThrow` — a missing one crashes the process after `listen()`. See `src/modules/identity/CLAUDE.md`. |
| `BCRYPT_COST` | Optional; bcrypt cost, 4-31, default 10. Below 10 only at `NODE_ENV=test` (`.env.test.example` sets 4), else boot fails. See `src/modules/identity/CLAUDE.md`. |
| `FINANCE_ENABLED` | `true`/`false`, unset = off; anything else fails boot. Off, `FinanceModule` is not imported (every `/api/finance/*` route 404s). `.env.example`/`.env.test.example` set `true`. Read from `process.env` when `AppModule` loads — Compose's `env_file` sets it; `ConfigModule`'s `.env` loading comes too late, so a bare `npm run start` without it exported leaves finance off. |
| `FINANCE_START_DATE`, `SALES_DATA_SOURCE`, `NOSA_*` | Finance's own, read only while it is on; a missing or bad one fails boot. See `src/modules/finance/CLAUDE.md`. |
| `APP_PORT` | **Not in `.env.example`.** Defaults to 3000 via `${APP_PORT:-3000}` in Compose; `.env.test` sets 3001. |
| `STUDIO_PORT` | **Not in `.env.example`.** Prisma Studio; defaults to 5555 the same way, test stack 5556. |
| `LOG_LEVEL` | **Not in `.env.example`.** Overrides the pino level, defaulted in `app.module.ts`. The test stack sets `silent`. |

The bottom three are settable but only `.env.test.example` declares them; their defaults live in
`docker-compose.yml` and `app.module.ts`.

## Editor / host node_modules

The app needs no host `node_modules`, but an editor does, and it is **separate** from the
container's: `docker-compose.yml` bind-mounts `./:/app` while an anonymous volume
(`- /app/node_modules`) shadows it, so the container keeps the `node_modules` its image built and
never sees the host copy.

After the container's dependencies or the Prisma schema change, sync the host with **`npm ci`**
(needs Node 24 locally; it also runs `prisma generate` via `postinstall`), then restart the editor's
TS server. **Never `npm install` for this sync**: it rewrites `package-lock.json`, and a host npm
that differs from the container's churns it (e.g. `"peer": true` metadata) for no real change. Make
real dependency changes inside the container (`make sh` → `npm install`) and commit them.

The container side of the same split — refreshing a stale in-container `node_modules`/Prisma client
after a schema change — is a rebuild with `--renew-anon-volumes`, unrelated to this.

Domain code may use a plain npm library that is neither NestJS nor Prisma (dependency-cruiser's
`domain-no-framework-libs` bans only those): `boms` computes its per-metre weights with
**`decimal.js`** (issue #143), because binary floats round them wrongly — see
`src/modules/boms/CLAUDE.md`. Where the container's default bridge network cannot reach the npm
registry (seen once: `ETIMEDOUT` from `npm install` while the host reached it), run the install in
the same image with host networking —
`docker run --rm --network host -v "$PWD":/app -v /app/node_modules -w /app cablan-backend-dev npm install <pkg>` —
and rebuild the image likewise (`docker build --network host -t cablan-backend-dev .`).

**The code-quality targets use the image's Prisma client, too.** `make lint`, `make lint-swagger`,
`make generate-swagger` and `make run-unit-tests` run in a throwaway container whose
`node_modules` (generated client included) comes from the image, built when the schema last was.
After a schema change they fail on the new fields — typed ESLint rules report "error typed value",
`nest build` fails — until `make build` rebuilds the image. CI is unaffected (it always cold-builds).
The same happens when the shared `cablan-backend-dev` image is merely **stale** — built by another
checkout before a schema change that is already on your branch: `make lint` and
`make generate-swagger` then fail with type errors in files you never touched (e.g. `reviewedBy`
"does not exist" in `bom-report.repository.ts`). That is the image, not your change; `make backend/build`
fixes it.
The image tag is shared by every checkout of this repo on the machine, and so by every project name:
a git worktree can run its own stack with `COMPOSE_PROJECT_NAME=<name> make backend/<target>` (that
variable overrides the compose file's `name:`, giving a separate stack and volume), but it
builds and overwrites the same `cablan-backend-dev` image, so rebuild after switching checkouts.

## Architecture

This project implements **DDD + CQRS** as a modular monolith with a strict layered structure. Every
module follows the same vertical-slice pattern.

### Modules

| Module | Owns | Doc |
|---|---|---|
| `identity` | Users, login, JWT issuance; binds the framework's user-facing ports | `src/modules/identity/CLAUDE.md` |
| `products` | Materials, components, product families with their attributes, products and the product tree that follows from them — the catalog; a product holds no composition (ADR 0011) | `src/modules/products/CLAUDE.md` |
| `manufacturing-instructions` | Manufacturing instructions (MIs, «روش تولید»), which own the recipe, and the standard BOMs («آنالیز استاندارد») that weigh it (ADR 0011) | `src/modules/manufacturing-instructions/CLAUDE.md` |
| `boms` | Daily BOMs: capture, review (approve / reject), reporting, export, dashboard; the orders they are registered for | `src/modules/boms/CLAUDE.md` |
| `maintenance` | CMMS: equipment, the activity catalog, PM plans, the daily schedule, executions; production QC (QC activities, their assignment to equipment, QC records) | `src/modules/maintenance/CLAUDE.md` |
| `audit-logging` | The system-wide audit trail — a read-side projector, no aggregate | `src/modules/audit-logging/CLAUDE.md` |
| `finance` | The sales side of the cash plan (ADR 0012): pro-formas read live from Nosa through ports, behind the `FINANCE_ENABLED` startup toggle | `src/modules/finance/CLAUDE.md` |

The module structure is ADR 0009 and data ownership is ADR 0004 (repo-root `docs/adrs/`). How
modules meet:

- **Dependencies point one way: `boms` → `manufacturing-instructions` → `products`.** Each arrow
  is a `QueryBus` query dispatched from one named file, allowed by a narrow dependency-cruiser
  carve-out that pins exactly which query and read-model files it may import (see
  [Architecture linting](#architecture-linting)). Nothing calls another module's repository.
  `maintenance` stands alone: it imports no feature module, and only `audit-logging`'s handlers
  import its events. `finance` stands alone too, and no production or maintenance module may
  import it or be imported by it (ADR 0012).
- **Data crosses as a snapshot, not a reference** (ADR 0004): an aggregate copies the names and
  fields it needs at write time (an MI's `productName` and composition names, a daily BOM's MI
  code, product name and composition names), so a later rename never rewrites history. There are no cross-module foreign
  keys.
- **`identity` and `audit-logging` are reached through ports in `framework/`**, never by import:
  `UserRoleProvider`, `DisplayNameProvider` (bound by `identity`), `PostTruncateHook` (any
  module's, discovered) and `ActorContext`. `audit-logging` may import other modules' `domain/events/*.ts` and nothing else.

### Layer Layout (per module)

```
src/modules/<module>/
├── domain/               # Pure business logic — no framework imports
│   ├── <name>.aggregate.ts
│   ├── events/           # Domain events (implement DomainEvent), plus their snapshot types
│   ├── value/            # Value objects (<name>.vo.ts)
│   └── service/          # Port interfaces (write-side Repository, external services)
├── application/
│   ├── commands/         # ICommandHandler implementations, one directory each
│   │   └── index.ts      # Barrel — the module spreads it into `providers`
│   ├── queries/          # IQueryHandler + ReadModel DTOs
│   │   └── index.ts
│   ├── event-handlers/   # @DomainEventHandler subscribers (audit-logging only, so far)
│   ├── service/          # Application services (composition factories) and read-model repository ports
│   ├── support/          # In-memory repositories and stubs for unit specs — not wired into any module
│   └── exceptions/       # ApplicationException subclasses
│       └── index.ts
└── infrastructure/
    ├── <module>.module.ts       # The NestJS module for the whole slice
    ├── <adapter>.ts             # Port implementations live loose here
    │                            #   (bcrypt-password-hasher.ts, jwt-token.service.ts)
    ├── bootstrap/               # Boot-time work (identity's DefaultAdminSeeder)
    ├── spreadsheet/             # Export grid builders (rows from a read model)
    ├── http/
    │   ├── controllers/
    │   │   ├── index.ts         # Barrel — spread into `controllers`
    │   │   └── <name>/          # One directory per controller
    │   │       ├── <name>.controller.ts
    │   │       └── dto/         # Input DTOs (class-validator decorators)
    │   └── exception.mapper.ts  # Domain → Problem Detail mapping
    └── persistence/
        ├── <name>.repository.ts  # Extends PrismaEntityRepository (or a read-side Prisma repository)
        └── <name>.mapper.ts      # Domain ↔ Prisma model conversion
```

Not every module has every directory. The barrels are load-bearing: a module spreads
`Controllers`, `CommandHandlers` and `QueryHandlers` rather than listing each one, which is also
why `injectable-should-be-provided` is off. DTOs nest **under their controller**, not in a shared
`http/dto/`. A read-model repository port lives in `application/service/`, not `domain/service/`
(`handbook:oop-guideline`'s "Read Models and Layers").

### Framework Abstractions (`src/framework/`)

Each is documented in `src/framework/CLAUDE.md`; this is the index.

- **`AggregateRoot`** / **`Entity`** / **`ValueObject`** / **`Identity`** / **`Email`** — the domain building blocks. Value objects validate in a static factory and throw a plain `Error`, which surfaces as a 500 if it is reachable from untrusted input.
- **`EntityRepository<T>`** / **`PrismaEntityRepository<Domain, Prisma>`** — `find`, `get`, `save` (an upsert); an opt-in `delete`. `save()`/`delete()` write and dispatch the aggregate's events in one transaction.
- **`DomainEventDispatcher`** / **`@DomainEventHandler(EventClass)`** — in-transaction domain-event delivery (ADR 0007).
- **`PrismaTransactionsModule`** / **`PrismaService`** / **`PrismaModule`** — the connection and the `TransactionHost`.
- **`Clock`** — **never call `new Date()` in a handler or an aggregate**; inject `Clock`. A `TunableClock` replaces it at `NODE_ENV=test`.
- **`Role`**, **`PRODUCTION_ROLES`**, **`PRODUCTION_OVERSIGHT_ROLES`**, **`@Roles(...)`**, **`RolesGuard`**, **`UserRoleProvider`** — role-based access; the role is looked up per request, never read from the token. Nine roles: the four production ones, the two maintenance ones (`technical_manager`, `pm_inspector`), which reach only `maintenance`, the two sales ones (`sales_accountant`, `sales_manager`), which reach only `finance` (`FINANCE_ROLES`, with the system admin), and the factory manager (`factory_manager`, issue #130), who reaches everything Management, the technical manager, both inspectors and the reporter do plus the audit log's reads — never users, never a `@Roles(Role.SystemAdmin)`-only route, never a System Admin exception. Every signed-in route names its roles, the production reads included (`@Roles(...PRODUCTION_ROLES)`), except identity's `me`; the orders list and `GET orders/:id`, the standard-BOM report family and the daily-BOM dashboard name `PRODUCTION_OVERSIGHT_ROLES` (every production role but the QC inspector). `src/route-roles.spec.ts` fails on a route outside `maintenance` that is `JwtAuthGuard`-only or that admits a maintenance role, inside it on a PM route admitting a production role other than the factory manager or a QC route admitting a maintenance one (issue #119's QC routes are `maintenance`'s production-role exception), on any drift in the factory manager's reach or the QC inspector's narrowing, on a finance route admitting anyone but `FINANCE_ROLES` (bar one carve-out: the customer opening credit, `CustomerAccountController.setOpeningCredit`, is `@Roles(Role.SystemAdmin)` alone, and pinned so), and on a route outside finance admitting a sales role.
- **`ActorContext`** / **`ActorContextMiddleware`** / **`ActorContextModule`** — "who is making this request", for application code (the audit projector).
- **`DisplayNameProvider`** — a user's display name from an id, for cloning "who did this".
- **`PostTruncateHook`** — work awaited after the test stack's truncate; every provider extending it is discovered and run (identity's admin re-seed, finance's test data).
- **`FeatureFlags`** / **`FeaturesModule`** — the startup toggles (`FINANCE_ENABLED`) and `GET /api/features`, which tells any signed-in user which toggled sections are on.
- **`AuthModule`** / **`JwtAuthGuard`** / **`@CurrentUser()`** — JWT verification against the injected `Clock`.
- **`ProblemDetail`** / **`HttpExceptionFilter`** / **`ExceptionMapper`** — the RFC 9457 error pipeline; see [Exception Handling](#exception-handling).
- **`DependentsProbe`** / **`RecordDependencies`** / **`RecordDependenciesModule`** — issue #94's lock: a record another record directly references can be neither edited nor deleted (409 `record-has-dependents`). Each module holding references registers a probe answering from its own tables; the guarded delete handlers call `assertNoDependents()`. It is how an upstream module learns about its consumers without importing them.
- **`CorrectionPropagator`** / **`RecordDependencies.editRecordInUse()`** / **`ApplyToRelatedRecords`** / **`ApplyToRelatedRecordsResolver`** — issue #110's one way past that lock: the System Admin's correction of a record's name (and a material's code, an MI's code and standard length), confirmed with `applyToRelatedRecords`, carried into every snapshot of it by each snapshot-holding module's propagator, in the edit's transaction. The guarded edit handlers (an order's number since issue #101, an MI since ADR 0011) go through `editRecordInUse()` (guard, write, propagate in one call); the controllers resolve the flag against the caller's current role with `ApplyToRelatedRecordsResolver`. **`RecordDependencies.correctWithoutConfirmation()`** is issue #126's standard BOM: every field it can edit (weights, description, «فعال») is correctable, so the System Admin's correction of one in use needs no flag — never its MI or its lines; its standard length is its MI's since ADR 0011.
- **`CompositionOrderPropagator`** — issue #122's exemption from that lock: reordering an MI's components is allowed while it is in use (to whoever may edit it), and `editRecordInUse()` hands the new order to each composition-holding module's propagator (standard and daily BOMs), in the edit's transaction.
- **`CompositionChangePropagator`** / **`planCompositionChange`** — issue #136's System Admin exception: components or materials added to, or replaced in, an MI in use — and since issue #147 removed from it — confirmed with `applyToRelatedRecords` and carried into its standard BOMs (each added line with its own standard weight — 400 `standard-weight-required`; a removed line deleted) and daily BOMs (added lines **unmeasured**, `bom_material.weight` `NULL`; a removed line kept with its weight), in the edit's transaction. Issue #147 also lets him correct an MI's code and product in use (`RecordCorrection.product`), carried into its daily BOMs and order lines.
- **`StandardBomPinPropagator`** — late pinning (ADR 0011): a daily BOM registered while its MI had no standard BOM waits, and is pinned to the next one registered, in that registration's transaction, through this port, which `boms` implements (exactly one implementation; it fails closed).
- **`EmailSender`** / **`InMemoryEmailOutbox`**, **`HealthModule`**, **`TestingModule`**, the spreadsheet helpers and the Swagger error schemas.

`src/configure-app.ts` is the single wiring point for the global prefix, `helmet`, the 1 MB JSON
body limit, the validation pipe, the exception filter and Swagger. `main.ts` and the swagger generator both call it, which is
how the generated spec is guaranteed to describe the app that actually boots.

### Request Flow

```
Controller → CommandBus → CommandHandler → Aggregate.factory() → Repository.save()
                                                                      ↓
                                          txHost.withTransaction(
                                            upsert on txHost.tx
                                            → DomainEventDispatcher.dispatch(events)
                                            → each @DomainEventHandler, awaited in turn )
```

### Writes, transactions and domain events

Every write runs in one Postgres transaction that also covers the reactions to it (ADR 0007).
`PrismaTransactionsModule` makes `TransactionHost<TransactionalAdapterPrisma<PrismaService>>`
injectable everywhere. `txHost.withTransaction(fn)` opens a Prisma interactive transaction or joins
the open one, creating its own CLS context when there is none (which is why `DefaultAdminSeeder` can
save with no request); `txHost.tx` is the transaction client inside one and the plain
`PrismaService` outside.

`PrismaEntityRepository.save()`/`delete()` write on `txHost.tx`, then await
`DomainEventDispatcher.dispatch(entity.releaseEvents())` in the same transaction. Handlers run one
at a time and the first error propagates, rolling the aggregate's write back too. So:

- **Every Prisma access on the write path goes through `txHost.tx`**, never `PrismaService` —
  repository delegates and finders, hand-written delegates (which open no `$transaction` of their
  own), `PrismaAuditLogRepository.record()`, and `PrismaUserRepository` (the audit actor-name
  lookup). A query on `PrismaService` inside a transaction takes another connection and cannot see
  the transaction's uncommitted rows.
- **A handler awaits all its work** and never runs queries concurrently on `txHost.tx`.
- **Read-side repositories** (reports, exports, filters, dashboard, audit-log search) stay on
  `PrismaService`, since they never run inside a write.
- `@nestjs/cqrs` is used for `CommandBus` and `QueryBus` only. Nothing injects `EventBus`, and a
  domain event is never published outside the repository's transaction (ADR 0007's review rule).
- A command that saves several aggregates wraps itself in `UnitOfWork.run()` (or
  `runExclusively()`, to serialise with others holding the same lock key) — the
  `@framework/application` port over `txHost.withTransaction()`, so a handler never names Prisma.
  `products`' material import is the first to. A query joining several reads uses
  `readOnSnapshot()`, so they all see one state of the data.

### Exception Handling

All error responses are **RFC 9457 Problem Details** (`application/problem+json`):
`HttpExceptionFilter` walks a list of `ExceptionMapper`s and the first whose `canMap()` matches
wins; nothing matching is a 500. The filter, the mapper list and the problem-type URIs are
detailed in `src/framework/CLAUDE.md`.

To add a new domain exception:
1. Create the class extending `ApplicationException` in `application/exceptions/`.
2. Add a case to the module's `ExceptionMapper` in `infrastructure/http/exception.mapper.ts`.
3. **If the module's mapper is itself new, register it** in the `ExceptionMappers` array at the top
   of `src/framework/infrastructure/http/exception.filter.ts` — a hardcoded `const`, not DI.

Skipping step 3 fails quietly: nothing throws, the mapper never matches, and the response is a
generic **500** instead of the status you intended.

**Validation errors are the other half.** `configure-app.ts` installs a `ValidationPipe` with
`whitelist`, `forbidNonWhitelisted`, `forbidUnknownValues` and `transform`, plus an
`exceptionFactory` that reshapes class-validator's output into `{ field, message }[]`;
`FrameworkExceptionMapper` unpacks exactly that into a 400 `validation-error` problem with an
`errors` array. So an **unknown property in a request body is a 400**, and changing that factory's
shape breaks the mapper that reads it.

### Architecture linting

Layer and module boundaries are enforced by **dependency-cruiser** (`.dependency-cruiser.cjs`,
`make lint-architecture`). The rules:

- **Layering** — no cycles (`no-circular`); `domain` imports no `application`/`infrastructure` and
  no NestJS/Prisma; `application` never reaches into `infrastructure`.
- **`framework-independent-of-modules`** — `framework` names no feature module, with one
  exception: `exception.filter.ts`, which composes the module mappers.
- **`no-own-package-barrel`** — a file under `src/framework/{domain,application,infrastructure}/`
  must not import its own `index.ts`; it crashes at runtime, not build time (see
  `src/framework/CLAUDE.md`).
- **`modules-isolated`** — a module imports nothing from another, except from five files/directories
  it exempts, each then bounded by its own `*-reuse-is-narrow` rule:
  `MiCompositionFactory` → `GetProductQuery` and `GetCompositionCatalogQuery` (+ their read models);
  `BomCompositionFactory` → `GetManufacturingInstructionByMiCodeQuery` (+ its read model);
  `ManufacturingInstructionLookup` (boms, orders) → the same query and read model;
  `StandardBomWeights` (boms) → `GetStandardBomDetailQuery` (+ its read model);
  `audit-logging/application/event-handlers/**` → the other modules' `domain/events/*.ts`
  (`maintenance` and `finance` included, in `audit-logging-event-handlers-reuse-is-narrow`'s module list).
- **Finance (ADR 0012)** — `finance-apart-from-production-and-maintenance` and
  `production-and-maintenance-apart-from-finance` forbid any import between `finance` and
  `products`/`manufacturing-instructions`/`boms`/`maintenance`, carve-out or not;
  `sql-server-driver-only-in-nosa` keeps `mssql`/`tedious` inside
  `finance/infrastructure/nosa/`, and `nosa-only-from-finance-infrastructure` keeps that directory
  inside finance's infrastructure.

A new cross-module dependency means a new carve-out pair, not a widened one. Mechanics worth knowing
when a rule fires unexpectedly: `no-circular` ignores cycles routed through an `index.ts`;
`tsPreCompilationDeps` is on, so an `import type` still counts; `*.spec.ts` files are excluded from
the graph. The rules see only TypeScript imports — a Prisma query on another module's table is
invisible to them (see `src/modules/boms/CLAUDE.md` for the two that exist: its dashboard and
its correction propagator, both reading `manufacturing_instruction` to find an MI's product).

### Testing

**Unit tests** — Jest, co-located `*.spec.ts` next to the code they test, across `src/framework/`
and every module. Handlers are tested against the in-memory fakes in each module's
`application/support/`. Run via `make run-unit-tests`. An HTTP-level spec with no database
(`GET /api/features`, `finance`'s routes) builds its app with framework's `signedInTestApp()`
(`infrastructure/http/support/`): the real JWT and role guards, a stub role lookup with one user
per role, and the app's own `configureApp()`, driven with `supertest`.

**Integration tests** — Jest, `test/integration/**/*.int-spec.ts`, configured by
`jest.integration.config.ts` (which reuses `package.json`'s `jest` block for the aliases and
transform, and runs files one at a time). `make run-integration-tests` starts the test stack,
applies its migrations, then runs `npm run test:integration` in that stack's app container. The
cases build a Nest testing module from the real modules (no HTTP), set the actor through the real
`ActorContextMiddleware`, and prove what a unit test cannot:

- `transactional-audit-trail.int-spec.ts` — an aggregate's rows and its audit entry commit or roll
  back together (ADR 0007's fitness function).
- `bom-approval.int-spec.ts` — the daily-BOM review: approval and rejection with their audit
  entries (tracking-number subject, the rejection's reason as management note), a reviewer's
  dashboard edit noted under its heading on an approval made in a later request (the
  `pending_review_changes` JSON column's round trip) and an inspector's edit not noted, a
  correction leaving that review edit in the note, a pre-#73 `pending_review_changes` row read as
  one edit by `-`, and corrections kept in `edit_history` oldest first and read back by the detail
  and the report row, an edit of a reviewed BOM listing as `Edited` then a
  newer `ReturnedToPending` (the `sequence` tie-breaker), rollback when the audit entry fails, and
  the report's reviewer filter (`''` = pending, a name = that reviewer's approvals and rejections).
- `bom-dashboard-filters.int-spec.ts` — the dashboard's approval filters: a product's count and
  newest registration over its matching daily BOMs only, and `''`/`[]` on both reads; and its
  `orderNumber`/`trackingNumber` searches as Postgres reads them — a trimmed, case-insensitive
  substring on both reads, the two ANDed, a blank one unfiltered.
- `bom-resampling.int-spec.ts` — "the latest daily BOM of its tracking number", the fact
  re-sampling turns on, on the write repository and the report rows/detail alike: daily BOMs
  registered at one (pinned) instant still ordered by `registration_sequence`, other tracking
  numbers ignored, a BOM the latest again once the later one's tracking number is edited away or it
  is deleted.
- `material-code-uniqueness.int-spec.ts` — the database backstop for material codes.
- `record-dependencies.int-spec.ts` — issue #94 across the real module graph (without
  `applyToRelatedRecords`): another module's probe blocks deleting a material (MI, standard BOM and daily BOM, in kind order) until its
  referrers are gone, and deleting it then deletes nothing else; renaming a component, deleting a
  product, switching off a standard BOM, deleting a re-sampled daily BOM (the `resampled_from_id`
  round trip), renaming equipment and editing an activity (its specialty alone too) held only by a
  deactivated plan item are refused;
  and the names a user's history records (daily-BOM registrar, editor, reviewer; PM performer)
  survive the user's role change and deletion.
- `material-import.int-spec.ts` — a material import (issue #74): confirming and reverting each
  commit or roll back their material changes, the import row and its one audit entry together;
  `UnitOfWork.runExclusively` runs units of work sharing a lock key one at a time; and a
  reversion saved over one already committed is refused by the conditional write.
- `manufacturing-instructions.int-spec.ts` — ADR 0011's MIs and standard BOMs: a standard BOM
  registered late pinning every daily BOM of its MI still waiting (whatever its review, nothing
  else of them moving), never re-pinning one, and only its own MI's; two registered for one MI at
  once leaving one current, the waiting daily BOMs pinned to the first committed; a daily BOM
  registered during a standard BOM's registration pinned either way; an edit of a standard BOM
  refused when a daily BOM was pinned to it while the edit waited for the MI's lock; a late pin
  surviving a save of a daily BOM loaded before it; deleting the only standard BOM leaving the
  waiting ones waiting; an MI's change and its audit entry committing or rolling back together;
  an MI code taken past the handler's check refused as `mi-code-already-exists`; the System
  Admin's corrected standard length carried into the MI's daily BOMs; and the report's order.
- `manufacturing-instruction-component-order.int-spec.ts` — issue #122 on an MI: components and
  materials read back in their stored `position` order; a reordering of an MI in use carried into
  its standard and daily BOMs with nothing else of them moving, one `componentOrder` audit entry on
  the MI and none on the BOMs; and a reordering that also adds a component refused.
- `manufacturing-instruction-composition-correction.int-spec.ts` — issue #136 on an MI: the System
  Admin's correction of an MI in use with two standard BOMs and an approved daily BOM — a material
  added to each standard BOM with its own weight and to the daily BOM unmeasured (`weight` `NULL`),
  a material and a component replaced in place with their weights kept, nothing else of the BOMs
  moving, one MI `Edited` audit entry and none on the BOMs; a removed component deleted from the
  standard BOMs and kept, weight and review and all, by the daily BOM (issue #147); and a missing
  standard weight rolling everything back.
- `system-admin-full-mi-correction.int-spec.ts` — issue #147: the System Admin's MI code, product,
  standard length and a removal in one edit, carried into the standard BOM, the daily BOM (MI code
  and product rewritten, the removed line kept, review and `updated_at` untouched) and the order
  line; the dashboard and the report showing the daily BOM under the new product; one MI audit
  entry; all of it rolled back when the transaction fails; Management refused, changing nothing;
  and the dependents preview (`GetManufacturingInstructionDependentsQuery`).
- `manufacturing-instruction-carry-over.int-spec.ts` — the `manufacturing_instruction_carry_over`
  data migration, replayed into a scratch Postgres schema inside a transaction it rolls back: each
  standard BOM given an MI of its own, daily BOMs and order lines moved to it, idempotent; and each
  refusal — an orphan daily BOM no MI code matches, MI codes equal only in English digits, an
  order that would assign one MI twice, a standard BOM whose product, component or material is
  gone — writing nothing.
- `system-admin-exceptions.int-spec.ts` — issue #110 across the real module graph: a material's
  corrected name and code carried into the MI, standard BOM and daily BOM snapshots with the
  daily BOM's weights, review, edit history and `updated_at` untouched; a taken code changing
  nothing anywhere; the correction rolled back with every snapshot when its transaction fails; a
  product's corrected name in its MIs and daily BOMs (their `updated_at` untouched);
  corrected equipment and activity names in the plan and the history, retired equipment staying
  retired; deleting retired equipment with its plan rows, service breaks and executions (name
  freed, other equipment untouched); deleting an inactive plan row with its executions and the
  rows after it renumbered; service breaks and a restart segment round-tripping; a save of
  equipment deleted since it was loaded refused rather than re-creating it; and a second delete of
  one execution refused as `EntityNotFound`.
- `standard-bom-correction.int-spec.ts` — issue #126 as ADR 0011 leaves it: the System Admin's
  correction of a standard BOM in use (weights, description, active flag) saved with one
  `StandardBom` `Edited` entry, a changed weight as a `materialWeight:<component>:<material>` line,
  its daily BOMs untouched and unaudited; weights for another set of lines or a move to another MI
  refused as a record in use, the System Admin too; and, on a standard BOM nothing uses, the line
  errors as 400s.
- `product-tree.int-spec.ts` — the product classification and its tree (issue #149): concurrent
  registrations in a new branch making each folder once with distinct codes; a confirmed reorder
  moving every product and carrying its code into each snapshot, rolled back whole when its last
  audit entry fails, and letting two products trade places; a renamed value and a corrected folder
  code carried the same way; a full name or folder code only a deferred unique sees refused as the
  ordinary 409; an MI registered while its product is edited, held by the row locks; and
  `readOnSnapshot` reading one state whatever commits in between.
- `product-classification-carry-over.int-spec.ts` — the `product_classification_carry_over` data
  migration, replayed into a scratch Postgres schema inside a transaction it rolls back: every
  product at the root, marked ` *` and coded `TMP-<n>`, every snapshot following, no folder left,
  `updated_at` and the audit log untouched, namesakes from before the tree told apart. Three cases
  commit to a scratch schema they drop: both migrations waiting for an old instance's write instead
  of deadlocking, and products named by path accepted until the carry-over.
- `automatic-tree-codes.int-spec.ts` — the `automatic_tree_codes` data migration (issue #148),
  replayed into a scratch Postgres schema inside a transaction it rolls back: every folder and
  product coded `tmp-<n>` even where siblings swap codes, full codes and the MI, daily BOM and order
  snapshots following, names and `updated_at` untouched.
- `maintenance-persistence.int-spec.ts` — the `maintenance` module against Postgres: an
  equipment's plan items (order, schedule segments as JSON, deactivation) round-trip, an audit entry
  per change (one for an activity edit changing name and specialty), an activity's specialty and an
  execution's `operating_hours` (`numeric`, read back as given, or `null`), an execution's
  `due_date` read back as the same calendar date, four unique-index
  backstops surfacing as their 409s, and the PM schedule's range-bounded execution reads at the
  Tehran-midnight boundaries (see `src/modules/maintenance/CLAUDE.md`).
- `pm-plan-import.int-spec.ts` — the bulk import of PM plans (issue #127): a real `.xlsx` read
  through the real reader, its new items added across several pieces of equipment with an audit
  entry each, every one rolled back when a later audit entry fails, and a deactivation committed
  by another connection after the import's first read kept (the locked fresh load).
- `pm-group-recording.int-spec.ts` — several PM plan items recorded in one submission after a QR
  scan (issue #161): each in its own transaction with its own audit entry (none naming the
  submission), a refused inactive row rolling back nothing, a resend and two concurrent sendings
  each leaving one execution per item, the unique key on (submission, plan item) refusing a second
  save, and single executions never held to it.
- `orders.int-spec.ts` — orders (issue #101) against MIs: two concurrent modifications of one order both
  kept (`OrderRepository.modify()`'s row lock); the System Admin's renumbering of an order in use
  carried into its daily BOMs' `order_number` with the rest of each row (`updated_at` included)
  unchanged; a taken number or an MI code removed refused, changing nothing; the System Admin's delete
  taking every daily BOM of the order (a re-sample and its source) with an audit entry each, and
  Management's refused; an MI locked by an order (its standard BOMs not), an MI without a standard
  BOM assignable and an unknown MI code refused; and the read side's sort and counts.
- `audit-log-legacy-entries.int-spec.ts` — the test stack's legacy audit entries (issue #142): one
  written by username reads back through the details (lines in order, no subject) and the list,
  and an unknown username writes nothing.
- `finance-proforma-status.int-spec.ts` — finance area 1's pro-forma status against Postgres: an
  approval committing the record, its move (the actor's name, the date columns as given) and one
  `Proforma` `Approved` entry with its lines and subject; the moves read back newest first and the
  list matched by reference; rollback when the audit entry fails; two moves read at the same state
  (first moves, later moves, and two at once) leaving one move, one audit entry and one
  `ProformaStatusChanged`; and `Proforma` entries shown to the System Admin only in the audit log's
  list, filter options and details.
- `finance-settlement-terms.int-spec.ts` — finance area 2: the schedule, the terms as entered and
  the obligations an approval derives stored row by row, each save with its audit entry and lines;
  stored obligations keeping their ids when a later save inserts a re-dated one;
  the detail and list read back (version, resolved terms, history, no flag); a re-dated delivery's
  obligation taken out (`out_at`, `out_version`) and stored again re-dated; a fixed amount and date
  stored exactly; rollback when the audit entry fails; and two saves at one version leaving one,
  the other `ProformaChanged`.
- `finance-invoice-conversion.int-spec.ts` — finance area 3: an invoice's conversion stored as its
  conversion row, shrinks, the firm obligations naming it and the forecasts taken out and back, the
  history entry naming the invoice and one `InvoiceConverted` entry with its lines; the detail and
  list read back (the invoice converted, no `invoice-to-convert`); an undo marking the conversion
  undone and putting the forecasts back whole, audited; rollback when the audit entry fails; and two
  conversions of one invoice at one version leaving one, the other `ProformaChanged`.
- `finance-invoice-agreement.int-spec.ts` — finance area 3b: an invoice's own terms stored with their
  obligations, history and one `SalesInvoice` entry, and read back equal; what a change and a removal
  take out kept; rollback when the audit entry fails; the conditional write refusing a stale save; a
  payment stored under the invoice's pair alone (a CHECK refuses both pairs) and read back; the
  invoice's lock — a payment and a change of the terms, and a conversion and the terms, never both
  committing; and `activeAmountOf` over several pro-formas, an undone conversion left out.
- `finance-receipts-credit.int-spec.ts` — finance area 4: an allocation stored as its
  `customer_account` row, settlement and history entry with one `CustomerAccount`
  `ReceiptAllocated` entry (lines, subject); the account page and the pro-forma's obligation read
  back (settled, still owed); rollback when the audit entry fails; two allocations at one version
  leaving one, the other `CustomerAccountChanged`, and the conditional write refusing a stale save
  on insert and on update; and the per-customer advisory lock — an allocation and a void of the
  customer's pro-forma racing, one always seeing the other (`obligation-settled` or
  `obligation-not-firm`). Area 5: a bounced cheque's wait stored with its audit entry, read back on
  the account and the pro-forma, and rolled back with it; a return to unpaid undoing both settlements
  with one entry; two returns at one version leaving one.
- `production-qc.int-spec.ts` — production QC (issue #119): a definition, an assignment and a
  record each written with its audit entry, an assignment rolled back with it; assignments saved
  as a diff (one added by another request kept) with the unique key as the backstop; the grouped
  counts; the probe's kinds (records counted, unnamed); the foreign key refusing to delete an
  activity the guard did not see referenced; the reader's `lag()` window over every record of a
  pair, tied by `sequence`, with current names; the dashboard's `visitRecords()` (every filter
  applied, range ends included, submission and notes, no previous record — issue #145); retired
  equipment deleted with its QC rows; and issue #132's submissions — several activities recorded each with its own audit entry, a refused
  one rolling back nothing, a resend recording nothing twice, two concurrent saves of one
  (submission, activity) leaving one row and one audit entry, and records without a submission
  never held to the key.

Each case uses fresh ids and unique names and deletes its own rows in `afterEach`; nothing
truncates. The unit suite never picks these up (outside `src/`, and `.int-spec.ts` does not match
`.spec.ts`).

**Testing-support endpoints** (`TestingModule`) let an external test runner migrate and truncate the
database, drive the clock, and read the email outbox; they exist only when `NODE_ENV === 'test'`.
Truncate is a full clean slate: every table, the outbox, and then every `PostTruncateHook`, awaited
in turn — `identity`'s `DefaultAdminSeeder`, so the default admin is re-seeded after every
truncate, and `finance`'s `FinanceTestDataReset`. The endpoint list is in `src/framework/CLAUDE.md`. A module needing a precondition no
client can reach any more mounts its own testing module beside it, under the same
`NODE_ENV === 'test'` condition in `AppModule`: `maintenance`'s `MaintenanceTestingModule`
(`POST /api/testing/maintenance/legacy-activities`, see `src/modules/maintenance/CLAUDE.md`),
`boms`' `BomsTestingModule` (`POST /api/testing/boms/legacy-daily-boms`, see
`src/modules/boms/CLAUDE.md`), `products`' `ProductsTestingModule`
(`POST /api/testing/products/legacy-products`, `legacy-folders` and `classification-carry-over`), `audit-logging`'s `AuditLoggingTestingModule` (`POST /api/testing/audit-log/legacy-entries`)
and — with finance on too — `finance`'s `FinanceTestingModule` (`POST /api/testing/finance/proformas`,
`POST /api/testing/finance/invoices`, `POST /api/testing/finance/receipts`, `PUT /api/testing/finance/start-date`, standing in for Nosa), each documented in its module's `CLAUDE.md`.

### Prisma

Prisma 7, with a **multi-file schema** — there is no `prisma/schema.prisma`:

```
prisma/
├── schema/
│   ├── _config.prisma      # generator + datasource
│   └── <module>.prisma     # one file per module, mirroring src/modules/
└── migrations/
```

`prisma.config.ts` points the CLI at the directory (`schema: 'prisma/schema'`). A model goes in its
owning module's file. The `datasource` block has no `url`: it comes from `prisma.config.ts` for CLI
work and from the `PrismaPg` driver adapter at runtime, both reading `DATABASE_URL`.

Migrations are generated (`db:migration:create`), and the repo's hooks deny hand-edits under
`prisma/migrations/`. Prisma's DSL cannot express everything, though: `app_user`'s partial unique
index on `username` was hand-added to its migration when that migration was created, and is what
actually enforces username uniqueness. `pm_plan_item_active_activity_key` (one active plan item per
activity, in `20261029201519_maintenance_management`) was added the same way.

**Read a generated draft before keeping it.** Prisma cannot tell a renamed column from a dropped
one plus a new one: `bom.approved_by` → `reviewed_by` came out of `prisma migrate dev
--create-only` as a `DROP COLUMN` + `ADD COLUMN`, which would have silently discarded every stored
value. That migration (`20261025082638_daily_bom_review`) was amended at creation to a
`RENAME COLUMN` plus the data rewrite it needed. Amend a draft only before it is applied anywhere;
the guard hook blocks the Write/Edit tools on `migration.sql` regardless, so such an amendment
goes through the shell, deliberately. `20261104060436_equipment_service_breaks` is the latest
case: Prisma drafted a bare `DROP COLUMN "retired_at"`, amended at creation to copy each value into
an open `equipment_service_break` row first. The draft is written by the container as root, so the
amendment is copied over it from inside the container too.

Two conventions in the schema itself: every field carries an explicit `@map` to a snake_case
column and every model an `@@map` to a snake_case table — `User` is `app_user`, since `user` is
awkward in Postgres. And annotate every `DateTime` with `@db.Timestamptz(N)`; the Prisma default is
`timestamp without time zone`, which stores bare UTC that then reads back as a wrong local time.

### Path Aliases

`@framework/*` → `src/framework/*`, and one per module: `@identity/*`, `@products/*`,
`@manufacturing-instructions/*`, `@boms/*`, `@maintenance/*`, `@audit-logging/*`, `@finance/*` →
`src/modules/<module>/*`. A new
module adds its alias in both `tsconfig.json`'s `paths` and `package.json`'s Jest
`moduleNameMapper`.

### Logging

Structured JSON logging via `nestjs-pino`. The `authorization` and `cookie` headers, `set-cookie`,
and `password`/`confirmPassword` body fields are redacted. Pretty-printed outside production.

### API Conventions

- All routes are prefixed with `/api`.
- `GET /api/health` — public liveness probe, mounted in every environment; touches no dependencies,
  so it stays `200` even when the database is down.
- Auth is a Bearer JWT carrying only `sub`; `@CurrentUser()` extracts it.
- Swagger UI is at `/api-docs` outside production.
