# Staging on cablan-europe, deployed over SSH

Status: approved 2026-12-15.

## Why

The old team server, which hosts staging and the only self-hosted GitHub runner, will be shut down.
`deploy.yml` ships only commits carrying a `deploy/staging` success status, so without a staging
deploy nothing can reach production. Staging moves to `cablan-europe`, and the project stops using
self-hosted runners.

## Goals and non-goals

- Every workflow job runs on GitHub-hosted runners.
- A green CI run on `staging` still deploys staging and sets `deploy/staging`, as today.
- Staging starts with an empty database; the old server's data is imported later.
- Not changing: how images are built and pushed, the production gate, `deploy.yml`, the promotion
  targets.
- Must not happen: the SSH key in GitHub giving a shell, or running code that isn't on `staging`.

## Approaches

- **A. Same setup as the old server:** a self-hosted runner here. No workflow change, but a runner
  with root-equivalent Docker access, on a public repo, beside personal credentials.
- **B. A runner with its own rootless Docker:** isolated, but more to maintain.
- **C. No runner; GitHub deploys over SSH (chosen):** nothing here for an outsider's workflow to
  target. Costs a rewritten deploy job and one SSH key in GitHub.

## Design

**On GitHub.** `deploy-staging.yml`'s `deploy` job moves to `ubuntu-latest`. It connects over SSH
with the host key pinned, sends the full commit SHA as the command and the registry password on
standard input, and sets `deploy/staging` only if the command succeeds. New settings: the secret
`STAGING_SSH_KEY` and the variables `STAGING_HOST`, `STAGING_USER`, `STAGING_KNOWN_HOSTS`.

**On this machine.** A `cablan-deploy` user, in the `docker` group, with password login disabled.
Its one authorized key is `restrict`ed and forced to run `/usr/local/bin/cablan-staging-deploy`,
which:

1. accepts exactly one 40-character SHA and refuses anything else;
2. takes a lock, so two deploys never overlap;
3. fetches the repo into its own clone and refuses a SHA that isn't on `origin/staging`;
4. checks that commit out and logs in to the registry, using a temporary Docker config it deletes;
5. runs `make staging/deploy IMAGE_TAG=<short-sha>`, which still waits for a healthy stack.

The script's source is `deploy/staging/remote-deploy.sh`. The installed copy is owned by root and
updated by hand, so a commit can't loosen its own check.

**Configuration.** `/home/cablan-deploy/cablan-staging.env` (mode 600) becomes the default
`STAGING_ENV_FILE`, and gains `REGISTRY_USER`. Passwords and the JWT secret are newly generated;
registry values come from the repo's variables and the Nosa values from this machine's dev stack.

**Address.** The login gateway's `setup.sh` is re-run with `cablan-staging:18092:18091` added to
its existing services: `https://<this server>:18091`, behind the same Authelia login. The re-run
restarts Authelia and opens 18091 in ufw. The hosting provider's firewall may need it opened too.

**Repo clean-up.** Delete `.github/actionlint.yaml` (no custom labels left) and update `CLAUDE.md`,
`deploy/staging/.env.example` and the staging Makefile's and Compose file's comments.

## Accepted limits

- Staging shares this machine's Docker, disk and memory with the dev stack.
- `cablan-deploy` is root-equivalent through Docker. The forced command and the `staging` check are
  what limit the key: whoever can push to `staging` can run code here, as before.
- If the SSH connection drops mid-deploy the job fails even if the stack comes up; re-running is safe.
- If the repo becomes private, the clone needs a read-only deploy key.

## Order of work

1. Prepare this machine: user, script, env file, gateway address. Check that the key is refused a
   shell, a malformed SHA, and a commit that isn't on `staging`.
2. Add the GitHub settings, then land the workflow change on `main`.
3. `make promote-staging`; confirm CI, the deploy, the `deploy/staging` status and a login at :18091.
4. `make promote-production`, when the product owner says so.
5. Unregister the old runner, and delete the unused `LIVING_DOC_*` settings.

If step 3 fails, production keeps running as it is; only new releases wait.

## Importing the old data, later

Needs a `pg_dump` of the old `cablan` database. Stop the backend and frontend, back up the fresh
database, restore the dump into an empty one, and start again: the backend applies any newer
migrations on boot. The accounts in the dump replace the freshly seeded admin.
