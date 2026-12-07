# Postgres 17 in dev, test, CI and staging — design

## Intent

Production's managed Postgres on Hamravesh runs **17.9**. Every other environment runs
`postgres:16-alpine`. They should run the same version as production, so that a migration or a
query that behaves differently on 17 shows up before it ships.

## Goals

- Dev, test (local and CI) and staging all run **`postgres:17.9-alpine`**. The tag is pinned to
  production's exact version, not the floating `17-alpine`, which would be 17.12 today.
- **The data is kept** in both persistent databases: dev (`cablan-backend_pgdata`) and staging
  (`cablan-staging-db`).
- The staging deploy **still never pulls the postgres image**. `make staging/deploy` keeps pulling only
  `backend` and `frontend`. The 17.9 image is pulled onto the server once, by hand, while Docker Hub
  is reachable. Deploys then don't depend on Docker Hub, which has refused this server before (403,
  2026-11-19).

## Non-goals

- Production. Its database is managed on Hamravesh and is already on 17.9.
- A reusable `make` target for upgrading. This is a one-time, by-hand procedure.
- The stale worktree under `.claude/worktrees/issue-57-*`, which has its own copy of the compose file.
- Historical plans, specs and retros that mention `16-alpine`. They describe the past.

## Anti-goals

- Losing staging or dev data, or ending up with no way back to 16.
- A staging deploy that hangs for 5 minutes because 17 found a 16 data folder.

## Approaches

1. **Dump and restore in place, keeping a backup volume (chosen).** Run `pg_dumpall` against the
   running 16. Copy the volume to `<volume>-pg16-backup`. Empty the volume, start 17.9 on it and
   restore the dump. Volume names don't change. To roll back, restore the backup volume and
   switch the tag back to `16-alpine`. Fast at this size (staging 78 MB, dev 63 MB).
2. In-place `pg_upgrade` via `tianon/postgres-upgrade`. Rejected: it relies on a third-party image,
   is fussier about the data-folder layout, and its speed only matters for large databases.
3. Restore into new volumes (`…-17`). Rejected: it renames volumes that the docs, the
   worktree teardown and the cleanup tooling refer to by name.

## Code changes

- `backend/docker-compose.yml`: `postgres:16-alpine` → `postgres:17.9-alpine`. The test stack
  (`docker-compose.test.yml`, in memory, no data) and every CI job inherit this file. Nothing else in
  CI names a Postgres image.
- `deploy/staging/compose.yml`: the same tag change.
- `deploy/staging/Makefile`: the comment on `deploy` still says Docker Hub refuses the server. Update
  it to say why the postgres image is still deliberately not pulled: deploys shouldn't depend on
  Docker Hub. Its cleanup already skips `postgres:*` images. Keep that.
- Root `CLAUDE.md`, staging section: `16-alpine` → `17.9-alpine` in both mentions, and "never prune
  that image" names the new tag. Add a line saying the version is pinned to production's.

## Data migration (by hand, on this machine — it is also the team server)

**Dev:** dump from the running 16 container (`pg_dumpall -U $POSTGRES_USER`). Stop the stack.
Copy `cablan-backend_pgdata` to `cablan-backend_pgdata-pg16-backup`, then empty the original.
`make backend/up` on the new tag, then restore the dump with `psql`. Check that the
`_prisma_migrations` row count and a few table counts match the dump-time counts.

**Staging:**
1. `docker pull postgres:17.9-alpine` on the server.
2. `pg_dumpall` from `cablan-staging-db-1`, then record row counts.
3. Stop the stack (`make staging/down`, never `-v`). Copy `cablan-staging-db` to
   `cablan-staging-db-pg16-backup`, then empty the original.
4. Start only `db` from the **updated** `deploy/staging/compose.yml` (this checkout), with the
   current deployed `IMAGE_TAG`, and restore the dump. Then start the whole stack
   (`make staging/deploy IMAGE_TAG=<current tag>`, run as `github-runner`), check the counts and the
   app's health.
5. Promote the compose change through `main` → `staging` as usual. That deploy finds a 17 data
   folder and a 17 image already on disk, and changes nothing about the database.

Ordering matters: the 16 → 17 data swap and the next staging deploy must not cross. Until the
change reaches `staging`, staging's own checkout still says `16-alpine`. So hold any promotion until
step 5, which ships this change.

**Rollback:** stop the stack, copy the `-pg16-backup` volume back, and set the tag to `16-alpine`. Its
image is kept on disk until staging has run cleanly on 17.

**Cleanup**, once both have run cleanly on 17 for a while and only when the user agrees: drop the
two backup volumes and the `postgres:16-alpine` image.

## Verification

- Light checks locally. The full CI run is dispatched on a `wip/*` branch (`CLAUDE.local.md`): the
  integration and acceptance jobs then run against 17.9 in CI.
- `SELECT version()` reports 17.9 in dev, in the test stack (through CI) and in staging.

## Left to the builder

The exact command lines, and how to capture and compare row counts.
