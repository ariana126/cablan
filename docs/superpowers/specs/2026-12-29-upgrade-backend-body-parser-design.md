# Upgrade the backend's body-parser to 2.4.0

Plan: [2026-12-29-upgrade-backend-body-parser](../plans/2026-12-29-upgrade-backend-body-parser.md).
Source: the [maintenance report of 29 December 2026](../../maintenance/reports/2026-12-29.md), "Needs you", item 1,
finding `security-audit-backend-body-parser-04507116`.

## Intent

The backend resolves `body-parser` 2.3.0 (`backend/package-lock.json`, pulled in by `express` 5.2.1, which asks for
`^2.2.1`). That version has GHSA-27r3-jxmh-p828: denial of service through trailing bytes after a compressed request
body. Body parsing runs before routing and before any guard (`backend/src/configure-app.ts`, `useBodyParser('json', …)`),
so anyone who can reach the API can trigger it without signing in. Our 1 MB body limit does not prevent it. The
report ranks it first of everything open, and production was deployed twice on 29 December with it.

What the stakeholder agreed: the component is updated to its fixed version; no page, button or rule changes for
staff; all automated tests pass as before, and the next maintenance report no longer shows this finding.

## Goals

- `backend/package-lock.json` resolves `body-parser` to 2.4.0 (or a later 2.x, if that is what `npm update` resolves
  within `express`'s range), everywhere it appears in the backend tree.
- `npm audit --omit=dev` in the backend no longer lists GHSA-27r3-jxmh-p828.
- Every guardrail and the acceptance suite stay green.

## Non-goals

- `multer` (`security-audit-backend-multer-8fb587cb`): its own task, `upgrade-backend-multer`.
- The frontend's own `body-parser` 2.3.0 (`security-audit-frontend-body-parser-7e8c22ca`, development only, through
  the MCP SDK's `express`): closed by the `npm audit fix` in task `upgrade-angular-22`.
- Any other backend package, and `npm audit fix` in general.
- Promoting to staging or production. This task lands on `main`; promotion stays the owner's call
  (`docs/deployment.md`), though the report's urgency argues for promoting soon.

## Anti-goals

- A diff that touches `backend/package.json` or packages other than `body-parser` (and, only if 2.4.0 requires them,
  its own sub-dependencies). A wider lock change would mix in untested upgrades and blur the multer task.
- A changed behaviour of the API: body limits, error shapes and status codes stay as they are.

## Constraints

- `package-lock.json` is a guarded generated file: change it only through npm, never by Write/Edit (root
  `CLAUDE.md`, "Generated files are guarded").
- The backend's dependencies are installed in the shared image `cablan-backend-dev`; after a dependency change run
  `make backend/build` (`backend/CLAUDE.md`, "The shared image"). `make backend/test-down` before the test stack is
  used again, since `test-up` doesn't renew `node_modules`.
- Files written by a container are owned by root (a lesson of 2026-12-28): run npm as the host user, or check the
  ownership of the lock file afterwards.
- No business rule changes, so no Gherkin and no scenario changes.

## Approaches

1. **`npm update body-parser --package-lock-only`, run in the backend image as the host user** (chosen). 2.4.0 is
   inside `express`'s `^2.2.1`, so npm moves only that package, in the lock file only. The diff is a few lines and
   can be read whole; `package.json` is untouched.
2. **`npm audit fix`.** The report says it solves this finding, but it also moves `multer`, possibly
   `@nestjs/platform-express`, and other transitive packages. That is the multer task's work and a much larger,
   less reviewable diff for the most urgent fix. Rejected.
3. **An `overrides` entry, or `body-parser` as a direct dependency, in `package.json`.** Needed only when the parent's
   range excludes the fix, which isn't the case here; it would leave a manual pin someone has to remove later.
   Rejected.

## Technical decisions

- **Approach 1**, for the smallest reviewable diff that closes the finding.
- **npm runs inside `cablan-backend-dev`**, not on the host, so the lock is written by the same npm the images use;
  with `-u "$(id -u):$(id -g)"` and `HOME=/tmp`, so the file stays owned by the host user, and with
  `--package-lock-only`, so it needs no writable `node_modules`.
- **Pin the body parsing we rely on, not the exploit.** None of our code changes; the fix is the dependency's
  version, proven by `npm ls` showing it and `npm audit` no longer listing the advisory. `backend/src/configure-app.spec.ts`
  already pins the 1 MB limit; it gains three cases about what the upgraded parser handles: a gzip-encoded JSON body
  is read, malformed JSON is a 400, and a gzip body with trailing bytes gets an answer and leaves the app answering
  the next request. The last is a liveness check, not a reproduction of the advisory, whose internals nobody here
  has reproduced; if it already passes on 2.3.0, it stays as a pin and the report says so.
- **Full acceptance run.** A lock-file change is shared code for `make acceptance-scope`, so the floor is expected to
  be `all`; if it is, run the full suite.
- **No maintenance dismissal.** The finding is real and the fix removes it; the next report's audit drops it by
  itself.

## Decided by the technical person

- Order of the security fixes from this report: this task first, because the production API is reachable without
  sign-in; then `multer`; then binding the frontend dev server to loopback; the Angular 22 upgrade last. This task is
  a lock-file update of `body-parser` to 2.4.0.

## Left to the builder

- If `npm update` also moves a sub-dependency of `body-parser` (because 2.4.0 asks for it), that is fine; anything
  outside `body-parser`'s subtree is not, and is reverted.
- If `npm update` resolves a version later than 2.4.0 within 2.x, keep it, provided `npm audit` is clean for this
  advisory.
