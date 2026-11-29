# Retro: product tree structure by the System Admin only (issue #137)

| Field | Value |
| --- | --- |
| Date | 2026-11-29, 13:25 → about 16:30 (Tehran), roughly 3 h wall clock including one session interruption |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/product-tree.feature --auto --retro Every commit message must contain "Refs #137" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer and both reviewers: inherited (no `model` override passed) |
| Claude Code | 2.1.327 |
| Branch / commit | `worktree-auto-issue-137-ed23eedc`, CI on `wip/issue-137`; this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/product-tree.feature`, 66 scenarios after expansion |
| Supersedes | — |

## Shape of the run

- Step 1: the design and plan were written in auto mode with no stop. The change is a permission
  narrowing with no new HTTP surface, so the plan pinned no new fields. It said so, and that made
  dispatching steps 2, 3 and 5 **in parallel** safe.
- Steps 2, 3 and 5 were dispatched at once. Step 3's pure layers and step 4's infrastructure were
  done in one backend dispatch, since the infrastructure part was two `@Roles` lists and a
  controller argument. Splitting them would have bought nothing.
- The previous Claude Code session ended while the frontend and backend agents were mid-check.
  Both were resumed with `SendMessage` and their transcripts survived, so no work was redone.
- Book review (step 3): three findings, all applied. Move detection moved onto the aggregate
  (`wouldMoveTo`), the role is now looked up once, and the role parameter became required. Because
  the review ran after `make fix-violations`, that cost a second backend lint round.
- Step 6: guardrails ran as one CI dispatch on `wip/issue-137`, as CLAUDE.local.md requires.
- Step 7: code review returned "ready to merge", minor findings only, none applied.

## Where the step-1 plan was wrong

- The plan said "the controller passes whether the actor is the System Admin, as it already does
  for corrections". In fact corrections went through `ApplyToRelatedRecordsResolver`, which looked
  the role up separately. The first implementation therefore added a second, independent role
  lookup. The book review caught it, and a later dispatch unified the two.
- The plan put the move check in the handler. The review placed "is this a move" on the aggregate.
  The plan was silent on that layer choice, and it should have named it.
- The plan didn't foresee that the frontend's product *edit* form had a «پوشه» picker. The frontend
  agent found it and gated it with a `canMove` input.

## Guardrails

- Round 1 (CI run 46287271699): see the final report for its result. Local light checks were green
  before the dispatch: backend 2442 unit tests, frontend 2665, and acceptance typecheck plus dry
  run (1006 scenarios).

## Friction

- **Worktree-guard refusals** of compound Bash commands (a heredoc writing docs, `cmd && git diff`).
  These cost two extra calls. The fix is to write files with Write, not heredocs. Relevant to step 1.
- **The book review came after `fix-violations`.** Its fixes needed another lint and format round.
  Step 3 places the review before step 4, but this run merged steps 3 and 4, so the review landed
  late. Relevant to step 3, "Book review".
- **Each subagent re-ran the containerised checks sequentially in the background** and sent a
  notification per check. That gave about ten "still waiting" turns with nothing to do. Relevant to
  "How this works".

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 51 | 190,633 | 12 min |
| backend-engineer | 1 | 2 | 44 (last report) | 251,406 | about 37 min, last message |
| frontend-engineer | 1 | 1 | 4 (after resume) | 139,066 | about 10 min after resume |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | about 15 to 20 min (CI) |
| book reviewer (step 3) | 1 | 0 | 6 | 85,954 | 45 s |
| code reviewer (step 7) | 1 | 0 | 29 | 131,450 | 3 min |

The backend's sequential containerised checks, run twice because of the late book review,
dominated the wall clock. Running the review before `fix-violations` would have avoided one full
round.

## Suggested improvements

1. *Observation:* merging steps 3 and 4 made the book review land after `fix-violations`.
   *Section:* step 3, "Book review". *Change:* add "If the backend dispatch wrote infrastructure
   too, run the book review before step 6's `make fix-violations`, never after it."
2. *Observation:* the plan claimed a mechanism (a role passed for corrections) that didn't exist.
   *Section:* step 1. *Change:* add to the design bullet list: "Where the design says 'as X already
   does', name the file and symbol that does it. If you can't, say the mechanism is new."
3. *Observation:* the notifications for each check in the background wasted orchestrator turns.
   *Section:* "How this works". *Change:* add "Tell each agent to run its checks in one foreground
   command, or to report only once all of them have finished."
