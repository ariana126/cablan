# Deploys update the board

Status: approved 2026-12-19.

## Intent

The [Cablan Tasks board](https://github.com/users/ariana126/projects/7) should show what is
actually live. Today the director moves a card to Staging or Production when it *promotes*, so a
CI failure or a failed deploy afterwards leaves the card claiming something that isn't true.

The board has four columns past Done:

| Column | Meaning | Who moves a card there |
|---|---|---|
| Staging Freeze | promoted to `staging`, waiting for its deploy | the director, on "to staging" |
| Staging | running on staging | **`deploy-staging.yml`, once the deploy succeeds** |
| Production Freeze | promoted to `production`, waiting for its deploy | the director, on "to production" |
| Production | running in production | **`deploy.yml`, once both rollouts succeed** |

The director's half (moving to the Freeze columns instead of straight to Staging/Production) is a
separate change in `cablan-director`, carried by the owner. This design is cablan's half.

## Goals, non-goals, anti-goals

- **Goal:** a successful staging deploy moves its cards Staging Freeze → Staging; a successful
  production deploy moves its cards Production Freeze → Production.
- **Non-goal:** moving cards on promotion, closing issues, commenting on issues, or touching any
  column other than the two Freeze columns.
- **Anti-goal:** a board problem (expired token, GitHub hiccup, a renamed column) failing or
  blocking a deploy. The board is a report on the deploy, never a gate for it. Equally, never
  moving a card for a deploy that did not succeed.

## Which cards a deploy moves

A card moves when it sits in the deploy's Freeze column, a commit reachable from the deployed SHA
names its issue (`#<n>`, e.g. `Refs #152`, `feat(...): ... #152`), **and no commit on `main` that the
deployed SHA lacks names it**. No "previous deploy" needs finding: work that reached `staging` before
the deployed commit is in that commit's history; work promoted afterwards isn't, so its card waits
for its own deploy. The second condition is what makes that hold for an issue built in several
phases or reopened: its earlier commits are in every later deploy's history, so without it the card
would move on the next deploy even though its newest work isn't in it (found in the final review).

- A card in the Freeze column with no commit naming it stays, and the step lists it as a warning.
- A card whose issue `main` names in a commit the deploy lacks stays, with its own warning. Leaving
  a card behind is the safe side: a card moved early claims work is live that isn't.
- A card in any other column is never touched, even if the deploy contains its issue.
- `#<n>` matches as a whole number: `#15` doesn't match issue 1. Only issues of this repository
  on the board count, so a stray `#n` elsewhere is harmless.

## On failure

A failed deploy skips the step: cards stay in Freeze, which is how a stuck deploy shows on the
board. Re-running the deploy (`gh run rerun --failed`, or a dispatch) runs the step on success and
moves them. Running it twice is harmless: a card already moved is no longer in the Freeze column.

## Approaches

1. **Cards in Freeze whose issue the deployed commit contains (chosen).** Needs only the deployed
   SHA and its history; precise when a newer promotion lands while an older deploy is in flight.
2. *Every card in the Freeze column.* Simplest, but wrong when a second promotion arrives while
   the first deploy runs: its cards would move for a deploy that doesn't contain them.
3. *Issues named in the commits since the previous deploy.* Precise too, but needs the previous
   deployed SHA: staging could read it from `deploy/staging` statuses, production records nothing.
   Approach 1 gets the same answer without it.

## How it is built (decided)

- **A root script and Make target**, like `acceptance-scope`: the workflows call
  `make <target>`, never inline logic (root `CLAUDE.md`, "A new gate means a new root target").
  The Makefile pipes `git log <sha> --format=%B` into a Node script on built-ins only (run in the
  same `node:24-bookworm-slim` image), which reads the board over GitHub's GraphQL API and moves the
  cards. Its pure part (extracting issue numbers, choosing cards) has `node --test` tests, wired
  into `run-unit-tests` beside the selector's.
- **The workflows:** a last job in each, `needs` the deploy job(s), with a full-history checkout of
  the deployed SHA. Its step is `continue-on-error`, so a board failure shows as a warning on the
  run and never turns it red.
- **The token:** GitHub's built-in workflow token can't write to a project owned by a user
  account. A secret, **`PROJECT_BOARD_TOKEN`**, holds a personal access token of `ariana126` with
  project read/write (classic `project` scope, or a fine-grained token with Projects read & write),
  created by the owner. When it is missing the step warns and does nothing.
- **The board's address** (owner `ariana126`, project 7) and the column names are defaults in the
  Makefile, overridable, so a renamed column is a one-line change.

## Left to the builder

- The target's and script's names and directory under `scripts/`.
- GraphQL details: paging through items, resolving the Status field and option ids by name.
- Documenting it in the root `CLAUDE.md` ("Branches and environments") and the secret in its table.
