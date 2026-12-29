# Commands for the maintenance findings

Status: approved 2026-12-29 (the owner gave the design with the task).

## Intent

Cablan Director will show the findings of the maintenance reports and let the owner dismiss one with a button.
It is a client of this project, so everything that knows how findings are kept stays here, behind two make
targets. The report itself is designed in [2026-12-28](2026-12-28-maintenance-report-design.md).

## `make maintenance-findings`

Prints one JSON object on standard output, and nothing else there. It reads the files of the worktree it runs in
and changes nothing. Director runs it as `make --silent --no-print-directory maintenance-findings`, for at most 2 minutes.

```json
{
  "schema": 1,
  "reports": [{ "round": "2026-12-28-2", "path": "docs/maintenance/reports/2026-12-28-2.md" }],
  "needsYou": [{ "title": "Three outdated packages have published security holes.", "text": "In the API, ...", "ids": ["security-audit-backend-body-parser-04507116"] }],
  "findings": [{ "id": "docs-adr-0004-data-rules", "check": "docs", "title": "...", "place": "docs/adrs/...", "firstReport": "2026-12-28-2" }]
}
```

- **reports**: all, newest first; `-10` is later than `-2`. Without a report, all three lists are empty.
- **findings**: the open rows of `findings.md`, then the scripts' items that the newest report names, from that
  round's facts. A row decides over the facts: a dismissed or gone one is never listed. The other script items stay out.
- **needsYou**: the items under "Needs you" of the newest report, in its order.
  - `title` is the bold start of the item, as plain text, or its first sentence if nothing is bold. `text` is the rest,
    in Markdown, without a bracket right after the title that holds only IDs.
  - `ids` has those of its IDs that are in `findings`. It is empty only if the item names none. An item whose IDs
    are all dismissed or gone is left out.
- Every ID matches `^[A-Za-z0-9][A-Za-z0-9._-]*$`.
- **All or nothing.** Whatever can't be read, or would be left out silently, fails with a reason on standard error and
  a non-zero exit code: an unreadable file, no facts for the newest report, no "Needs you", a line there that belongs to no
  item, or an ID in backticks there that neither `findings.md` nor the facts know.

`make maintenance-check` refuses a round with such an ID, so that a report never lands that Director can't show.

## `make maintenance-dismiss ID=<id>`

Runs in a worktree that the caller made clean and put, detached, at `origin/main`. It sets the row's status, or adds a
row for a script's item, with title and place from the newest facts and the first report that names it. It checks that the
next round can read the file, commits that file alone as `docs(maintenance): dismiss <ID>`, and pushes to `main`.

- **Exit 0** means that the finding is dismissed on `origin/main`, also when it already was. Then nothing is committed.
- If `main` moved, it starts again from the new `origin/main`, a few times. This gives what a rebase would, without
  conflicts in the table, and sees when somebody else dismissed the same finding. It never forces.
- It refuses an unknown ID, a worktree that isn't clean, a checked out branch, and commits that aren't on
  `origin/main`, since the push would publish those.
- When it fails, it leaves the worktree clean, where it was.
- The ID never runs as shell or make code. Make would expand a variable of its command line on its way to the
  environment, so the Makefile takes its literal value first.
- It ends within Director's 3 minutes.

## Tests

Both join `test-maintenance`. The Node image has no git, so dismissing is tested by a shell script on the host,
only against temporary repositories with a local bare remote.

## Not here

Reopening a finding stays a job for Claude, as the skill describes. The button and the page are Director's.
