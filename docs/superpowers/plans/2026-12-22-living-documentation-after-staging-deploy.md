# Living Documentation After Staging Deploy: Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Every successful staging deploy publishes that commit's living documentation at `https://<server>:18090`, behind Authelia.

**Architecture:** A GitHub-hosted job in `deploy-staging.yml` downloads the site the gating CI run already rendered and `rsync`s it to the team server with a write-only key. The server's nginx serves the directory directly, behind the existing Authelia `auth_request`.

**Tech Stack:** GitHub Actions, `gh`, rsync/`rrsync`, OpenSSH forced commands, nginx, Authelia, bash.

**Spec:** `docs/superpowers/specs/2026-12-22-living-documentation-after-staging-deploy-design.md`

## Global Constraints

- `runs-on: ubuntu-latest` only. No self-hosted runner.
- Publishing never fails the deploy or delays its `deploy/staging` status.
- Server user `cablan-docs`; directory `/var/www/cablan-living-documentation`; public port `18090`.
- New secret `STAGING_DOCS_SSH_KEY`. Host and host key reuse `STAGING_HOST` and `STAGING_KNOWN_HOSTS`.
- Never print the private key. Delete the local copy once the secret is set.
- `~/server-setup` is a separate repo whose `auth-gateway/README.txt` already has uncommitted changes that aren't ours: keep them, and don't commit there without asking.
- Ask before committing or pushing in either repo.

## Review Focus

- CI's render failed, so there is no artifact or no `index.html`: the old documentation stays (Task 3).
- The key's holder uploads a symlink to a file outside the directory: it must not be served (Task 1).
- A returning reader's browser holds the previous publish: pages must revalidate (Task 2).
- A logged-out visitor asks for a deep file, not just `/`: still redirected (Task 2).
- Re-running `setup.sh` changes another service's configuration: the diff must be purely additive (Task 2).

---

### Task 1: The write-only upload account

**Files (server):** `/home/cablan-docs/.ssh/authorized_keys`, `/var/www/cablan-living-documentation/`

**Produces:** `cablan-docs@<host>`, whose rsync destination `:/` is the documentation directory; secret `STAGING_DOCS_SSH_KEY`.

- [ ] **Step 1: Create the user and directory.** `cablan-docs` has a home, shell `/bin/bash` (sshd needs one to run the forced command), a locked password and no extra groups. The directory is owned by `cablan-docs`, mode 755.
- [ ] **Step 2: Create an ed25519 key** in the scratchpad, comment `github-actions-staging-docs`, no passphrase. Install its public half (`.ssh` 700, file 600, owned by `cablan-docs`) as:

```
restrict,command="/usr/bin/rrsync -wo -munge /var/www/cablan-living-documentation" ssh-ed25519 …
```

`-munge` disarms uploaded symlinks.

- [ ] **Step 3: Test it over SSH to localhost.** Each must hold:
  - `rsync -rtz --checksum --delete-delay --delay-updates <dir>/ …:/` succeeds, and a file missing from the second upload is gone.
  - `ssh … id` is refused and prints no `uid=`.
  - Downloading with `rsync …:/index.html .` is refused.
  - Uploading to `…:/../escape/` creates nothing in `/var/www`.
  - Uploading a symlink to `/etc/hostname` with `rsync -rl` leaves a link that doesn't resolve to it.
  - `id -nG cablan-docs` prints only `cablan-docs`.
- [ ] **Step 4: Set the secret** with `gh secret set STAGING_DOCS_SSH_KEY < <key>`. Keep the key until Task 2's first publish, then delete it.

### Task 2: Serve the directory behind Authelia

**Files (`~/server-setup/auth-gateway`):** modify `setup.sh`, `README.txt`

**Produces:** a `SERVICES` entry `name:/absolute/path:public_port`; live port 18090.

- [ ] **Step 1: Extract the generator.** Move the config text `step_nginx` builds into a function `nginx_conf` that prints to stdout, and have `step_nginx` pipe it to `sudo tee`. No output change.
- [ ] **Step 2: Prove that.** Source `setup.sh` with the cablan-europe variables from `README.txt` and diff `nginx_conf` against `/etc/nginx/conf.d/auth-gateway.conf`. Expected: no difference. If there is one, stop and report it, because re-running would change live services.
- [ ] **Step 3: Support a path backend.** When the second field starts with `/`, `location /` keeps `auth_request`, `auth_request_set` and `error_page` unchanged, and replaces every proxy line with:

```nginx
        root <path>;
        index index.html;
        add_header Cache-Control "no-cache";
```

- [ ] **Step 4: Diff again** with `cablan-docs:/var/www/cablan-living-documentation:18090` appended to `SERVICES`. Expected: only added lines, all in the new server block.
- [ ] **Step 5: Update `README.txt`:** the path form of `SERVICES`, the entry in the cablan-europe command, and 18090 in its list of public ports.
- [ ] **Step 6: Publish the current documentation** through the Task 1 key: the `living-documentation` artifact of the CI run for the SHA of the newest successful `deploy/staging`. Then delete the local private key.
- [ ] **Step 7: Run `setup.sh`** with the full cablan-europe command plus the new entry. Its output includes the initial password: don't repeat it.
- [ ] **Step 8: Verify** with `curl --cacert /opt/auth-gateway/certs/ca.crt`, logged out:
  - `https://<host>:18090/` and `/index.html` both answer 302 to `https://<host>:19091/?rd=…`, with no documentation in the body.
  - 14200, 18091 and 14300 still answer 302 to the portal, and the portal answers 200.
  - `ufw status` lists `18090/tcp`.
  - The user logs in and sees the documentation, styled and in Persian.

### Task 3: Publish from the staging deploy

**Files:** modify `.github/workflows/deploy-staging.yml`, `CLAUDE.md`, `README.md`

**Consumes:** `cablan-docs@${{ vars.STAGING_HOST }}` and `STAGING_DOCS_SSH_KEY` from Task 1.

- [ ] **Step 1: Add the job** `publish-living-documentation`, name `Publish its living documentation`: `needs: [ci-passed, deploy]`, `runs-on: ubuntu-latest`, `continue-on-error: true`, `timeout-minutes: 10`. No checkout. Its steps:
  1. **Download.** Find the run ID with `ci-passed`'s query (`ci.yml` runs, `head_sha=$SHA&branch=staging&status=success`), taking `.workflow_runs[0].id`. Then `gh run download "$RUN" -R "$GITHUB_REPOSITORY" -n living-documentation -D site`. Fail with an `::error::` if there is no run or no `site/index.html`.
  2. **Send.** Set up the key and `known_hosts` as the `deploy` job does, then:

```bash
rsync -rtz --checksum --delete-delay --delay-updates --chmod=D755,F644 \
  -e 'ssh -i ~/.ssh/docs -o IdentitiesOnly=yes -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=20 -o ServerAliveInterval=15' \
  site/ "$TARGET:/"
```

- [ ] **Step 2: Check it.** Lint with the `rhysd/actionlint` image; expected: no new findings. Run the download step's script locally twice: with the current staging SHA (`site/index.html` exists), and with an all-zero SHA (exits non-zero before any send).
- [ ] **Step 3: Update the docs.**
  - `CLAUDE.md`: replace "That artifact is the only place…"; add the job to the staging section, the secret to its SSH values, and the user, directory and gateway entry to "Server side"; add the documentation to the branch diagram.
  - `README.md` line 36's paragraph: published behind the login on each staging deploy.
- [ ] **Step 4: Run `make format`.** Expected: pass. Show the user the commit message, and commit once they agree.

### Task 4: Prove it on a real deploy

- [ ] **Step 1: Land it on `main`**, once the user agrees to the push. A CI-triggered deploy reads the workflow from `main`; a hand-dispatched one reads it from `staging`, so it has the job only after the next promotion.
- [ ] **Step 2: On the next promotion with a code change** (the user's call; a docs-only one runs no CI), check that the job is green, `deploy/staging` was set before it ran, and `/var/www/cablan-living-documentation/index.html` matches the artifact of that commit's CI run.
