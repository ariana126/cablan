---
schema: 1
feature: maintenance-report
spec: docs/superpowers/specs/2026-12-28-maintenance-report-design.md
plan: docs/superpowers/plans/2026-12-28-maintenance-report.md
issues: []
branches: ["wip/maintenance-report"]
outcome: landed
started: 2026-12-28T12:38:16.438Z
ended: 2026-12-28T17:11:24.146Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":104,"input_tokens":244,"output_tokens":70161,"cache_read_tokens":21371545,"cache_write_tokens":446097}
  general-purpose: {"dispatches":22,"models":["claude-opus-4-8","claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":178,"input_tokens":608,"output_tokens":547895,"cache_read_tokens":36655573,"cache_write_tokens":3561014}
ci: []
fix_rounds: 6
---

# Run: maintenance-report

## Lessons

- The plan gave the explorers an app to try but not whose: any agent that may call an address needs to be told which
  ones are its own, and that port 3000 may read live accounting data.
- An ID that later rounds compare must change when the problem does. The audit items' first IDs would have hidden a new
  vulnerability in a package that was already listed, and only the final review saw it.
- Checks for secrets took three rounds in task 4. Suggested for such a task: write the list of forms to refuse, with
  a test each, in the plan.
- An agent asked to disprove a list skipped a dozen claims and called "it didn't reproduce" disproved. Ask for a verdict
  on every number, and say what counts as evidence.
- The app's frontend didn't become healthy on a busy machine within its first limit. Try start-up limits under load.
- No CI run: the owner skipped it, since no product code changed. The scripts' tests and actionlint ran locally.

## Notes from the tasks

- Unplanned: `scripts/maintenance/app-stack.sh`, a copy of the app for the explorers. The dev frontend would have sent them
  to the owner's backend, which may read the real Nosa.
- Departure from the spec: flaky CI jobs are looked for over 30 days, not over the round's period.
- The trial round took about 50 minutes, most of it the explorers and the disprover. Its facts took 4m37s.
- Not tried: a full `maintenance-facts` run with the 8-minute deadline, and the skill's wording after the final fixes.
- Documentation changed: root `CLAUDE.md`, `docs/ci.md`, `docs/deployment.md`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-28-maintenance-report.md

Branch wip/maintenance-report. Pre-flight scan:

| Pair / task | Produces vs consumes | Found |
| --- | --- | --- |
| 1-2, 1-3 | item, check result | a not-checked round would make all items new the round after: ruled `lastItems` |
| 2-3 | run-tools.sh output | node image has no git/gh/docker: ruled the host collects |
| 3-4 | collectors to collect.mjs | docs rotation had no memory: ruled `docsChecked` in the facts |
| 4-5 | report headings | not exact in the plan: ruled exact headings |
| 5-6 | skill lands on main | trial round commits on the work branch, as task 6 says |
| 1, 2, 4, 5, 6 | self-consistent | ok |
| 3 | test on real records | records may change: ruled invented fixtures |

Ruling: the five decisions above are in the plan's "Decisions from the pre-flight scan" — the plan left them open — cost if wrong: rework in one script.

Task 1: implementer DONE_WITH_CONCERNS, 954b9a02. For task 4: write carryForward()'s result to the facts file; every check must have a result, also when its collector throws.
Ruling: commit trailers keep the attribution line this session was given, whatever model a subagent runs on — the session's instruction names it — cost if wrong: a wrong co-author name.
Task 1: complete (commits 4060d09..954b9a0, review clean)
Minors handed on: (1) a check missing from `current` vanishes: task 4 emits every check; (2) baseline totals must leave out dismissed IDs: task 4 and 5; (3) repeats of a rule in one file need a stable discriminator in `rule`: task 2.
Ruling: each tool and project is its own check (`security-audit-backend`, `security-code`, `dead-code-frontend`, `duplication`) — one failure must not blank the rest — cost if wrong: renaming.
Task 2: implementer DONE_WITH_CONCERNS, c56053e4. For task 4: read `<name>.error` before parsing, never publish `.log` files. For task 5: 24 of 27 unused backend exports are barrel lines, the reader must not advise deleting the symbol; Semgrep's 0 is weak evidence (no Angular or NestJS rules), say so in the report.
Task 2 review: 2 Important (grouped Knip kinds blank the check; jscpd threshold hides real copies). Implementer agent ae141cf729c525e46 resumed, FIX_BASE c56053e4.
Ruling: its two Minors (Knip matching no files reads as ok; one reason for every failure) go in the same round — they touch the same lines and the first breaks "never nothing found" — cost if wrong: a few lines.
Task 2: fix round 1/5 (4 addressed, 0 open; commits c56053e..5300116)
Task 2: complete (commits 954b9a0..5300116, review clean)
Task 2: minor (deferred): run-tools.sh:133 comment says Angular imports only, the pattern also drops NestJS `@Module` imports.
For task 4: jscpd.json is `{ thresholds, report }`, which parseJscpd expects.
Task 3: implementer DONE_WITH_CONCERNS, 65c6afb9, agent a623cb03db8a1eb00. For task 4: readRepo takes the whole previous facts, readDisk only the previous disk result; write docsChecked from the docs-due figures; print disk's figures.notMeasured.
Ruling: a record whose lessons are "None" is readable with 0 lessons — the run-records design says "None" is a valid answer — cost if wrong: a truly empty record goes unnamed. Goes into task 3's fix round.
Ruling: in the first round docs-due lists five CLAUDE.md files plus three ADRs in turn, not all 36, as "changed since" has no meaning without a previous round — cost if wrong: the first reports cover fewer docs. Goes into the same round.
Task 3: automated security review of 65c6afb9, 4 medium findings, all accepted, to go in fix round 1 with the task review's:
 S1 disk.mjs publishes names of local-only branches: name only branches on origin, count the others.
 S2 disk.mjs publishes folder paths outside the repo: fixed labels for known folders, repo-relative worktree paths, the rest grouped with a total.
 S3 run-host.sh takes CI runs from forks (public repo): keep only runs whose head repository is this one; accept only plain job names, the rest 'other'.
 S4 sessions.mjs command-name parser can be fooled by backslashes: publish only names from a fixed list of known programs, the rest 'other'.
Task 3 review: 2 Important (unread CI jobs vanish; commandName can leak a secret's fragment). Fix round 1 sent to agent a623cb03db8a1eb00 with S1-S4, five Minors in the same lines and the two rulings above. FIX_BASE 65c6afb9.
Task 3: fix round 1 implemented, eb11f3a6. For task 4: ci has figures.unreadJobs, docs-due has changedSourcesTotal.
Ruling: Docker volumes named `cablan-…`/`cablan_…` stay named, also a sibling's — this repository's docs already name those projects — cost if wrong: a volume name is public.
Task 3: fix round 1/5 (11 addressed, 0 open; commits 65c6afb..eb11f3a)
Task 3: complete (commits 5300116..eb11f3a, review clean)
Task 3: minor (deferred): lessons.mjs:7 an unindented wrapped line ending in a colon ends the part and later lessons are lost silently.
Task 3: minor (deferred): repo.mjs:62,110 an apostrophe in a string hides a real suppression later on that line.
Task 3: minor (deferred): lessons.mjs:9 "None this time." reads as unreadable (named, not silent).
Task 4: automated security review, 1 medium, accepted for its fix round: run-check.mjs scans the working tree, not what is staged. Ruling: maintenance-check fails when any path under docs/maintenance/ differs between working tree and index or HEAD's committed version in a way that would commit other text (partly staged files), and the skill runs the check again after the commit, before the push — simplest gate on the exact text that lands — cost if wrong: one more refusal.
Task 4: implementer DONE_WITH_CONCERNS, e259d86c, agent a3d8447005035fc9e. Real runs ~4 min each; second round 0 new, 1 gone (a flaky job outside the new period).
Ruling: flaky CI jobs are looked for over the last 30 days in every round, while the CI figures keep the round's period — with a weekly window a flaky job would switch between gone and new, which tells the owner something false — departs from the spec's "period" for this one item, cost if wrong: a fixed flaky job stays listed up to 30 days. Goes into task 4's fix round.
For task 5: remove an abandoned round's unlanded facts before collecting again; docs that a reader failed to read must not count as checked; run maintenance-check before the commit and again before the push.
Task 4 review: 1 Important (secret check passes real password forms). Fix round 1 sent to agent a3d8447005035fc9e with the staged-files gap, the flaky-window ruling and seven Minors in the same files. FIX_BASE e259d86c.
Task 4: fix round 1 implemented, 656319f4. For task 5: the second check needs a clean tree (also `git status --porcelain` empty); a secret found after the commit is removed by amending, never by a second commit.
Task 4: automated security review of 656319f4, 1 medium, accepted for fix round 2: the URL pattern's port exemption lets passwords such as `u:123,abc@`, `u:1;abc@`, `u:123#abc@` through, which the older pattern caught.
Task 4: fix round 1/5 (9 addressed, 1 open — secret check misses pairs inside a line and half placeholders; commits e259d86..656319f). Round 2 sent, FIX_BASE 656319f4, with the URL regression and scanning of every commit.
Ruling: the check refuses when in doubt; its three known false alarms stay — a reworded line is cheap, a published secret isn't — cost if wrong: a round has to reword a line.
Task 4: fix round 2 implemented, 37ccea9f.
Ruling: Docker volume sizes get 180 s instead of 60 s in task 5 — they run beside tools that take 4 minutes, so a round isn't longer — cost if wrong: none seen.
Task 4: automated security review of 37ccea9f, 1 medium, accepted: commit messages aren't scanned, and a path outside docs/maintenance/ that one commit touches and a later one reverts isn't refused. Goes in the next fix round, or in task 5's brief if the re-review is clean.
Task 4: fix round 2/5 (6 addressed, 0 open; commits 656319f..37ccea9)
Task 4: complete (commits eb11f3a..37ccea9, review clean)
Task 4: minor (deferred): secret check refuses some redacted or ordinary text (`**password: [removed]**`, `"secret": null`, `reset-password: failed`); fails safe.
Task 4: minor (deferred): secret pattern is quadratic on a line of repeated `://u:`; unrealistic input.
Task 5 also takes: commit messages and per-commit paths in maintenance-check, 180 s for Docker volumes, and token counts ("Input token: 12,345") passing the secret check, as the Sessions part writes them.
Task 5: implementer DONE_WITH_CONCERNS, 26867cab, agent a49dc3e30d1d802ba. CLAUDE.local.md already has the exception (done in the main checkout with the owner's yes).
Ruling: app-stack.sh stays, though not planned — without it the explorers' frontend would reach the owner's backend, which reads the real Nosa — cost if wrong: 98 lines to maintain.
Task 5 review: 2 Important (app stack can outlive the round; readers' claims on script items skip the disprover). Fix round 1 sent to agent a49dc3e30d1d802ba with eight Minors in the same lines. FIX_BASE 26867cab.
Task 5: fix round 1 implemented, ca62736d. app-stack up gives up after 8 minutes.
Task 5: fix round 1/5 (10 addressed, 0 open; commits 26867ca..ca62736)
Ruling: two of the re-review's Minors (step 0 stop must restore nothing; a trial never detaches the main checkout) are fixed before the trial round — they could lose the owner's edit — wording only, checked by the final review.
Task 5: minor (deferred): `down` always runs and its project names are the same in every worktree, so two rounds at once remove each other's app; the spec leaves one round at a time to the client.
Task 6: trial round started from c8cafaa3, detached HEAD
Task 6: facts 4m37s, all 16 checks ran. Readers 2 and 3 done, reader 1 running. app-stack's frontend went unhealthy under load; sent to agent a49dc3e30d1d802ba (start_period), with "readers start beside the app".
Ruling: that fix is made during the trial, on the detached HEAD, and the final review checks it — without it no loaded machine gets an app — cost if wrong: explorers read code only.
Task 6: readers 1-3 done; app up at 4290/3190 (220 s) from 546dd320, which is the trial's BASE. Explorers "One record" and "A new employee's first day" started. Next: disprover, write, check, commit, app-stack down, then bring 546dd320 and the report onto wip/maintenance-report.
Task 6: disprover: C1's crash didn't reproduce (disproved), C13 disproved, C2 C3 C4 C9-C12 C14 C18-C24 S1 stand. It skipped C5-C8, C15-C17, S2-S8; resumed for those.
For the final fix wave: reading.md should tell the disprover that every claim needs an answer, however short.
Task 6: trial round committed as c6c6a9f, on wip/maintenance-report; both maintenance-check runs passed; app removed. Waiting for the owner to read the report. Final review runs meanwhile.
Ruling: C1 (body-parser) is in "Needs you" marked "not confirmed", with multer and vite, although the skill keeps unconfirmed items lower — the version is in the advisory's range and the update is cheap — cost if wrong: one needless update.
Final review: with fixes, 6 Important, 9 Minor. One fix wave sent with all Important and the Minors 1-8 (14 points), FIX_BASE c6c6a9f. Final Minor 9 (round length) is acceptable; the disprover gets fewer claims.
Ruling: audit items get their advisory IDs in the item ID, one item per package — one item per advisory would mean many dismissals per package — cost if wrong: an item returns when one of its advisories changes.
Final fix wave: 9033b4a, 879f9af (14 points). One scoped re-review follows. The branch must be squashed before any push, also a wip push for CI: c6c6a9f holds the old security texts. Nothing is pushed before the owner says whether the report may be public.
Final re-review: approved, 14/14 addressed, 1 Minor (a row the owner removed must stay removed), fixed in one line. The disprover's second answer replaced its first: C1 can't tell, C13 stands.
The owner read the summary: no changes to the report, and its security items may be public. Rebased onto origin/main b8105a2; test-maintenance 128/128, test-run-records 75/75, test-acceptance-scope 28/28, actionlint only the known `if: false`.
Owner: "yes, skip CI and land it". No CI run on this branch; the full CI runs at the next promotion to staging.
