# Living Documentation Workflow Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Render and publish the living documentation in its own workflow, outside CI and the staging deploy.

**Architecture:** CI keeps only the shards' raw results. `living-documentation.yml` renders them on dispatch, and publishes when given a deployed SHA. `deploy-staging.yml` dispatches it.

**Tech Stack:** GitHub Actions, `gh`, Make, rsync over SSH.

**Spec:** `docs/superpowers/specs/2026-12-23-living-documentation-workflow-design.md`

## Global Constraints

- GitHub-hosted runners only; `render` never sees a secret.
- Raw results are kept 7 days. Exactly one of `sha` and `run-id`.
- Execution: inline, by the orchestrator (root files only). The owner approved landing before testing.

## Review Focus

- Both inputs or neither: refused. A SHA never deployed to staging: refused.
- A run with no results (expired, or acceptance skipped): fails saying so, publishes nothing.
- A run ID of another workflow: refused.
- A failed CI run: still renders.

### Task 1: The workflows

**Files:** Create `.github/workflows/living-documentation.yml`; modify `.github/workflows/ci.yml`, `.github/workflows/deploy-staging.yml`.

- [ ] Write `living-documentation.yml`: jobs `resolve` (outputs `run`, `sha`), `render`, `publish`.
- [ ] `ci.yml`: delete the `living-documentation` job; `retention-days: 7`.
- [ ] `deploy-staging.yml`: replace `publish-living-documentation` with `request-living-documentation`.
- [ ] Run `actionlint` on the three files. Expected: no new error.

### Task 2: The documentation

**Files:** Modify `CLAUDE.md`, `README.md`, `.claude/commands/develop-feature.md`, `CLAUDE.local.md` (uncommitted).

- [ ] Describe the new flow; point failure diagnosis at `acceptance-results-*`, rendering on request.
- [ ] `grep -n "publish-living-documentation\|Render living documentation" CLAUDE.md` finds nothing.

### Task 3: Land and test

- [ ] Commit, push to `main`.
- [ ] Dispatch with no input, with an undeployed SHA, and with a `Deploy staging` run ID. Expected: each fails in `resolve` with its message.
- [ ] Dispatch with a failed CI run's ID. Expected: green, artifact has `index.html`, `publish` skipped.
- [ ] Dispatch with the SHA now on staging. Expected: green, and the server's files are that render's.
- [ ] Dispatch CI on a `wip/*` branch at the same commit. Expected: green, with no render job.
- [ ] After the next staging deploy: it dispatched the workflow, which published that SHA.
