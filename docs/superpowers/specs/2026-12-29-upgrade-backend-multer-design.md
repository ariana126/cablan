# Upgrade the backend's multer to a fixed version

Plan: [2026-12-29-upgrade-backend-multer](../plans/2026-12-29-upgrade-backend-multer.md).
Source: the [maintenance report of 29 December 2026](../../maintenance/reports/2026-12-29.md), "Needs you", item 1,
finding `security-audit-backend-multer-8fb587cb`.

## Intent

The backend resolves `multer` 2.2.0 (`backend/package-lock.json`). It has six published advisories, among them
GHSA-535w-7cp7-47q4: denial of service through an oversized array index in a multipart field name. `multer` reads
every multipart upload, through `FileInterceptor` in two controllers:

- materials import, `POST /api/materials/import-preview` and the confirm route beside it
  (`backend/src/modules/products/infrastructure/http/controllers/material-import/material-import.controller.ts`);
- PM plan import (`backend/src/modules/maintenance/infrastructure/http/controllers/pm-plan-import/pm-plan-import.controller.ts`).

The guards run before the interceptor, so only a signed-in user with an import role can reach it. The report of
28 December adds: "Take the newest version, as the first fixed one doesn't close every hole."

What the stakeholder agreed: the component is updated to its fixed version; importing files works as today and no
rule changes; the materials and PM plan imports work as before, all automated tests pass, and the next maintenance
report no longer shows these holes.

## Why it isn't a one-line lock update

`@nestjs/platform-express` 11.1.28 depends on `multer` **exactly** (`"multer": "2.2.0"`), so `npm update multer` can't
move it. The report says `npm audit fix` solves the finding without a breaking change, which means a later 11.x of
`@nestjs/platform-express` pins a fixed `multer`, inside our `^11.0.1` range.

## Goals

- `backend/package-lock.json` resolves `multer` to the newest version that the newest 11.x
  `@nestjs/platform-express` brings, and `npm audit --omit=dev` lists no `multer` advisory.
- Uploads behave as today: the 5 MB limit answers 413, a missing file reaches the controller as `undefined`, a file's
  bytes reach it whole.
- Every guardrail and the acceptance suite stay green, the import scenarios included
  (`acceptance-tests/specs/bom-registration/importing-materials.feature`,
  `acceptance-tests/specs/maintenance-management/importing-pm-plans.feature`).

## Non-goals

- `body-parser` (task `upgrade-backend-body-parser`), frontend findings, and other backend audit findings.
- Moving the rest of the NestJS family (`@nestjs/core`, `common`, `testing`, at 11.1.19) along with it. They already
  differ from `platform-express` today, and its peers are `^11.0.0`.
- Promoting to staging or production.

## Anti-goals

- Changing either import controller's behaviour for real uploads, or its contract. The OpenAPI spec must come out
  identical. (Amended while building: this said "its limits" too. See "Limits on field names" below.)
- A lock diff that moves packages outside `@nestjs/platform-express`'s subtree.

## Constraints

- `package-lock.json` is guarded: change it only by running npm (root `CLAUDE.md`, "Generated files are guarded").
- After a dependency change, `make backend/build`, then `make backend/test-down` (`backend/CLAUDE.md`, "The shared
  image", "Two stacks").
- npm runs in `cablan-backend-dev` as the host user, so files stay owned by the host user (lesson of 2026-12-28).
- Start from current `main`: if the body-parser task landed first, its lock change must be kept.
- No business rule changes: no Gherkin.

## Approaches

1. **`npm update @nestjs/platform-express --package-lock-only`** (chosen). It stays inside `^11.0.1`, moves the package
   that pins `multer`, and with it `multer` and any of that package's own exact pins. `package.json` stays as it is.
2. **`npm audit fix`.** It would reach the same `platform-express`, but also move every other fixable package in the
   backend tree, `body-parser` included, in one diff that can't be reviewed line by line. Rejected.
3. **An `overrides` entry forcing `multer` under the current `platform-express`.** It works whatever Nest ships, but
   runs Nest's multer glue against a version Nest didn't release it with, and leaves a pin to remove later. Kept
   only as the fallback below.

## Technical decisions

- **Approach 1.** Nest releases `platform-express` with the `multer` it tested; the newest 11.x answers the report's
  "take the newest version".
- **Fallback, only if the newest 11.x still leaves a `multer` advisory in `npm audit`:** add
  `"overrides": { "multer": "<newest 2.x>" }` to `backend/package.json`, with a comment in the commit body naming
  the advisory left and the version. The task's report says which path was taken.
- **Pin the upload behaviour we rely on, in a new HTTP spec, `backend/src/file-upload.spec.ts`**, beside
  `configure-app.spec.ts`. No backend spec exercises a multipart upload today; only the acceptance suite does. It
  builds a tiny controller with the same `FileInterceptor('file', { limits: UPLOAD_LIMITS })` the two import
  controllers use and pins: a file's bytes arrive whole, a file over 5 MB is a 413, a request without a file
  reaches the handler with `undefined`, and field names that carry the attack are a 400 and leave the app answering.
- **Limits on field names** (added while building). The fixed `multer` closes two of the advisories only when a limit
  is set, and its defaults are `Infinity`: `fieldArrayIndexLimit` (GHSA-535w-7cp7-47q4) and `fieldNestingDepth`
  (GHSA-72gw-mp4g-v24j). `npm audit` looks only at the version, so it comes out clean either way. Measured on 2.5.0
  without them: the fields `a[99999999]` and `a[b]` in one small request block the process for 4.8 seconds. The three
  upload routes read no form field but the file, so both limits are 0 there, in one constant that they share, and a
  bracketed field name is a 400. The spec sends that pair of fields, since the index alone costs nothing.
- **npm in the image as the host user, `--package-lock-only`**, as in the body-parser task.
- **Full acceptance run**: a lock change is shared code for `make acceptance-scope`.
- **No maintenance dismissal**: the next report's audit drops the finding by itself.

## Decided by the technical person

- The order of this report's security fixes: body-parser first, this task second, then the dev server on loopback,
  the Angular 22 upgrade last. For this task: a fixed `multer`, through a newer `@nestjs/platform-express`, which pins
  `multer` exactly, or `npm audit fix`. This design takes the first, and keeps `overrides` as the fallback, for the
  reasons under Approaches.

## Left to the builder

- Whatever other exact pins the newer `platform-express` moves (`express`, `cors`, `path-to-regexp`) are accepted, as
  long as the checks stay green; the report lists them.
