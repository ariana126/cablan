# Retro — `/develop-feature` on automatic product-tree codes (issue #148)

| Field | Value |
| --- | --- |
| Date | 2026-12-15, ≈ 13:55 → 15:50 (CET), ≈ 1 h 55 min, 46 min of it the CI round |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/product-tree.feature --auto --retro Every commit message must contain "Refs #148" and none may use closing keywords.` |
| Mode | Auto, in an unattended worktree session |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, and both `general-purpose` reviewers: inherited (no `model` override passed) |
| Claude Code | 2.1.347 |
| Branch / commit | `worktree-auto-issue-148-b1c0a8cd`, CI on `wip/automatic-tree-codes`; this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/product-tree.feature` — 29 rules, 77 examples and outlines, 46 of them in the approved proposal |
| Supersedes | — |

## The shape of the run

- Before the command, the approved proposal was merged into the feature file by a script (same-name
  scenarios replaced, agreed removals applied) and parsed with a dry-run.
- **Step 1**: design and plan written without questions. `superpowers:brainstorming` and
  `writing-plans` were loaded only after most of the grounding was done; their approval gates were
  answered by auto mode.
- **Steps 2 and 3 + 4 in parallel.** The backend got one dispatch for every layer, not two: with the
  contract and rules pinned, nothing was left to decide between domain and infrastructure.
- **Step 3's book review** then covered domain, application and the migration, while the frontend built.
- **Step 5**: no browser pass; the agent had no browser tool.
- **Step 6**: whole-diff review first, then one full CI round (the floor was `all`).
  `make fix-violations` was not run: each agent's checks and `lint-api-contract` were already clean.
- **Step 7**: nothing changed after the green round, so no second review.
- **Step 8**: each agent updated its own `CLAUDE.md` files; the orchestrator added one sentence to the
  root one. `claude-md-improver` was not invoked.

## Where the step-1 plan was wrong

- No endpoint, field or problem type changed after dispatch.
- The plan left four behaviours unsaid, which the backend settled: `code: null` is a 400; a malformed
  code sent with a move is still a 400; a full destination is refused before `record-has-dependents`;
  and moving an in-use folder to its own parent is still refused.
- The plan didn't state the migration's lock mode. The first version could deadlock with an old
  instance still serving; the book reviewer found it.
- The checklist's "Removed fields and test doors" item paid off: it surfaced `exporting-bom.feature`'s
  `CAT6-01`, a product code no public route can create any more, before anyone was dispatched.

## Guardrails

| Round | Run | Result |
| --- | --- | --- |
| 1 | [49557056403](https://github.com/ariana126/cablan/actions/runs/49557056403), full | green, all ten jobs, no pending scenario |

The first pass was green.

## Friction

- **The backend's first report left a spec unrun that it could have run** (step 3). It had a throwaway
  `-i148` stack up for the new integration spec, yet reported the rewritten `product-tree.int-spec.ts`
  as "never run". A follow-up message ran all 21 suites in under six minutes. The dispatch had only
  named the migration and test doors as worth running there.
- **`make acceptance-scope` printed about 25 kB** once the floor was `all` (step 6): every changed file
  is repeated under each area.
- **`$1` was substituted as `--auto`** in the command's rendered text (Arguments and modes), so "if
  `--auto` is empty" reads as nonsense. The feature path had to be taken from `$ARGUMENTS`.

## Cost

Tokens and wall clock are summed over each agent's reports.

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 1 | 48 | 435k | 15 min |
| backend-engineer | 1 | 2 | 74 | 494k | 42 min |
| frontend-engineer | 1 | 0 | 32 | 308k | 16 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | 46 min |
| book reviewer (step 3) | 1 | 0 | 18 | 160k | 2 min |
| code reviewer (steps 6–7) | 1 | 0 | 41 | 324k | 4 min |

The CI round and the backend dispatch dominated. The largest avoidable cost was the frontend waiting
for the whole backend dispatch, though its contract was pinned from the start.

## Suggested improvements

1. **Integration specs on an own stack** (step 3, the lines every backend dispatch carries). Add: "If
   you bring up a throwaway stack of your own, run the whole integration suite on it before
   reporting; 'never run' is only for specs you had no stack for."
2. **Migration locks** (step 1 checklist, "Bulk writes"). Add: "For a data migration, the table lock it
   takes and what an old instance still serving can do while it runs."
3. **Scope output** (step 6). Change "Run `make acceptance-scope` to get the floor" to "Run
   `make acceptance-scope | cut -c1-200` to get the floor; with a floor of `all` the file lists are
   long and not needed."
4. **Argument placeholder** (Arguments and modes). Replace "`$1` is the `.feature` file or area" with
   "The `.feature` path or paths in `$ARGUMENTS` are the target", and "If `$1` is empty" with "If
   `$ARGUMENTS` names no feature".
