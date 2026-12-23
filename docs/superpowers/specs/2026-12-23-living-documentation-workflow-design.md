# Living documentation in a workflow of its own

Status: approved 2026-12-23. Replaces the workflow part of
`2026-12-22-living-documentation-after-staging-deploy-design.md` and the render job of
`2026-12-21-sharded-acceptance-ci-design.md`; the server side of the former stands.

## Why

- `Deploy staging` starts when the whole CI run ends, and rendering is its last job: 4m45s of a 20m33s
  run, after the acceptance verdict was already in.
- A failed checkout or upload in the render job fails CI, and so blocks staging.
- Publishing took between 23 s and 8 min, holding the `deploy-staging` concurrency group, and its
  `continue-on-error` hides a failure in a green deploy.

## Goals

- CI and staging deploys neither wait for the documentation nor fail because of it.
- After each staging deploy, that commit's documentation is published as before.
- A documentation failure shows as its own red run; the previous documentation stays up.

## Non-goals

- Rendering failed or `wip/*` runs automatically. It is done on request.
- Any change to the server, its key, or the Make targets. Re-running the suite.

## Approaches

1. **A dispatched workflow, `living-documentation.yml` (chosen).** The deploy passes it the exact SHA. The
   dispatching job needs `actions: write`.
2. **Trigger it with `workflow_run` on `Deploy staging`.** No extra permission, but such a run is recorded
   against `main`, so the deployed SHA would have to be guessed.
3. **`continue-on-error` on the current render job.** One line, but CI still takes as long.

## Design

- **`ci.yml`:** no render job. Each shard's `acceptance-results-<n>` is kept 7 days, not 1.
- **`living-documentation.yml`**, `workflow_dispatch` only, takes exactly one input:
  - `sha`: a full commit SHA with a successful `deploy/staging` status. Finds its successful `ci.yml` run on
    `staging`, renders and publishes.
  - `run-id`: any `CI` or `CI (scoped)` run, whatever its result. Renders, never publishes.
  - Jobs `resolve` → `render` (uploads the `living-documentation` artifact) → `publish` (only for `sha`).
    Only `publish` sees the SSH key; `render` runs the commit's code and has no secret.
  - Publishing runs share one concurrency group, never cancelled midway, so an older commit can't overwrite
    a newer one. Each render-only run has its own group.
- **`deploy-staging.yml`:** `request-living-documentation` replaces the publish job. It dispatches the
  workflow on `main` with the deployed SHA, is `continue-on-error`, and alone has `actions: write`.
- **Diagnosing a failed run:** the raw results hold each scenario's steps and HTTP exchanges as JSON and a
  PNG per failed UI step.

## Limits

- GitHub dispatches only a workflow that exists on `main`, so it is first tested after landing.
- Seven days after a CI run its documentation can't be rendered without running CI again.
