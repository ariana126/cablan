---
schema: 1
feature: maintenance-findings-commands
spec: docs/superpowers/specs/2026-12-29-maintenance-findings-commands-design.md
plan: docs/superpowers/plans/2026-12-29-maintenance-findings-commands.md
issues: []
branches: ["wip/maintenance-findings-commands","worktree-maintenance-findings-commands"]
outcome: landed
started: 2026-12-29T09:08:13.518Z
ended: 2026-12-29T09:47:10.757Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":21,"input_tokens":47,"output_tokens":31208,"cache_read_tokens":3337556,"cache_write_tokens":124444}
  general-purpose: {"dispatches":2,"models":["claude-opus-5-6"],"active_minutes":14,"input_tokens":46,"output_tokens":66028,"cache_read_tokens":2248622,"cache_write_tokens":280127}
ci:
  - {"run":52490917618,"workflow":"CI","result":"success","minutes":20}
fix_rounds: 1
---

# Run: maintenance-findings-commands

## Lessons

- GNU make expands a variable of its command line on its way to a recipe's environment, so `ID='$(shell …)'` runs even when
  the recipe quotes it. `export override ID := $(value ID)` takes it literally. For a target that takes a value from
  another program, try this in the plan, as here: without `export` the recipe gets nothing.
- `git push` can send more than its refspec: `push.followTags` adds local tags. A script that pushes for somebody else needs
  `--no-follow-tags`. Only the final review saw it.
- A rule that recognises something by its look, like an ID in a report, needs its false alarms in the plan, with a test each:
  file names and ordinary words came up only after the code was written.

## Notes from the tasks

- Departure from the plan: `dismiss.sh` compares with `FETCH_HEAD`, not `origin/main`, which another session's fetch can
  move, as all worktrees share it.
- Not tested: the time limits of `dismiss.sh`, and a checkout that is cut off by its own. `shellcheck` isn't installed here.
- No real finding was dismissed. The first one dismissed for real will be the owner's.
- Documentation changed: the `maintenance-report` skill (`SKILL.md`, `reading.md`) and that report's design. No `CLAUDE.md`
  needed a change.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-29-maintenance-findings-commands.md

Branch wip/maintenance-findings-commands.

| Pair / task | Found |
| --- | --- |
| 1-2 | the skill calls the target task 1 makes; reopening stays by hand: consistent |
| 1 | self-consistent; override of ID tried by hand with make 4.4.1: needs `export`, or the script gets nothing |

Ruling: scripts/ belongs to no project agent, so a general-purpose agent implements it — cost if wrong: none.
Ruling: one code task, so its review is the final whole-branch review — a second review of the same diff finds nothing new — cost if wrong: a missed finding.
Ruling: when main moved, start again from origin/main instead of `git rebase` — same result, no conflict in the table, and it sees the same dismissal by somebody else — cost if wrong: none seen.
Ruling: refuse a checked out branch and commits not on origin/main — the push would publish them — cost if wrong: a caller that doesn't detach is refused.
Ruling: an unknown ID under "Needs you" fails maintenance-findings, and maintenance-check refuses it before landing — "ids" may be empty only if none is named — cost if wrong: one reworded line.
Ruling: items of a check that wasn't checked (lastItems) count as in the newest facts — cost if wrong: an item that may be gone is listed when the report names it.
Ruling: a row that is gone can be dismissed — the skill sets any row's status — cost if wrong: none.
Task 1: implementer DONE_WITH_CONCERNS, 2e9ca4e1. Real output checked by hand against the newest report: 62 findings (46 open rows, 16 scripts' items it names), 5 items under "Needs you", in order.
Ruling: file names in backticks (`ci-scoped.yml`) are not taken for unknown IDs — an agent's ID has no extension, a script's ends in a hash — cost if wrong: such a typo gives an item without its ID. Goes in the fix round.
Ruling: maintenance-check still accepts a round without findings.md — the file is on main, and deleting it is refused already — cost if wrong: none.
Final review: approved with fixes, 0 Critical, 0 Important, 7 Minor. All 7 fixed by the main session with the file-name ruling: a few lines, no second implementer needed. FIX_BASE 2e9ca4e1.
Ruling: only words in backticks are checked for unknown IDs, and the spec says so — without backticks ordinary words would be refused — cost if wrong: an ID mistyped outside backticks gives an item without it.
Re-review: approved, 7/7 addressed, 1 new Minor (a stray backtick hides an unknown ID in the next item): fixed in one line with a test.
Task 1: minor (deferred): double backticks, or a stray one in the same item, can still hide a mistyped ID — the item is shown without that ID.
Task 1: minor (deferred): a script's ID that lost its hash and so ends like a file name is taken for a file.
Task 1: complete (commits 0bff640..HEAD, review clean)
Ruling: full CI run, as `make acceptance-scope` gives the floor `all` for the Makefile and scripts/ — cost if wrong: 16 minutes.
