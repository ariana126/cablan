# Backend

NestJS + Prisma + Postgres, DDD + CQRS. Before writing code, invoke the `handbook:architecture-guideline`,
`handbook:oop-guideline` and `handbook:test-guideline` skills that fit.

**Reviewing `domain/` or `application/` changes:** invoke `bookshelf:ddd-book` and
`bookshelf:implementing-ddd-book` first, and say in the report that you did.

This file covers the whole project. Read the narrower ones for what you touch:

- [src/framework/CLAUDE.md](src/framework/CLAUDE.md): the shared base classes and ports, and their traps.
- [src/framework/application/dependents/CLAUDE.md](src/framework/application/dependents/CLAUDE.md): **before
  adding or changing an edit or delete of a record others may reference, or copying another record's data.**
- `src/modules/<module>/CLAUDE.md`: one per module, see [Modules](#modules).

## Commands

`make help` lists the targets. **The backend's guardrails** are `lint`, `format`, `lint-architecture`,
`lint-swagger`, `run-unit-tests` and `run-integration-tests`; only the last needs a running stack (it starts
the test stack itself). The others run in a throwaway container with no database.

- `make npm <script>`, `make sh` and `make logs` reach the **dev** stack only.
- **Use a target where there is one, not `make npm <script>`**: `make npm lint` runs the linter twice, since
  Make also reads `lint` as a goal of its own.
- One test file: `make sh`, then `npx jest path/to/file.spec.ts`.
- **ts-jest doesn't type-check** (`isolatedModules`), so green specs prove nothing about types. `make
  lint-swagger` runs `nest build`, which does, except on specs; there only `make lint`'s typed rules help.
- A new target that builds or starts the test stack begins with `$(REFUSE_HEAVY)`, as `test-up` does.

### Two stacks

Dev (`cablan-backend`, `.env`) and test (`cablan-backend-test`, `.env.test`, `NODE_ENV=test`) run the same
image. The split exists because the test stack mounts an endpoint that truncates every table: it must not
exist where a developer's data is.

- **`make migrate` and `make npm db:migrate` reach the dev stack only.** The test stack is migrated through
  `POST /api/testing/migrations` or by `make run-integration-tests`, production by its image's entrypoint.
- **The test database is in memory.** Restarting its container empties it, schema included, so migrate again.
- `up` renews the `node_modules` volume from the image; **`test-up` doesn't**. After a dependency or schema
  change, run `make test-down` first.
- A worktree stack takes its ports from the shell: `APP_PORT`, `POSTGRES_PORT`, `STUDIO_PORT`.

### The shared image

Every stack, checkout and throwaway container on the machine uses the one tag `cablan-backend-dev`, with the
`node_modules` and generated Prisma client it was built with.

- **After a change to `prisma/schema` or the dependencies, run `make build`.** So too when the checks fail
  with type errors in files you never touched ("error typed value", a field that "does not exist"): another
  checkout built the image. It is the image, not your change.
- **The host's `node_modules` is separate** and serves only the editor. Sync it with `npm ci`, never
  `npm install`, which rewrites the lockfile. Add a dependency in the container (`make sh`, then
  `npm install <pkg>`).
- If the container can't reach the npm registry (`ETIMEDOUT`) while the host can, use the host's network:
  `docker run --rm --network host -v "$PWD":/app -v /app/node_modules -w /app cablan-backend-dev npm install <pkg>`,
  then `docker build --network host -t cablan-backend-dev .`

### Lint and types

- **ESLint runs Prettier**, so `make lint` fails on formatting and `make fix-lint` reformats. Prettier's own
  target covers only `src/`; nothing formats Markdown.
- **`fix-lint` can break types**: it rewrites `a > b ? a : b` on two `Date`s into `Math.max(a, b)`.
- **The rules switched off in `eslint.config.mjs` are decisions, not oversights**; don't "clean them up".
- **TypeScript is looser than you may assume**: only `strictNullChecks` is on, and `noImplicitAny` and
  `no-explicit-any` are off. The compiler won't catch an implicit `any`.

### The OpenAPI spec

`docs/openapi.json` and `.yaml` are generated and committed. After changing a controller, DTO or `@Api*`
decorator, **run `make fix-violations` from the repo root**, not only `make generate-swagger` here: the
frontend keeps a copy, and a root check compares the two.

- The generator boots the app with `app.init()` and no database. **Work at boot that queries the database
  goes in `main.ts` after `listen()`**, as `DefaultAdminSeeder` does, never in a lifecycle hook.
- The spec leaves out the testing endpoints and always includes finance, whatever this machine's `.env` says.
- DTO types and doc comments are added by a compiler plugin (`nest-cli.json`), so the scripts must go through
  `nest build`; under ts-node the spec comes out wrong.

## Production image

`Dockerfile.prod` is separate from the dev `Dockerfile` and built only by `make build-prod` and `prod-up`.

- **It migrates itself**: `docker-entrypoint.prod.sh` runs `prisma migrate deploy` on every boot. That is why
  the `prisma` CLI is a `dependency`, not a `devDependency`.
- Neither image has a compiler, since bcrypt ships a prebuilt binding: a native dependency without one needs a
  toolchain added. Both install `openssl`, which Prisma's engine detection needs.
- **`make prod-up` starts a container that exits**: it forwards only `DATABASE_URL` and `JWT_SECRET`, not
  `DEFAULT_ADMIN_USERNAME` and `DEFAULT_ADMIN_PASSWORD`. Run the image by hand with `-e` for all four.
- There is no CORS on purpose: clients reach the API through a same-origin proxy.

## Environment

The committed `.env.example` and `.env.test.example` are the list, with their comments. What they don't say:

- **`NODE_ENV=test`** mounts the testing endpoints, binds the settable `TunableClock`, turns rate limiting off
  and keeps finance in memory. The checks are `=== 'test'`, so dev has none of these. Swagger UI
  (`/api-docs`) and pretty logs are on wherever it isn't `production`.
- Compose builds `DATABASE_URL` from `POSTGRES_*`; don't set it.
- A missing `JWT_SECRET` stops the boot; a missing `DEFAULT_ADMIN_*` crashes the process after `listen()`.
- `APP_PORT`, `STUDIO_PORT` and `LOG_LEVEL` are optional and not in `.env.example`.
- `BCRYPT_COST`: `src/modules/identity/CLAUDE.md`. `FINANCE_*`, `SALES_DATA_SOURCE` and `NOSA_*`:
  `src/modules/finance/CLAUDE.md`.

## Design checklist

Each of these once cost a CI round or a rework. Answer those that apply in the design:

- **Dependency direction**: for every check "before the write", name the module that can run it. If only a
  downstream one can, say that the check relies on the transaction's rollback.
- **Bulk writes**: which locks, in what order, before or after the reads, and which unique constraints must be
  deferred to commit.
- **Idempotency keys**: what a repeated key with *different* content means, and whether earlier outcomes are
  answered before or after the current state is checked again.
- **Precision**: of every time and rounded number at both ends (`to` is the end of the stated minute,
  `HH:mm:59.999`; an average is taken on milliseconds and rounded once).
- **Optional-value filters**: how a row with no value is selected, and what "every option ticked" sends.
- **Reads over growing tables**: which reader can be reused, and whether the cost grows with the filtered
  range or with all history.
- **Test-only endpoints**: a value that tests change at runtime is a port, not a constant.

## Architecture

A modular monolith (ADR 0003, module structure ADR 0009). Every module is the same vertical slice.

### Modules

| Module | Owns |
| --- | --- |
| `identity` | users, login, JWT issuance |
| `products` | materials, components, product families and attributes, products and the tree that follows from them |
| `manufacturing-instructions` | MIs («روش تولید»), which own the recipe (ADR 0011), and the standard BOMs («آنالیز استاندارد») that weigh it |
| `boms` | daily BOMs: capture, review, reporting, dashboard; and the orders they are registered for |
| `maintenance` | equipment, PM plans and executions; production QC |
| `audit-logging` | the audit trail: a read-side projector with no aggregate |
| `finance` | the sales side of the cash plan (ADR 0012), read live from Nosa, behind a startup toggle |
| `shift-scheduling` | the factory's shift programs, day corrections, and the calendar worked out from them |

How they meet:

- **Dependencies point one way: `boms` → `manufacturing-instructions` → `products`.** Each arrow is a
  `QueryBus` query dispatched from one named file. No module calls another's repository.
- **`maintenance`, `finance` and `shift-scheduling` stand alone**: they import no feature module, and only
  `audit-logging` imports their events.
- **Data crosses as a snapshot, not a reference** (ADR 0004): an aggregate copies the names it needs when it
  is written, so a later rename doesn't rewrite history, and there are no cross-module foreign keys. A
  correction that must reach the copies goes through a `CorrectionPropagator`.
- **An upstream module reaches its consumers, and any module reaches `identity` or the shift calendar, through a
  port in `framework/`**, never by import. `audit-logging` may import other modules' `domain/events/` and nothing else.

A new module adds its path alias in both `tsconfig.json` (`paths`) and `package.json` (Jest's
`moduleNameMapper`), its `prisma/schema/<module>.prisma`, its exception mapper
([below](#exception-handling)), its controllers in `src/route-roles.spec.ts`, whose lists are by hand, and its
name in the audit rule of `.dependency-cruiser.cjs`.

### Layer layout (per module)

```
src/modules/<module>/
├── domain/               # pure: no NestJS, no Prisma; a plain npm library is fine
│   ├── <name>.aggregate.ts
│   ├── events/           # domain events and their snapshot types
│   ├── exceptions/       # DomainException subclasses the aggregates raise
│   ├── value/            # value objects (<name>.vo.ts)
│   └── service/          # ports: write-side repositories, external services
├── application/
│   ├── commands/         # one directory per handler; index.ts is the barrel
│   ├── queries/          # handlers with their read models; index.ts likewise
│   ├── event-handlers/   # @DomainEventHandler subscribers (audit-logging only)
│   ├── service/          # application services, and the ports of read-model repositories
│   ├── support/          # in-memory fakes for specs, wired into no module
│   └── exceptions/       # ApplicationException subclasses
└── infrastructure/
    ├── <module>.module.ts
    ├── http/controllers/<name>/   # the controller, its DTOs in dto/ beside it
    ├── http/exception.mapper.ts
    ├── persistence/      # repositories, mappers, probes, propagators
    ├── spreadsheet/      # export grids, built from a read model
    └── testing/          # the module's test-only endpoints
```

**The barrels are load-bearing**: a module spreads `Controllers`, `CommandHandlers` and `QueryHandlers`, so a
handler or controller missing from its `index.ts` isn't registered, and nothing fails at boot.

### Writes, transactions and domain events

Every write runs in one Postgres transaction that also covers the reactions to it (ADR 0007).
`PrismaEntityRepository.save()` and `delete()` write, then await each handler of the aggregate's events in
turn, all inside `txHost.withTransaction()`. The first error rolls everything back, the audit entry included.

- **Every query that can run inside a unit of work goes through `txHost.tx`, never `PrismaService`**:
  repositories, finders, probes, propagators, and readers used under a lock or in `readOnSnapshot()`. A query
  on `PrismaService` there takes another connection, so it misses the uncommitted rows and the snapshot.
  Outside a transaction `txHost.tx` is the plain client, so it is always safe. Only a read that never runs in
  one (reports, dashboards, audit-log search) may inject `PrismaService`.
- **Never run queries concurrently on `txHost.tx`**, and await everything: no `Promise.all`.
- **A command that saves several aggregates wraps itself in `UnitOfWork.run()`**, or `runExclusively(key)` to
  run one at a time. A query joining several reads uses `readOnSnapshot()`.
- **Never publish a domain event outside the repository's transaction.** `@nestjs/cqrs` is here for its
  `CommandBus` and `QueryBus`; nothing uses its `EventBus`, which can't be awaited.

### Exception Handling

Every error response is an RFC 9457 problem. `HttpExceptionFilter` asks each `ExceptionMapper` in turn; what
none matches is a 500. To add an exception:

1. Create it in `application/exceptions/` (extending `ApplicationException`), or in `domain/exceptions/`
   (`DomainException`) when an aggregate raises it.
2. Add a case to the module's `ExceptionMapper` in `infrastructure/http/exception.mapper.ts`.
3. **If the mapper itself is new, register it** in the `ExceptionMappers` array in
   `src/framework/infrastructure/http/exception.filter.ts`. It is a hardcoded list, not DI.

Skipping step 2 or 3 fails quietly: the response is a generic **500**.

**An unknown property in a request body is a 400** (`forbidNonWhitelisted`). `validationProblems()` in
framework shapes validation errors as `{ field, message }[]`, and `FrameworkExceptionMapper` reads exactly that
shape: change both together. **Nested failures share one entry under the body's own property** (`activities`; its
message is that property's own, so often empty). One that fails a validator carrying `{ context:
REPORTED_BY_PATH }` is listed under its full path (`activities.0.notes`) instead.

### Architecture linting

`make lint-architecture` enforces the layers and module boundaries. `.dependency-cruiser.cjs` holds the rules,
each with its reason.

- **A new cross-module dependency is a new pair of rules, not a wider one**: exempt one file in
  `modules-isolated`, then bound what it may import with its own `*-reuse-is-narrow` rule.
- An `import type` counts. Specs are outside the graph, and `no-circular` ignores cycles through an `index.ts`.
- **It sees only imports.** A Prisma query on another module's table passes. Production code has two, in `boms`,
  both reading `manufacturing_instruction` (its `CLAUDE.md` says why); don't add another.

### Roles

- **Every signed-in route names its roles in `@Roles()`**, since a route with only `JwtAuthGuard` admits every
  role, and a deleted user until the token expires. Only identity's `me` and `GET /features` do that, on
  purpose. `src/route-roles.spec.ts` pins who reaches what.
- `src/framework/domain/role.ts` says what each role is for and has the lists to name (`PRODUCTION_ROLES`,
  `PRODUCTION_OVERSIGHT_ROLES`, `FINANCE_ROLES`, `RECEIPT_TRIAGE_ROLES`, `SHIFT_PLANNER_ROLES`,
  `SHIFT_CALENDAR_READER_ROLES`).
- **A System Admin exception compares with `Role.SystemAdmin` itself.** The factory manager does almost
  everything else, and must fall on the other side.

## Testing

**Unit tests** (`*.spec.ts` beside the code) run handlers against the in-memory fakes in the module's
`application/support/`. An HTTP spec needs no database either: build its app with `signedInTestApp()`
(`src/framework/infrastructure/http/support/`), which has the real guards and `configureApp()`.

**Integration tests** (`test/integration/*.int-spec.ts`) run the real modules against Postgres, without HTTP.
They are for what a unit test can't prove: that a change and its audit entry commit or roll back together,
locks and races, unique indexes and other constraints, raw SQL, column round trips and data migrations.

- **Nothing truncates.** Each case uses fresh ids and unique names and deletes its own rows in `afterEach`.
- **A data migration** is replayed into a scratch schema by `test/integration/support/scratch-schema.ts`, never run on
  the stack's own tables.

**Test-only endpoints** (`/api/testing/*`, framework's `TestingModule`) migrate, truncate, set the clock and
read sent email. A module that needs a state no client can reach any more mounts its own testing module
beside it in `AppModule`, under the same `NODE_ENV === 'test'` condition.

## Prisma

The schema is a folder, `prisma/schema/`, with one file per module, not a single file.

- **`npm run db:migration:create` applies the migration at once, and names it `init`.** To read the draft
  first, use `npx prisma migrate dev --create-only --name <name>` in `make sh`.
- **Always read the draft.** Prisma can't tell a rename from a drop plus an add, so it drafts a `DROP COLUMN`
  that loses every value (`20261025082638_daily_bom_review` and `20261104060436_equipment_service_breaks`
  were amended for this).
- **Amend a draft only before it is applied anywhere.** A hook refuses Write and Edit on migrations, so do it
  on purpose through the shell, from inside the container: the container wrote the file as root.
- **Partial unique indexes, deferred constraints and `CHECK`s exist only in the migrations**, added by hand,
  because the schema can't express them. Before changing a table, grep `prisma/migrations/` for its own. A
  draft that touches a deferred unique writes it back as a plain one.
- Tables and columns are snake_case: `@@map` every model, and `@map` every field of more than one word.
- **Annotate every `DateTime`**: `@db.Timestamptz(N)` for an instant, `@db.Date` for a calendar date. The
  default has no time zone and reads back as a wrong local time.

## API conventions

- Every route is under `/api`. The prefix, body limit, validation, filter and Swagger are wired once, in
  `src/configure-app.ts`, which the app, the spec generator and HTTP specs all call.
- `GET /api/health` must stay free of dependencies: it says whether HTTP answers, not whether Postgres does.
- `POST /auth/login` has a rate limit of its own, being the one route open to guessing.
- **Logs redact a fixed list of fields** (`app.module.ts`). A new secret in a header or body must be added.
