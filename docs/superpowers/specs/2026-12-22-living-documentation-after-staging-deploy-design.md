# Living documentation published after each staging deploy

Status: approved 2026-12-22. Its workflow part was replaced by
`2026-12-23-living-documentation-workflow-design.md`; the server side stands.

## Why

The team should be able to read what staging currently does in a browser, without downloading a CI
artifact. This existed until 2026-12-15 (`7638c12`) and was removed only because its server was being
shut down.

## Goals

- After every successful staging deploy, the living documentation of **that commit** is served at
  `https://<server>:18090`, behind the same Authelia login (password + TOTP) as staging.
- Publishing can never fail a staging deploy, nor hold back its `deploy/staging` status.
- A failed publish leaves the previous documentation in place.

## Non-goals

- Re-running the acceptance suite. The CI run that gates the deploy already rendered the site.
- Keeping older versions, or publishing for `main`, `wip/*` or production.
- A self-hosted runner. Every job stays on GitHub-hosted runners.

## Approaches

1. **GitHub-hosted job sends the CI artifact over SSH with its own write-only key (chosen).** One more
   user and key to provision, but the key can do nothing except write files in one directory.
2. **Reuse the staging deploy key.** Nothing new to provision, but uploaded content would be handled by
   `cablan-deploy`, which is in the `docker` group and so root-equivalent.
3. **The server fetches the artifact.** No inbound key, but a GitHub token would have to live on the server.

## Design

**Workflow.** `deploy-staging.yml` gets a job `publish-living-documentation`, `needs: [ci-passed, deploy]`,
`continue-on-error: true`, with a timeout. It finds the successful `ci.yml` run on `staging` for the
deployed SHA (the same lookup `ci-passed` uses, so it works for CI-triggered and hand-dispatched
deploys), downloads that run's `living-documentation` artifact, stops if there is no `index.html`, and
sends the site with `rsync -z --checksum --delete-delay --delay-updates` (by content: a same-size file with the same timestamp must still update; compressed: ~570 MB of site is ~22 MB sent). The host key is pinned.

**Access.** A `cablan-docs` user on the server, with no password and no `docker` group. Its one key is
`restrict`ed and forced to `rrsync -wo` into the documentation directory, so it can't open a shell, read,
or write anywhere else. The private key is a new repository secret; the host and pinned host key reuse
`STAGING_HOST` and `STAGING_KNOWN_HOSTS`.

**Serving.** The host's nginx serves the directory directly; there is no container. `setup.sh` in
`~/server-setup/auth-gateway` learns a `SERVICES` entry whose backend is an absolute path instead of a
port: same TLS, `auth_request` and redirect to the portal, with `root` in place of `proxy_pass`. ufw opens
18090 as for every other service.

**Provisioned by hand**, like the rest of the server side: the user, directory, key and gateway entry.
Re-running `setup.sh` restarts Authelia and nginx (a brief interruption, and probably a fresh login).

## Checks

- A logged-out request to `:18090` redirects to the Authelia portal and returns no documentation.
- The key is refused a shell, a read, and a write outside the directory.
- The other gateway services still answer as before.
- After a real staging deploy, the served documentation is that commit's.

## Documentation

Root `CLAUDE.md` (the staging section, and the line saying nothing publishes the artifact) and `README.md`.
