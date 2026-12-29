# Publish the frontend dev server on loopback only

Plan: [2026-12-29-dev-server-loopback-only](../plans/2026-12-29-dev-server-loopback-only.md).
Source: the [maintenance report of 29 December 2026](../../maintenance/reports/2026-12-29.md), finding
`security-audit-frontend-vite-a8bcbe33` (vite: "Network-exposed development server permits remote code execution",
GHSA-p4f5-76q4-ffq7, and five more).

## Intent

The dev stacks of the frontend run on the team server `cablan-europe` (`docs/deployment.md`, "Server side"). The
container runs `ng serve --host 0.0.0.0` (`frontend/Dockerfile`), which is needed inside a container, and
`frontend/docker-compose.yml` publishes it as `'${APP_PORT:-4200}:4200'`, which binds the host port on **every**
interface. Docker writes its own iptables rules for published ports, ahead of ufw, so the dev server (4200), the test
server (4201) and any worktree stack's port are probably reachable straight from the internet, past the
nginx + Authelia gateway that is meant to be the only way in. The vite advisories are about exactly that: a dev server
reachable over the network.

What the stakeholder agreed: this version opens only from inside the server itself and through the protected
gateway; nothing changes for developers or the automated tests. Checked by: from outside the server it doesn't open
without the gateway; through the gateway it opens as before; the automated tests run as before.

This task does not close the finding itself: the Angular 22 upgrade (task `upgrade-angular-22`) does. It closes the
route by which the finding, and any later dev-server advisory, could be reached.

## Goals

- Every frontend stack started from `frontend/docker-compose.yml` (dev, test through `docker-compose.test.yml`, and
  worktree stacks with their own `APP_PORT`) publishes its port on `127.0.0.1` only.
- Through the gateway, the dev server works as before; the acceptance suite, `make lint-accessibility` and the
  frontend's checks are unaffected.

## Non-goals

- The Angular 22 upgrade and the vite finding itself.
- The backend's published ports (3000/3001, Postgres 5432/5433, Prisma Studio). They have the same exposure, but the
  frontend container reaches the backend through `host.docker.internal` (the Docker bridge's gateway address,
  `frontend/proxy.conf.mjs`), which a loopback binding would break; that needs its own design. The final report of
  this task names it as a follow-up for the technical person.
- Changing the gateway (`~/server-setup/auth-gateway`, provisioned by hand outside this repo).
- The production and staging images: production is nginx serving a static build, and staging already publishes on
  `127.0.0.1:18092` (`deploy/staging/compose.yml`).

## Anti-goals

- Breaking access through the gateway. If the gateway does not reach the dev server through `127.0.0.1`, this change
  would cut developers off; the plan checks this first and stops if so.
- A configurable bind address that defaults to all interfaces, or that makes re-exposing the server a one-word change
  in `.env`.

## Constraints

- The container keeps listening on `0.0.0.0` inside its own network namespace (`--host 0.0.0.0`): only the host side of
  the port mapping changes.
- The acceptance suite runs with `network_mode: host` (`acceptance-tests/docker-compose.yml`) and reaches
  `http://localhost:4201`; the a11y audit shares the app's network namespace (`network_mode: service:app`) and uses
  `localhost:4200` inside it. Both keep working with a loopback binding, on this machine and in GitHub Actions.
- `frontend/` files are the `frontend-engineer`'s (root `CLAUDE.md`, "Orchestration and delegation").

## Approaches

1. **Bind the published port to loopback in Compose: `'127.0.0.1:${APP_PORT:-4200}:4200'`** (chosen). One line, in
   the one file every frontend stack uses; the same pattern staging uses. Developers on the server and the gateway
   reach it as before; nobody else does.
2. **Firewall rules in Docker's `DOCKER-USER` chain on the server.** Covers every container at once, but lives outside
   the repo, is lost or drifts when the server is rebuilt, and is a server change nobody can review here. Rejected
   for this task; a candidate for the backend follow-up.
3. **Stop publishing the port, and have the gateway join the Compose network.** Removes the host port entirely, but
   the gateway is provisioned by hand and serves other panels; coupling it to every worktree stack is far more work
   for the same result. Rejected.

## Technical decisions

- **Approach 1, with a fixed `127.0.0.1`**, not a variable: the server is always meant to be reached through the
  gateway, and a variable would make the exposure easy to bring back.
- **A comment beside the port in `frontend/docker-compose.yml`** says why: Docker-published ports bypass ufw, and the
  gateway proxies to loopback. That is the one fact a later session can't learn elsewhere; no `CLAUDE.md` changes.
- **Verify before and after on the server**: the port answers on the server's own network address before, and is
  refused there after, while `http://localhost:<port>` still answers. Plus the gateway's configuration is read to
  confirm it proxies the dev server through `127.0.0.1`.
- **Full CI run**: the file is shared by the test stack the acceptance suite drives.

## Decided by the technical person

- The dev stack publishes the frontend dev server on `127.0.0.1` only, in `frontend/docker-compose.yml`, because
  Docker-published ports bypass ufw and the dev server on `cablan-europe` must be reachable only through the
  nginx + Authelia gateway, which proxies to loopback as staging does. It is kept as well as the Angular 22 upgrade
  because it also closes the exposure for future dev-server advisories, and costs one line. Order: third, after the
  body-parser and multer tasks, before the Angular upgrade.

## Left to the builder

- Nothing beyond the plan. If the gateway turns out not to proxy the dev server through `127.0.0.1`, or the dev server
  has no gateway entry at all, the builder stops before landing and reports what it found; it does not change the
  gateway.
