# Publish the frontend dev server on loopback only Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every frontend stack started from `frontend/docker-compose.yml` publishes its port on `127.0.0.1` only, so on the team server the dev server is reachable only through the nginx + Authelia gateway.

**Architecture:** One line in `frontend/docker-compose.yml`: `'${APP_PORT:-4200}:4200'` becomes `'127.0.0.1:${APP_PORT:-4200}:4200'`, with a comment saying why. The container still listens on `0.0.0.0` inside its own namespace. A throwaway stack on its own port proves the change before and after.

**Tech Stack:** Docker Compose, GNU Make, nginx + Authelia gateway (outside the repo).

**Spec:** `docs/superpowers/specs/2026-12-29-dev-server-loopback-only-design.md`

## Global Constraints

- Only `frontend/docker-compose.yml` changes. `frontend/Dockerfile` (`--host 0.0.0.0`) stays as it is.
- The bind address is the fixed literal `127.0.0.1`, not a variable.
- The backend's ports, the gateway (`~/server-setup/auth-gateway`), staging and production are out of scope.
- If the gateway doesn't proxy the dev server through `127.0.0.1`, stop before landing and report; never change the gateway.
- Never stop or recreate another session's stack: the checks use a throwaway Compose project with its own port.

## Review Focus

1. Gateway users: the gateway still reaches the dev server, which holds only if it proxies to `127.0.0.1:4200`. Checked in Step 0, before any change.
2. The acceptance suite (`network_mode: host`, `http://localhost:4201`) still drives the test stack: full CI run in Finishing.
3. `make lint-accessibility` (a11y container in the app's namespace, `localhost:4200`) still reaches the server: Task 1, Step 5.
4. A worktree stack with its own `APP_PORT` is bound to loopback as well: the throwaway stack in Task 1 is one.
5. A developer on the server still opens `http://localhost:<port>`: Task 1, Step 4.

---

### Step 0 (main session, before dispatching): confirm the gateway proxies through loopback

- [ ] Read the gateway's configuration on the team server: `grep -rn "4200\|SERVICES" ~/server-setup/auth-gateway/` and the nginx site it generates (`grep -rn "proxy_pass" /etc/nginx/sites-enabled/ /etc/nginx/conf.d/ 2>/dev/null`).
  Expected: the dev server's entry proxies to `http://127.0.0.1:4200` (in `SERVICES`, the form `name:4200:<public port>`, as staging's `cablan-staging:18092:18091`).
  If the entry proxies anywhere else, or there is none, or the files can't be read: stop, and report what you found to the technical person. Don't go on with Task 1.

### Task 1 (frontend, `frontend-engineer`): bind the published port to loopback

**Files:**
- Modify: `frontend/docker-compose.yml` (the `ports:` entry of service `app`)

**Interfaces:**
- Consumes: nothing.
- Produces: nothing other tasks use.

- [ ] **Step 1: Prove the exposure before the change**

Run `make frontend/setup` (creates `.env` if missing). From `frontend/`, start a throwaway stack (dev server only):
`APP_PORT=4290 docker compose -p cablan-frontend-loopback up --build -d --wait app`
Then: `curl -s -o /dev/null -w '%{http_code}\n' --max-time 5 "http://$(hostname -I | awk '{print $1}'):4290/"`
Expected: `200`. The server answers on the machine's network address, which is the exposure. Run `docker compose -p cablan-frontend-loopback down -v` afterwards.

- [ ] **Step 2: Change the port mapping**

In `frontend/docker-compose.yml`, `ports:` of `app` becomes `'127.0.0.1:${APP_PORT:-4200}:4200'`. Add a comment above it saying that Docker-published ports bypass ufw, so the port is bound to loopback, and that on the team server the nginx + Authelia gateway, which proxies to `127.0.0.1`, is the only way in.

- [ ] **Step 3: Prove the exposure is gone**

Start the same throwaway stack as in Step 1, then run the same `curl` on the machine's network address.
Expected: `000` (connection refused). `docker ps --filter name=cablan-frontend-loopback --format '{{.Ports}}'` shows `127.0.0.1:4290->4200/tcp`.

- [ ] **Step 4: Loopback still serves**

Run: `curl -s -o /dev/null -w '%{http_code}\n' --max-time 5 http://localhost:4290/`
Expected: `200`. Then `docker compose -p cablan-frontend-loopback down -v`.

- [ ] **Step 5: The frontend's checks**

Run: `make frontend/lint`, `make frontend/format`, and, unless `CABLAN_HEAVY_CHECKS_IN_CI` is set, `make frontend/lint-accessibility` followed by `make frontend/down`.
Expected: all pass. `lint-accessibility` proves that the a11y container still reaches the server through the shared namespace. Where it refuses because of `CABLAN_HEAVY_CHECKS_IN_CI`, say so; CI covers it in Finishing.

- [ ] **Step 6: Commit**

```bash
git add -- frontend/docker-compose.yml
git commit -m "fix(frontend): publish the dev server on loopback only" -- frontend/docker-compose.yml
```

Commit body: the finding `security-audit-frontend-vite-a8bcbe33` (this closes the route to it, not the finding), and the before/after results of Steps 1 and 3.

---

### Finishing (main session)

- [ ] **Whole-branch review**, the reviewer told to read the root and `frontend/` `CLAUDE.md` files: one line and its comment, nothing else changed.
- [ ] **Definition of done.** Run `make acceptance-scope`. If the floor is `all`, or you're in doubt (the file defines the test stack the suite drives), run `make run-guardrails`, or dispatch `ci.yml` on the wip branch where `CABLAN_HEAVY_CHECKS_IN_CI` is set. Never report done over a red check.
- [ ] **CLAUDE.md files:** none needed; the comment in the compose file carries the reason. Say so in the run record.
- [ ] **Run record**: `make run-record PLAN=docs/superpowers/plans/2026-12-29-dev-server-loopback-only.md BRANCH="<branches>"` before the workspace is deleted, again after the green run with the lessons, then `make run-index`.
- [ ] **Land on `main`**: `docs(dev-server-loopback-only): design and plan` (unless already there), the `fix(frontend): …` commit, `docs(dev-server-loopback-only): run record`.
- [ ] **After landing, tell the technical person in the final report:** the running dev and test stacks keep their old binding until they are next started with `make frontend/up` (or `down` then `up`), and the backend's ports (3000/3001, 5432/5433, Studio) are still published on every interface, which is a follow-up of its own (see the spec's Non-goals).
