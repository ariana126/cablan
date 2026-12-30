# Framework (`src/framework/`)

The base classes and ports every module builds on, imported from `@framework/domain`,
`@framework/application` and `@framework/infrastructure`. Each file's own comment says what it does; this
file holds the traps and the rules that cross modules.

**The lock on records in use, and everything that carries a change into copies of a record, has its own file:
[application/dependents/CLAUDE.md](application/dependents/CLAUDE.md).** Read it before changing an edit or
delete of a record others may reference, or adding a reference to or a copy of another module's record.

## Rules for the whole framework

- **A file here never imports its own package's `index.ts`**; import the sibling file. The barrel makes a
  load-order cycle that type-checks and then crashes at runtime. `no-own-package-barrel` catches that, but not
  its twin in a module: exception mappers load while `@framework/infrastructure` is still loading, so what
  they import may use that barrel inside functions only, never at load time.
- **`framework` names no feature module**, except in `exception.filter.ts`.

### Ports here, bindings in a module

A port whose binding only a feature module can supply is an abstract class here: `UserRoleProvider` and
`DisplayNameProvider`, bound by `identity`, and `ShiftCalendarReader`, bound by `shift-scheduling`.

- **The binding module must be `@Global()` and export the port**, or its consumers fail to resolve at boot.
- **Bind with `useExisting` when the concrete class is injected too** (as `ClockModule` and `EmailModule` do),
  or the two tokens become two instances.

Other ports have any number of implementations, which framework **discovers**: `PostTruncateHook`,
`@DomainEventHandler` classes, and the dependents probes and propagators. For these:

- Listing the class in its module's `providers` is the whole registration.
- A hook, probe or propagator must **`extend`** its port. A class that only `implements` it is never found, and
  nothing says so.
- It must be a static singleton. A request-scoped or transient one, or one that depends on such a provider,
  stops the boot.

## Domain

- **`ValueObject`**: a private constructor and a static factory that validates. The factory throws a plain
  `Error`, which no mapper matches, so **invalid input that reaches it from a request is a 500, not a 400**.
  Validate in the DTO first, or throw a mapped exception. Equality is `JSON.stringify` per property, so a
  value object can't hold a `bigint`.
- **`Identity.fromString`** rejects only an empty string. A malformed id in a URL is a 404, not a 400, and an
  MI code or order number passes as an identity.
- **`toAsciiDigits`: apply it in the `fromString` of every value object holding a name, code or number a person
  types.** A Persian keyboard types «۱۲۳۴»; without this it is a different value from «1234» in uniqueness
  checks and lookups. Free text on an aggregate takes it too (`Bom`'s description).
- **`Clock`: never call `new Date()` for the current time**; inject `Clock`. Under `NODE_ENV=test` it is a
  `TunableClock` that stands still until moved, so records made one after another share an instant: **order by
  a sequence, never by a timestamp alone**.
- **`Role`**: see "Roles" in `backend/CLAUDE.md`.

## Application

- **`UnitOfWork`** (`run`, `runExclusively`, `readOnSnapshot`) is how a handler groups writes or reads without
  naming Prisma. It allows 60 seconds; a bare `save()` has Prisma's 5. **Inside an open unit of work
  `readOnSnapshot()` joins it and takes no snapshot**, so there that unit's locks must do the job.
- **An event with no `@DomainEventHandler` is a no-op.** A new event that audit logging doesn't subscribe to
  leaves no audit entry and fails nothing.
- **`EmailSender`** has only an in-memory binding: no provider is chosen, so nothing is delivered. A real one
  is a single binding change in `EmailModule`.

## Persistence

How writes, transactions and `txHost.tx` work is in `backend/CLAUDE.md`, "Writes, transactions and domain
events". For a `PrismaEntityRepository` subclass:

- **`delegate()` builds from `this.txHost.tx` on every call.** A cached one keeps writing outside the
  transaction.
- **Write both constructor parameter types out in full.** A type alias for the `TransactionHost` one breaks
  Nest's injection metadata.
- **`save()` is an upsert**: saving an aggregate that another request deleted since it was loaded brings it
  back. Where that can happen, guard it as `PrismaEquipmentRepository` does.
- `delete()` is not on the `EntityRepository` port. A module opts in by declaring it on its own port; users are
  soft-deleted through `save()`.

## HTTP

- **Every upload interceptor takes `limits: UPLOAD_LIMITS`**: multer's limits on field names are off unless set.
- **Problem types.** `ProblemDetail` takes a slug (`user-already-exists`) and adds the base URL. Its
  `extensionMembers` go at the top level of the body, not under a key. **The base URL is written twice here**
  (`problem-detail.ts`, `swagger/error-schemas.ts`) and copied in clients: changing one breaks the others
  silently.
- **Swagger's 409.** A route with several takes one `@ApiConflictResponse` with a `oneOf`, as
  `material.controller.ts` does.
- **`JwtAuthGuard`** checks expiry against the injected `Clock`, so whatever issues a token must stamp `iat`
  from the same clock. **`RolesGuard` runs after it**: `@UseGuards(JwtAuthGuard, RolesGuard)`. It looks the
  role up on every request, never in the token, since a role can change while a token is valid.
- **`ActorContext`** says who is making the request, for application code. It is `null` with no request, no
  token or an unreadable one. Its middleware only decodes the token and never refuses: it is not a gate.
- **With no actor the change commits without its audit entry**, and only a `warn` says so, which the test stack
  silences (`LOG_LEVEL=silent`). An integration spec that expects entries runs its commands through
  `ActorContextMiddleware`, as `asActor()` in `test/integration/orders.int-spec.ts` does.
- **State of a class that is both middleware and an injected provider lives at module scope**, as
  `actor-context.middleware.ts` keeps its `AsyncLocalStorage`. Nest may build two instances of such a class.
  With the store on the instance, one wrote and the other read, and every audit entry was silently skipped.
- **`FeatureFlags`** are read once, when `AppModule` loads. `GET /features` is in framework so that it answers
  while the toggled module is off.

## Testing support

- **Truncate is a clean slate**: every table, the sent email, then each `PostTruncateHook`, awaited in turn
  (`identity` seeds its admin again, `finance` resets its test data). State kept in memory needs a hook of its
  own, or it leaks into the next test. The clock is not reset.
- A hook is a port, not an event, because it must have finished before the response goes out.

## Spreadsheets

Every `.xlsx` goes through `renderXlsxWorkbook` and `xlsxAttachment`, documented with `xlsxDownloadResponse`.
**The controller calls them** on its query's read model; no handler returns a grid or a buffer. A string is
always written as text, so pass a number as a number.
