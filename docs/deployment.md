# Branches, environments and deploys

The repo follows a GitLab-Flow-style environment-branch model (ADR 0010, design
`docs/superpowers/specs/2026-11-07-gitlab-flow-staging-design.md`):

```
feature/wip ──PR/merge──▶ main ──ff──▶ staging ──────────────────▶ production
                          (nothing)    CI → build images → staging   gate → Hamravesh
                                       stack + living documentation   (same images)
```

**Promotion is always a fast-forward** of the *remote* tips, so a stale local branch can't be promoted, and a
plain push refuses anything else: every commit on `production` is one `staging` had. Never force-push either:
GitHub refuses it, and deleting them or `main`. Only an admin can push to `production`.

Three consequences worth knowing:

- **A docs-only promotion deploys nothing.** CI's `paths-ignore` applies on `staging` too, so a
  promotion whose net diff is only `*.md`/`.claude/**`/`docs/maintenance/**` triggers no CI, hence no
  staging deploy, hence no `deploy/staging` status — and the production gate refuses that commit. Shipping it to
  production would change nothing anyway; if it's ever needed, dispatch CI on `staging`
  (`gh workflow run ci.yml --ref staging`) to produce the run the chain needs.
- **Re-creating `staging` (or `production`) triggers nothing.** A push that creates a branch at
  the same commit as `main` has no changed files for `paths-ignore` to test, so CI doesn't
  run — seen on the first `make promote-staging`. Dispatch it on `staging`
  (`gh workflow run ci.yml --ref staging`); a green
  dispatched CI run stages the commit like a pushed one. Later promotions, being real diffs, run
  on their own.
- **`deploy-staging.yml` is read from `main`**, and so is the `living-documentation.yml` it dispatches. A `workflow_run` trigger always uses the workflow
  file on the default branch, so a change to it takes effect once it is on `main`, not when it
  reaches `staging`.

## Staging: `deploy-staging.yml` and the staging stack

`deploy-staging.yml` triggers on `workflow_run` of CI completing on `staging`, plus
`workflow_dispatch` on `staging` as the manual re-run. One rule governs both, in its first job,
**`ci-passed`**: a commit reaches staging only with a successful CI run on `staging`. A
CI-triggered run must have **succeeded** and come from a **push** or a **manual dispatch** — never
a pull request (the branch filter alone would also match a PR whose head branch is named
`staging`). A hand-dispatched run is refused unless CI already passed for the branch tip
(`gh api …/ci.yml/runs?head_sha=…&branch=staging&status=success`); a dispatch on any other ref does
nothing. Its concurrency group `deploy-staging` does not cancel-in-progress, and the deploy job has
`timeout-minutes: 20` so a stuck deploy can't hold the group for hours. Then:

- `build-backend` / `build-frontend` (GitHub-hosted) build the production images via the **same
  Make targets a developer runs locally** (`make backend/build-prod` / `make frontend/build-prod` —
  the workflow never re-implements the build), then `docker push` them to **Hamravesh's own
  container registry** as `<HAMRAVESH_REGISTRY>/<DARKUBE_*_APP_NAME>:<short-sha>`. This has to be
  Hamravesh's registry, not GHCR or any other external one — Darkube resolves an app's deployed
  image by tag from the registry that app was created against. **This is the only place images
  are built**: production later ships these exact tags.
- Each build job has **`timeout-minutes: 15`** — GitHub-hosted pushes to Hamravesh's registry have
  hung for 20+ minutes (2026-12-07, 2026-12-09). There is no fallback: when a build job fails or
  times out, `deploy` is skipped and nothing is staged; re-run it (`gh run rerun <run-id> --failed`).
  Only the backend stalls: its `npm ci` layer is far bigger than anything the frontend pushes, and it is
  uploaded on every deploy, because a fresh runner rebuilds it with a new digest. Of 45 backend pushes from
  2026-12-15 to 2026-12-31, 19 hit the limit. npm's download cache, half of that layer, is therefore kept out
  of the image. If pushes still stall, the options not yet taken, best first:
  1. **Don't upload the layer when dependencies are unchanged**: keep the Docker build cache between runs
     (GitHub Actions cache), and install packages before copying `prisma/`, with `prisma generate` in a layer
     of its own. Today `postinstall` runs it, so every migration rebuilds the big layer.
  2. **Limit each push attempt to about 5 minutes and retry.** A safety net only: healthy pushes took under
     about 5 minutes, but stalls cluster for an hour or more, so quick retries often meet the same one.
- `deploy` (GitHub-hosted too) connects to the team server over SSH as `cablan-deploy`, sending the
  full commit SHA as the command and the registry password on stdin, then sets a
  **`deploy/staging` success commit status** on the deployed SHA — the record the production gate
  reads. It never posts that status unless the stack came up healthy.
- `update-board` then moves the deploy's cards on the
  [Cablan Tasks board](https://github.com/users/ariana126/projects/7) from **Staging Freeze** to
  **Staging** (`make board-advance`, design
  `docs/superpowers/specs/2026-12-19-deploys-update-board-design.md`): every card in Staging Freeze
  whose issue a commit in the deployed SHA's history names (`#n`), unless a commit on `main` that the
  deploy lacks names it too (newer work on the issue, a later phase say, isn't live yet). A card in
  Staging Freeze that stays says why, as a warning; a card in any other column is never touched. The cablan-director
  moves cards *into* the Freeze columns when it promotes; the deploys move them out once they are
  live. The job is `continue-on-error`, so a board failure (an expired `PROJECT_BOARD_TOKEN`, say)
  never fails a deploy, and with no token it only warns. A failed deploy leaves its cards in Staging
  Freeze; a re-run that succeeds moves them.

- `request-living-documentation` then dispatches `living-documentation.yml` with the deployed SHA. That
  separate run renders the commit's CI results and sends the site to the team server with `rsync`, some
  minutes after the deploy. A failure there is that run's own: the deploy stays green and the previous
  documentation stays up; dispatch it again with the same `sha`. Its SSH user, `cablan-docs`, isn't in the
  `docker` group, and its key is forced to `rrsync -wo` into `/var/www/cablan-living-documentation`, so
  it can write there and do nothing else (design
  `docs/superpowers/specs/2026-12-22-living-documentation-after-staging-deploy-design.md`).

**No workflow uses a self-hosted runner**, and none should: the repo's workflows must not be able to
run arbitrary code on the team server. The SSH key is `restrict`ed and forced to run
`/usr/local/bin/cablan-staging-deploy`, whose source is `deploy/staging/remote-deploy.sh`. It accepts
one full SHA, refuses a commit that isn't on `origin/staging`, checks it out in its own clone
(`/home/cablan-deploy/cablan`), logs in to the registry for that deploy only, and runs
`make staging/deploy IMAGE_TAG=<short-sha>`. The installed copy is owned by root, so **editing the
script in the repo changes nothing until it is installed by hand**:

```bash
bash deploy/staging/remote-deploy.test.sh
sudo install -m 755 -o root -g root deploy/staging/remote-deploy.sh /usr/local/bin/cablan-staging-deploy
```

The job needs four values: `STAGING_SSH_KEY` (Secret, in the `staging` environment), `STAGING_HOST`,
`STAGING_USER` and `STAGING_KNOWN_HOSTS` (Variables; the last is the server's pinned SSH host key).
`living-documentation.yml` shares the host and its key, and has a Secret of its own,
`STAGING_DOCS_SSH_KEY`, in the same environment.
Design: `docs/superpowers/specs/2026-12-15-staging-over-ssh-design.md`.

The images are environment-agnostic (the backend reads its database and secrets at runtime, the
frontend's nginx reads `API_PROXY_TARGET` at start), which is what lets one tag serve both
environments.

**The stack** lives in `deploy/staging/` (root-level, cross-cutting, owned by the orchestrator):
`compose.yml` is Compose project **`cablan-staging`** — `db` (`postgres:17.9-alpine`, named volume
**`cablan-staging-db`, persistent across deploys** like production's database), `backend` and
`frontend` from the registry tags, all `restart: unless-stopped` and all with their `json-file` logs
capped at 3 × 10 MB, because Docker otherwise keeps a container's log forever. Only the frontend is published,
on **`127.0.0.1:18092`**; nginx on the host is the only way in. Each deploy's new backend image
migrates the persistent database on boot, so a migration that would break production breaks
staging first — and there is no automated reset; fix forward.

Its Makefile is reached as `make staging/<target>` (`deploy`, `ps`, `logs`, `down`). Staging is **not** in
`PROJECTS`, so `make up` and `run-guardrails` never touch it. Never add `-v` to `down`: the volume is
staging's data.

`deploy` pulls only `backend` and `frontend`, deliberately: Docker Hub has answered the team server
with 403 before (first seen 2026-11-19), so a deploy must not depend on it. `db` runs on the
`postgres:17.9-alpine` copy pulled onto the server by hand, which `up` uses without asking a
registry. **Never prune that image** (`docker system prune -a`, say) — with it gone, staging can't
start until it is restored (`docker pull` while Docker Hub answers, or `docker load`). Every stack —
dev, test, CI and staging — pins **production's Postgres version** (Hamravesh's managed 17.9, design
`docs/superpowers/specs/2026-12-07-postgres-17-design.md`): bumping production means bumping
`backend/docker-compose.yml` and `deploy/staging/compose.yml` together, pulling the new tag onto the
server by hand, and moving staging's data across with a dump and restore, since a new major version
won't open the old one's data directory.
`deploy` runs `up --wait --wait-timeout 300` before any cleanup, so a stack that doesn't become
healthy within five minutes (a backend crash-looping on a failed migration, say) fails the job with
the old images still on disk. The cleanup takes the image names from `compose config --images`; it
never sources the env file as shell, so a secret is never executed. It has no `%:` catch-all, unlike the subproject Makefiles, so a
typo'd target fails instead of silently succeeding.

The stack's configuration is read from **`/home/cablan-deploy/cablan-staging.env`** on the server
(mode 600, owner `cablan-deploy`; override with `STAGING_ENV_FILE=`) — never committed.
`deploy/staging/.env.example` lists its keys. Finance's default to off, so an env file without them still
deploys. Being 600, a person on the server runs the
`staging/*` targets with `sudo -u cablan-deploy` (or passes a readable `STAGING_ENV_FILE`).

**Server side, provisioned by hand, not by this repo.** Since 2026-12-15 the team server is
`cablan-europe`, the machine that also carries the dev stack:

- the `cablan-deploy` user, in the `docker` group (so root-equivalent) and with no password, its
  clone, its `authorized_keys`, and the installed deploy script;
- the env file above;
- the `cablan-docs` user, its write-only key and its directory (steps in
  `~/server-setup/auth-gateway/README.txt`);
- the login gateway (nginx + Authelia, `~/server-setup/auth-gateway/setup.sh`), whose `SERVICES` has
  `cablan-staging:18092:18091`: it serves 18091 over TLS behind the Authelia login, proxies to
  `127.0.0.1:18092`, and opens 18091 in ufw. Its `cablan-docs` entry serves the living documentation's
  directory on 18090 the same way, straight from nginx.

Staging is therefore at `https://<server>:18091`: Authelia first (password + TOTP), then the app's
own login.

## Production: `deploy.yml`

`deploy.yml` ships to Hamravesh's Darkube PaaS on a push to **`production`**, plus
`workflow_dispatch` on `production` as the manual re-run (a Hamravesh-side hiccup, say). Its
concurrency group `deploy-production` does **not** cancel-in-progress — a deploy that's underway
finishes rather than being cut off by the next promotion. It never builds. Its jobs:

- **`verify-staging`** — the gate. It fails unless the ref is `production` and the commit carries
  a **`deploy/staging` success status** — set by `deploy-staging.yml` only after CI passed on
  staging, both images were pushed with this SHA's tag, and the stack came up healthy. It checks a
  commit status rather than "a successful deploy-staging run for this SHA" because a
  `workflow_run`-triggered run is recorded against the default branch, so its own `head_sha` need
  not be the staged commit. A red `verify-staging` with "was never deployed to staging" means:
  promote it through staging first.
- `deploy-backend` / `deploy-frontend` use the `production` environment, which must have **no required
  reviewers**: stakeholders ship from Cablan Director, and an approval would hold their deploy. They run inside
  `hamravesh.hamdocker.ir/public/darkube-cli`
  (pinned by digest, `# v1.1` alongside as the readable version — see
  [Hamravesh's GitHub Actions doc](https://docs.hamravesh.com/darkube/ci-cd/github-actions/) if that
  tag ever needs bumping, and re-resolve the digest rather than trusting the tag to still point at
  what it did here) and call `darkube deploy --ref production --app-id … --image-tag <short-sha>`,
  which updates one already-existing app's image — it does not create the app.
  `docker-entrypoint.prod.sh` running `prisma migrate deploy` on every backend boot (see
  `backend/CLAUDE.md`) is what makes the rollout self-migrating; the workflow has no separate
  migration step.

Production has **no self-hosted fallback**: both rollouts run only on GitHub's hosted runners.
Hamravesh's API has dropped TLS handshakes from those before (`SSLEOFError …
api.console.hamravesh.ir`, ~10 min of CLI retries); when that fails a rollout, re-run the failed job
(`gh run rerun <run-id> --failed`) or dispatch `deploy.yml` on `production`.

Once both rollouts succeed, `deploy.yml`'s own `update-board` job moves the deploy's cards from
**Production Freeze** to **Production**, by the same rule as staging's and just as unable to fail the
deploy.

This needs ten configuration values that live outside this repo and are **not** committed anywhere. The
variables are repository-level: GitHub Settings → Secrets and variables → Actions. Each secret belongs in an
environment (Settings → Environments), which only the branches that deploy can use. **Never add one at
repository level**: a workflow on any branch could read it. The registry three are used
by `deploy-staging.yml` (push, and the staging pull), the Darkube ones by `deploy.yml`, the board
token by both:

| Name | Kind | Value |
|---|---|---|
| `HAMRAVESH_REGISTRY` | Variable | Hamravesh's registry address, from the container registry section of the console |
| `HAMRAVESH_REGISTRY_USER` | Variable | Registry username, same place |
| `HAMRAVESH_REGISTRY_PASSWORD` | Secret (`staging`) | Registry password, same place |
| `DARKUBE_BACKEND_APP_NAME` / `DARKUBE_BACKEND_APP_ID` | Variables | The backend's existing Darkube app name and ID |
| `DARKUBE_BACKEND_DEPLOY_TOKEN` | Secret (`production`) | That app's deploy token, from its profile page in the console |
| `DARKUBE_FRONTEND_APP_NAME` / `DARKUBE_FRONTEND_APP_ID` / `DARKUBE_FRONTEND_DEPLOY_TOKEN` | Variables / Variable / Secret (`production`) | The same three, for the frontend app |
| `PROJECT_BOARD_TOKEN` | Secret (`project-board`, which needs no approval) | A personal access token of `ariana126` that may read and write project 7 (classic `project` scope, or fine-grained Projects read & write) — GitHub's workflow token can't write to a project owned by a user account |

(Hamravesh's own sample workflows put the deploy token in a repo Variable rather than a Secret;
this repo doesn't follow that, since it's a bare credential.)

Both apps, and their `DATABASE_URL`/`JWT_SECRET`/`DEFAULT_ADMIN_USERNAME`/`DEFAULT_ADMIN_PASSWORD`
(backend) and `API_PROXY_TARGET` (frontend, pointed at the backend app's address) environment
values, are created and configured once in the Hamravesh panel — this workflow only ever updates an
existing app's image, the same way `darkube deploy` only ever updates one. Nothing here provisions
Hamravesh infrastructure; that stays a manual, one-time step outside the repo, same as the team
server's side of staging.

**Rolling production back** has no dedicated mechanism, and a dispatch always deploys the branch
tip, so roll forward: revert on `main` and promote the revert through staging.
