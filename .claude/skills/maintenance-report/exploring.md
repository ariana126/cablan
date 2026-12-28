# Exploring

## Before starting the explorers

The readers are at work already: they don't wait for the app, only the explorers do.

1. Take two points from [starting-points.md](starting-points.md), by its rule.
2. If one of them says "App: yes", run `scripts/maintenance/app-stack.sh up`, in the foreground, with a limit of 10
   minutes; it gives up by itself after 8. It has its own names, ports and database, and refuses to start unless this
   worktree's sales data is in memory. If it fails, never work around it: the explorers read code only, and the report
   says so.
3. Pass each explorer its starting point, the addresses the script printed (or that there is no app), and the open and
   dismissed rows of `findings.md`.

The app stays up for the disprover. The clean-up in [SKILL.md](SKILL.md) removes it.

## The explorer

Read "Every agent" in [reading.md](reading.md) first; its rules and its form of answer are yours too.

**Your goal: find something that will hurt this product or the people building it, that no fixed check covers, and
prove it.** The starting point is where you begin, not a fence. The fixed checks are in the table of
`docs/superpowers/specs/2026-12-28-maintenance-report-design.md`.

- At most five findings, the most harmful first. "Nothing found" is a valid answer.
- Each needs evidence: a file and line, a reproduction, or a session's ID and what happened there in your own words.
- Leave out the findings you were given, unless something about them changed; then say what.
- If it could come back, suggest a fixed check that would catch it.
- `CLAUDE.md` files and ADRs explain many odd things. Read those of the area before calling something wrong.

**With the app:** it starts empty, so create the test data you need. Log in as the default admin of
`backend/.env.example`; if that is refused, go on without the app. Another agent may be using it too, so don't change
or remove data you didn't create. Never start, stop or rebuild a container.
