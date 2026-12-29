# Upgrade the backend's body-parser to 2.4.0 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Close maintenance finding `security-audit-backend-body-parser-04507116` (GHSA-27r3-jxmh-p828, denial of service without sign-in) by moving the backend's `body-parser` from 2.3.0 to 2.4.0, with no change in API behaviour.

**Architecture:** A lock-file-only update: `express` 5.2.1 asks for `body-parser ^2.2.1`, so `npm update body-parser --package-lock-only` moves just that package. `backend/src/configure-app.spec.ts` gains three cases pinning the body parsing the app relies on.

**Tech Stack:** npm, Docker image `cablan-backend-dev`, NestJS 11 on Express 5, Jest + supertest, Node's `zlib`.

**Spec:** `docs/superpowers/specs/2026-12-29-upgrade-backend-body-parser-design.md`

## Global Constraints

- Only `backend/package-lock.json` and `backend/src/configure-app.spec.ts` change in code; `backend/package.json` does not.
- The lock changes only in `body-parser`'s own entry and, if 2.4.0 requires it, its own sub-dependencies. Anything else in the diff is reverted.
- `package-lock.json` is guarded: change it only by running npm, never with Write/Edit.
- npm runs inside `cablan-backend-dev` as the host user, so the lock stays owned by the host user.
- `multer`, the frontend's `body-parser` and every other audit finding are out of scope (other tasks).
- No Gherkin, no scenario, no API contract change: `make backend/lint-swagger` must pass without regenerating anything.

## Review Focus

1. A JSON body of nearly 1 MB is still accepted, and one over 1 MB still refused: already pinned by `configure-app.spec.ts`.
2. A request with `Content-Encoding: gzip` and a valid JSON body is still read: new case in Task 1.
3. Malformed JSON still answers 400, not 500 or a hang: new case in Task 1.
4. A gzip body followed by trailing bytes gets an answer, and the app answers the next request: new case in Task 1.
5. File uploads (materials and PM plan imports, multipart) are untouched by `body-parser`; the acceptance suite's import scenarios cover them in the full run.

---

### Task 1 (backend, `backend-engineer`): pin body parsing, then update `body-parser`

**Files:**
- Modify: `backend/src/configure-app.spec.ts`
- Modify (by npm only): `backend/package-lock.json`

**Interfaces:**
- Consumes: the spec file's existing `EchoController` (`POST /api/echo`, returns `body.text.length`) and its `app`.
- Produces: nothing other tasks use.

- [ ] **Step 1: Add three cases to `describe('configureApp')` in `backend/src/configure-app.spec.ts`**

Use `gzipSync` from `node:zlib` and supertest's `.set('Content-Type', 'application/json').set('Content-Encoding', 'gzip').send(buffer)`.

```ts
it('reads a gzip-encoded JSON body', async () => {
  // body: gzipSync(JSON.stringify({ text: 'x'.repeat(10) }))
  expect(response.status).toBe(201);
  expect(response.text).toBe('10');
});

it('answers malformed JSON with 400', async () => {
  // .set('Content-Type', 'application/json').send('{"text": ')
  expect(response.status).toBe(400);
});

it('answers a gzip body with trailing bytes, and keeps answering', async () => {
  // body: Buffer.concat([gzipSync(JSON.stringify({ text: 'abc' })), Buffer.from('trailing garbage')])
  // .timeout(2_000) on the request, so a hang fails the case instead of the run
  expect(response.status).toBeLessThan(500);
  const next = await posting(3);
  expect(next.status).toBe(201);
  expect(next.text).toBe('3');
});
```

- [ ] **Step 2: Run the spec on 2.3.0, before the update**

Run: `make backend/sh`, then `npx jest src/configure-app.spec.ts` (start the dev stack with `make backend/up` first if it isn't running).
Expected: the first two new cases and the two existing ones PASS: they describe today's behaviour. If malformed JSON isn't 400 today, pin today's status instead and say so in the report. The trailing-bytes case may FAIL or PASS; write down which in the report.

- [ ] **Step 3: Update the lock file**

Run from `backend/`:
`docker run --rm -u "$(id -u):$(id -g)" -e HOME=/tmp -v "$PWD":/app -w /app cablan-backend-dev npm update body-parser --package-lock-only`
If the registry times out (`ETIMEDOUT`), add `--network host` (`backend/CLAUDE.md`, "The shared image").
Expected: exit 0.

- [ ] **Step 4: Check the diff**

Run: `git diff --stat` and `git diff backend/package-lock.json`.
Expected: only `backend/package-lock.json` (besides the spec) changed; `node_modules/body-parser` shows `"version": "2.4.0"` (or a later 2.x) with new `resolved` and `integrity`; no other top-level package entry changed except `body-parser`'s own sub-dependencies. `ls -l backend/package-lock.json` shows the host user as owner.

- [ ] **Step 5: Rebuild the shared image and confirm the version and the audit**

Run: `make backend/build`, then `make backend/down` and `make backend/up` so the dev stack takes the new `node_modules`, then `make backend/test-down`.
Run: `make backend/sh`, then `npm ls body-parser` and `npm audit --omit=dev`.
Expected: `npm ls` shows `body-parser@2.4.0` (deduped) under `express@5.2.1` and nowhere 2.3.0. `npm audit` no longer lists GHSA-27r3-jxmh-p828; `multer` still appears, which is expected.

- [ ] **Step 6: Run the spec again**

Run: `make backend/sh`, then `npx jest src/configure-app.spec.ts`.
Expected: all five cases PASS.

- [ ] **Step 7: The backend's light checks**

Run: `make backend/lint`, `make backend/format`, `make backend/lint-architecture`, `make backend/lint-swagger`, `make backend/run-unit-tests`.
Expected: all pass; `lint-swagger` reports no difference in the committed OpenAPI spec.

- [ ] **Step 8: Commit**

```bash
git add -- backend/package-lock.json backend/src/configure-app.spec.ts
git commit -m "fix(backend): body-parser 2.4.0 against GHSA-27r3-jxmh-p828" -- backend/package-lock.json backend/src/configure-app.spec.ts
```

Commit body: the finding id, the before/after versions, and whether the trailing-bytes case failed on 2.3.0 (Step 2).

---

### Finishing (main session)

- [ ] **Whole-branch review**, with the reviewer told to read the root and `backend/` `CLAUDE.md` files. Check against the Global Constraints: the lock diff touches nothing outside `body-parser`'s subtree.
- [ ] **Definition of done.** Run `make acceptance-scope` for the branch. A lock-file change is expected to give `all`: then run `make run-guardrails`, or, where `CABLAN_HEAVY_CHECKS_IN_CI` is set, dispatch `ci.yml` on the wip branch (full run, no `paths`). Never report done over a red check.
- [ ] **CLAUDE.md files:** none expected to change. Say "none needed" in the run record if so.
- [ ] **Run record** as the root `CLAUDE.md` says ("Every feature built from a plan leaves a run record"): `make run-record PLAN=docs/superpowers/plans/2026-12-29-upgrade-backend-body-parser.md BRANCH="<branches>"` before the workspace is deleted, and again after the green run with lessons, then `make run-index`.
- [ ] **Land on `main`**: `docs(upgrade-backend-body-parser): design and plan` (unless already there), the `fix(backend): …` commit, and `docs(upgrade-backend-body-parser): run record`. Don't promote to staging or production in this task; the final report says the fix is ready to promote, because the maintenance report ranks it first.
