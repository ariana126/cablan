# Upgrade the backend's multer to a fixed version Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close maintenance finding `security-audit-backend-multer-8fb587cb` (GHSA-535w-7cp7-47q4 and five more) by moving the backend to the newest 11.x `@nestjs/platform-express` and the fixed `multer` it pins, with uploads behaving as today.

**Architecture:** `@nestjs/platform-express` 11.1.28 pins `multer` 2.2.0 exactly, so the update goes through it: `npm update @nestjs/platform-express --package-lock-only`. An `overrides` entry for `multer` is the fallback only if `npm audit` still lists a `multer` advisory afterwards. A new HTTP spec pins the upload behaviour the two import controllers rely on.

**Tech Stack:** npm, Docker image `cablan-backend-dev`, NestJS 11 (`FileInterceptor`), multer, Jest + supertest.

**Spec:** `docs/superpowers/specs/2026-12-29-upgrade-backend-multer-design.md`

## Global Constraints

- Code changes: `backend/package-lock.json` (by npm only), the new `backend/src/file-upload.spec.ts`, and `backend/package.json` **only** if the fallback `overrides` is needed.
- The lock moves only `@nestjs/platform-express` and its own subtree (`multer`, and its exact pins `express`, `cors`, `path-to-regexp` if they move). Anything else is reverted.
- `package-lock.json` is guarded: change it only by running npm, never with Write/Edit.
- npm runs inside `cablan-backend-dev` as the host user.
- Start from current `main`; keep any `body-parser` change already there.
- No change to either import controller; `make backend/lint-swagger` must pass without regenerating anything. No Gherkin.

## Review Focus

1. A file under 5 MB reaches the controller with all its bytes: new case in Task 1.
2. A file over 5 MB is refused with 413, as both controllers document: new case in Task 1.
3. A request without a file reaches the handler with `undefined`, so the controllers' "missing file" problem still shows: new case in Task 1.
4. A multipart field name with a huge array index gets an answer below 500, and the app keeps answering: new case in Task 1.
5. Role checks still run before the upload is read: unchanged code, covered by `src/route-roles.spec.ts` and the acceptance scenarios "تلاش کاربر بدون دسترسی برای بارگذاری …" in both import features.

---

### Task 1 (backend, `backend-engineer`): pin upload behaviour, then update `@nestjs/platform-express`

**Files:**
- Create: `backend/src/file-upload.spec.ts`
- Modify (by npm only): `backend/package-lock.json`
- Modify only for the fallback: `backend/package.json`

**Interfaces:**
- Consumes: `configureApp(app)` from `backend/src/configure-app.ts`; the pattern of `backend/src/configure-app.spec.ts` (a test-only controller, `Test.createTestingModule`, `configureApp`, `app.init()`).
- Produces: nothing other tasks use.

- [ ] **Step 1: Write `backend/src/file-upload.spec.ts`**

A test-only `UploadController` at `@Controller('upload')` with one `@Post()` route,
`@UseInterceptors(FileInterceptor('file', { limits: { fileSize: 5 * 1024 * 1024 } }))`, returning
`{ received: file ? file.buffer.length : null }` from `@UploadedFile() file: { buffer: Buffer } | undefined`.
Build the app as `configure-app.spec.ts` does. Cases, with supertest's `.attach('file', buffer, 'plan.xlsx')` and `.field(...)`:

```ts
describe('file upload', () => {
  it('hands the whole file to the handler', async () => {
    // attach Buffer.alloc(1_000, 1)
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ received: 1_000 });
  });

  it('refuses a file over 5 MB with 413', async () => {
    // attach Buffer.alloc(5 * 1024 * 1024 + 1)
    expect(response.status).toBe(413);
  });

  it('hands undefined to the handler when no file is sent', async () => {
    // .field('note', 'x') and no attach
    expect(response.status).toBe(201);
    expect(response.body).toEqual({ received: null });
  });

  it('answers a field name with a huge array index, and keeps answering', async () => {
    // .field('a[999999999]', 'x').attach('file', Buffer.alloc(10), 'plan.xlsx'), with .timeout(2_000)
    expect(response.status).toBeLessThan(500);
    const next = /* the first case's request again */;
    expect(next.status).toBe(201);
  });
});
```

- [ ] **Step 2: Run it on multer 2.2.0, before the update**

Run: `make backend/up` if the dev stack isn't running, then `make backend/sh` and `npx jest src/file-upload.spec.ts`.
Expected: the first three cases PASS (today's behaviour). If the 413 or the `undefined` case doesn't match today, pin today's behaviour and say so in the report. The huge-index case may PASS or FAIL; write down which.

- [ ] **Step 3: Update the lock file**

Run from `backend/`:
`docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app cablan-backend-dev npm update @nestjs/platform-express --package-lock-only`
Add `--network host` if the registry times out (`backend/CLAUDE.md`, "The shared image").
Expected: exit 0; `git diff backend/package-lock.json` shows a newer `@nestjs/platform-express` and a newer `multer`; nothing outside that subtree moved; `ls -l backend/package-lock.json` shows the host user.

- [ ] **Step 4: Rebuild and audit**

Run: `make backend/build`, `make backend/down`, `make backend/up`, `make backend/test-down`.
Run: `make backend/sh`, then `npm ls multer @nestjs/platform-express` and `npm audit --omit=dev`.
Expected: one `multer` version, the one the new `platform-express` pins; `npm audit` lists no `multer` advisory.
**Only if a `multer` advisory remains:** add `"overrides": { "multer": "<newest 2.x from npm view multer version>" }` to `backend/package.json`, run `npm install --package-lock-only` the same way as Step 3, repeat this step, and name the advisory and version in the report and the commit body.

- [ ] **Step 5: Run the new spec again**

Run: `make backend/sh`, then `npx jest src/file-upload.spec.ts`.
Expected: all four cases PASS.

- [ ] **Step 6: The backend's light checks**

Run: `make backend/lint`, `make backend/format`, `make backend/lint-architecture`, `make backend/lint-swagger`, `make backend/run-unit-tests`.
Expected: all pass; `lint-swagger` finds the committed OpenAPI spec unchanged.

- [ ] **Step 7: Commit**

```bash
git add -- backend/package-lock.json backend/src/file-upload.spec.ts
git commit -m "fix(backend): multer <new version> through @nestjs/platform-express <new version>" -- backend/package-lock.json backend/src/file-upload.spec.ts
```

Add `backend/package.json` to both lists only if Step 4's fallback was used. Commit body: the finding id, the before/after versions of both packages, any other pin that moved, whether the fallback was used, and whether the huge-index case failed on 2.2.0.

---

### Finishing (main session)

- [ ] **Whole-branch review**, the reviewer told to read the root and `backend/` `CLAUDE.md` files; check the lock diff against the Global Constraints.
- [ ] **Definition of done.** `make acceptance-scope` is expected to print `all` for a lock change: run `make run-guardrails`, or, where `CABLAN_HEAVY_CHECKS_IN_CI` is set, dispatch `ci.yml` on the wip branch (full, no `paths`). The import scenarios in `specs/bom-registration/importing-materials.feature` and `specs/maintenance-management/importing-pm-plans.feature` must be green. Never report done over a red check.
- [ ] **CLAUDE.md files:** none expected to change; say "none needed" in the run record if so.
- [ ] **Run record**: `make run-record PLAN=docs/superpowers/plans/2026-12-29-upgrade-backend-multer.md BRANCH="<branches>"` before the workspace is deleted, again after the green run with the lessons, then `make run-index` (root `CLAUDE.md`).
- [ ] **Land on `main`**: `docs(upgrade-backend-multer): design and plan` (unless already there), the `fix(backend): …` commit, `docs(upgrade-backend-multer): run record`. No promotion in this task.
