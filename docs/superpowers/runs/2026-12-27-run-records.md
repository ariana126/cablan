---
schema: 1
feature: run-records
spec: docs/superpowers/specs/2026-12-27-run-records-design.md
plan: docs/superpowers/plans/2026-12-27-run-records.md
issues: []
branches: ["wip/run-records"]
outcome: landed
started: 2026-12-27T14:54:12.984Z
ended: 2026-12-27T15:14:29.359Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":20,"input_tokens":108,"output_tokens":37078,"cache_read_tokens":6787602,"cache_write_tokens":78618}
  general-purpose: {"dispatches":10,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":25,"input_tokens":144,"output_tokens":108789,"cache_read_tokens":4526796,"cache_write_tokens":773813}
ci: []
fix_rounds: 3
---

# Run: run-records

## Lessons

No CI run: the owner decided it wasn't needed, as no production code changed. The three root script suites
ran locally instead.

Where the spec or plan was wrong:

- The spec assumed that a feature's work happens on its `wip/…` branch. In some Director sessions the agents
  worked on the first branch, so #175 came out 200 times too low. Only the final review tried the script on
  several real sessions; the plan's trial used one session where the assumption held.
- The plan let a late refresh replace good figures with smaller ones, and let a quoted heading cut the notes.
- The plan judged unreadable token counts for the whole run, which gave false zeros for one agent type.
- The plan's `CLAUDE.md` text never said to commit the finished record. It was the only task without a
  review of its own.

What to change:

1. Root `CLAUDE.md`, design checklist: "a design that rests on how past sessions or data look is checked
   against several of them, not one".
2. `.claude/hooks/guard-generated-files.sh`: its exact-path rules don't fire for a worktree's files when
   `CLAUDE_PROJECT_DIR` is the main checkout. Work happens in worktrees, so this matters.

## Notes from the tasks

- Task 1: "Gaps are between consecutive used rows, so a short detour to another branch within 10 minutes
  counts as active time."
- Task 2: "`parseRecord` also throws when `## Lessons`, `## Notes from the tasks` or `## Ledger` is missing,
  or a header line can't be read, so hand-written text is never dropped by a re-render."
- Task 2, final fixes: "a session that built two features will always warn about the other feature's branch,
  so whoever reads the warning has to decide whether to add it."
- Task 3: the hook gap above, "Pre-existing behaviour, not changed."

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-27-run-records.md

Branch: wip/run-records. Execution: subagent-driven (root CLAUDE.md).

## Pre-flight scan
| Checked | Produces / consumes | Found |
| --- | --- | --- |
| Tasks 1-2 | readFigures, parseCiRuns → record header | names match; `unknown` handled on both sides |
| Tasks 2-3 | parseRecord, header fields → index | match; index sums active_minutes and the four token fields |
| Tasks 1-3, Makefile | separate targets, one .PHONY line | sequential, no conflict |
| Tasks 2-4 | make run-record PLAN/BRANCH → CLAUDE.md text | match |
| Task 1 alone | tests against rules | consistent |
| Task 2 alone | tests against rules | consistent; trial output is deleted, as the spec says |
| Task 3 alone | generated README created with no records | consistent; this feature's own record comes later |
| Task 4 alone | main session edits CLAUDE.md | see ruling |

Ruling: general-purpose agents implement tasks 1-3 — the files are root scripts, in no project agent's area — costs nothing if wrong.
Ruling: task 4 is written by the main session, not a subagent — root CLAUDE.md says that file is its own — it is still covered by the final review.
Ruling: a plan's `Spec` line wins, then the same name, then any spec link — a plan may link to other specs too — a wrong link in one table cell if wrong.
Owner's decision (2026-12-27): no CI run for this work if it touches no production code. Before landing, check that the diff against main has nothing under backend/, frontend/, acceptance-tests/, deploy/ or .github/; if it does, ask. Verify locally instead: make test-run-records, make test-acceptance-scope, make test-board-advance. No push of the wip branch needed.
Task 1: implemented, f6d9a610 (base 4d1c1f61), agent ad9d29e2506e48ee3; in review. Implementer's concern: partly readable usage undercounts silently.
Task 1: review: 1 Important (one readable message anywhere hid unreadable token counts as 0), 2 Minor.
Ruling: token readability is decided per agent type, `<synthetic>` rows don't count, and a partly readable type warns with the number of skipped messages — replaces the plan's "none has a readable usage" rule, because the spec wants `unknown` instead of false figures — costs one extra warning if wrong.
Ruling: the CI timestamp Minor was sent along with the fix round, though Minors normally wait — it is one line in the same area — costs nothing if wrong.
Task 1: minor (deferred): active_minutes is summed per file, so history copied into a second session file would count its time twice.
Task 1: fix round 1/5 (2 addressed, 0 open; commits f6d9a61..641b2ac)
Task 1: complete (commits 4d1c1f6..641b2ac, review clean)
Task 2: dispatched, base 641b2ac8
Task 2: implemented, 26235948 (base 641b2ac8), agent a469b4c9d297b692f; in review
Task 2: review: approved, 2 Important (both plan-mandated), 4 Minor.
Ruling: a marker line `<!-- ledger -->` under the Ledger heading decides where the ledger starts — a quoted "## Ledger" in Notes could otherwise cost hand-written text, which the spec promises to keep — one odd comment in each record if wrong.
Ruling: with the same branches, a refresh never shrinks saved figures; it keeps the larger entry and warns. With a changed branch list the new figures win — the spec says a late record must not lose figures, and a changed list is a deliberate correction — a too-high figure must be corrected by hand if wrong.
Ruling: the `echo` Minor goes with this round, as dash's echo could turn all CI figures into unknown.
Task 2: minor (deferred): text typed between "# Run:" and "## Lessons" is dropped on refresh.
Task 2: minor (deferred): a ledger that only mentions the removed-text mark is frozen at its first save (with a warning).
Task 2: minor (deferred): run-record.mjs accepts missing --transcripts/--project-prefix, and joinPrefix as last argument yields "undefined".
Task 2: fix round 1/5 (3 addressed, 0 open; commits 2623594..2b2c217)
Task 2: complete (commits 641b2ac..2b2c217, review clean)
Task 2: minor (deferred): warning says "kept 1 saved CI runs".
Task 3: dispatched, base 2b2c217e
Task 3: implemented, d4025020 (base 2b2c217e), agent adab8b40e97adc6cd; in review. Concern: exact-path hook rules may not match inside a worktree (older gap).
Task 4: written by the main session (base d4025020), 1ac65125; reviewed with the whole branch
Task 3: complete (commits 2b2c217..d402502, review clean)
Task 3: minor (deferred): index.mjs:81-90, only parse errors are contained per record; a hand-broken `ended` can throw and lose the whole index.
Task 3: minor (deferred): index.mjs:39-43, empty `agents` shows zeros instead of unknown.
Task 3: minor (deferred): run-index.mjs:17, one unreadable file stops the whole index.
Final review: dispatched
Final review: ready with fixes. 0 Critical, 2 Important, 6 Minor.
- Important 1: CLAUDE.md step 2 never said to commit, so an unattended agent would land an unfinished record. Fixed by the main session.
- Important 2: naming only the wip branch gives figures up to 200 times too low, silently, when agents worked on the session's first branch (#175, #183). Fixed in CLAUDE.md and by a warning in the script.
- Minors 1, 4, 5 go to one fix agent; 2 and 3 are fixed in CLAUDE.md.
Ruling: Minor 6 (exact-path hook rules may not fire in a worktree) is left for a separate task — it affects every such rule and is older than this work — a hand edit of the index slips through until then, and the next make run-index overwrites it.
Ruling: the other deferred minors stay as they are, as the final reviewer advised — each needs a hand-broken file or is only wording.
Final fix wave: ed973a40 (agent) and CLAUDE.md commits, up to 51540872; in scoped re-review
Task 4: complete (commits d402502..5154087, reviewed with the whole branch)
Final fix wave: 6 addressed, 0 open (commits 1ac6512..5154087). Final review clean.
