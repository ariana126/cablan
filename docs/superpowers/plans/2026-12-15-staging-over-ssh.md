# Staging over SSH Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Run staging on `cablan-europe`, deployed by GitHub-hosted runners over SSH.

**Architecture:** The `deploy` job sends a commit SHA over SSH; the key is forced to a root-owned script that checks the SHA is on `staging` and runs `make staging/deploy`.

**Tech Stack:** GitHub Actions, OpenSSH, bash, Docker Compose, nginx + Authelia.

**Spec:** `docs/superpowers/specs/2026-12-15-staging-over-ssh-design.md`

## Global Constraints

- No job uses a self-hosted runner.
- The SSH key never gives a shell and never runs code that isn't on `staging`.
- `deploy/staging` is set only after the stack is healthy.
- No secret is printed, committed, or passed as a command-line argument.

## Review Focus

- Empty command (someone tries a shell): refused, exit 1.
- A SHA followed by another command: refused, nothing runs.
- A commit that exists only on another branch: refused before checkout.
- `make` fails: the script fails too, and the temporary registry login is still deleted.
- A commit from before this change: still reads the new env file path.

### Task 1: The deploy script

**Files:** Create `deploy/staging/remote-deploy.sh`, `deploy/staging/remote-deploy.test.sh`

**Interfaces:** Consumes `SSH_ORIGINAL_COMMAND` (40-hex SHA) and the registry password as one line on
stdin. Uses `$HOME/cablan` (clone), `$HOME/cablan-staging.env` (`REGISTRY`, `REGISTRY_USER`).

- [ ] Write the test: a temporary origin with `staging` and another branch, stubbed `docker` and
  `make`, one case per Review Focus line plus the successful deploy. Run it; it fails.
- [ ] Write the script; `bash deploy/staging/remote-deploy.test.sh` passes, and shellcheck is clean.

### Task 2: This machine

- [ ] Create `cablan-deploy` (docker group, no password), its clone and its env file (mode 600).
- [ ] Install the script as root at `/usr/local/bin/cablan-staging-deploy`; authorize the key with
  `restrict,command="/usr/local/bin/cablan-staging-deploy"`.
- [ ] Over real SSH: no command, `id`, and a SHA not on `staging` are all refused.
- [ ] Re-run the gateway's `setup.sh` with `cablan-staging:18092:18091` added; :14200 still answers,
  and :18091 redirects to the login.

### Task 3: GitHub and the repo

**Files:** Modify `.github/workflows/deploy-staging.yml`, `CLAUDE.md`, `deploy/staging/Makefile`,
`deploy/staging/compose.yml`, `deploy/staging/.env.example`; delete `.github/actionlint.yaml`

- [ ] Set the secret `STAGING_SSH_KEY` and variables `STAGING_HOST`, `STAGING_USER`,
  `STAGING_KNOWN_HOSTS`; delete the local copy of the private key.
- [ ] Rewrite the `deploy` job on `ubuntu-latest`; actionlint passes with no custom labels.
- [ ] Update the docs, commit, push `main`.

### Task 4: Cut over

- [ ] `make promote-staging`; CI, the deploy and the `deploy/staging` status are green.
- [ ] Staging answers on loopback with the default admin login, and through :18091.
- [ ] Unregister the old runner; delete the `LIVING_DOC_*` settings.
- [ ] `make promote-production` waits for the product owner.
