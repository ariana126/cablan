# Retro: manual product naming (issue #141)

| Field | Value |
| --- | --- |
| Date | 2026-11-30 ~02:00 → ~06:00 (+03:30), about 4 h wall clock |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/product-tree.feature --auto --retro Every commit message must contain "Refs #141" and none may use closing keywords.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, both reviewers: all inherited (no `model` override passed) |
| Claude Code | 2.1.327 |
| Branch / commit | `worktree-auto-issue-141-6cd67d12`, CI via `wip/i141-manual-naming`; this run's feat commit |
| Feature | `acceptance-tests/specs/bom-registration/product-tree.feature` (15 new examples in 8 rules) plus `registring-product.feature`'s new rule (2 scenarios), both covered in one run |
| Supersedes | — |

## Shape of the run

All steps ran, 1 to 10. Auto mode wrote the design and plan without stopping. It ran QA and the backend in parallel (the plan pinned `naming`, its default, and the read-model field), wrote all three backend layers in one dispatch, and built the UI, since most `When`s are UI-voiced. The second feature file changed in the same issue, so this one run covered it too. Dispatching three agents a second time for two scenarios on the same slice would have cost a full round.

## Where the step-1 plan was wrong

- **The approved Gherkin contradicted an earlier approved rule.** The plan took the three examples «تغییر نام پوشه بالادستی», «جابجایی پوشه بالادستی» and «جابجایی خود محصول» at face value, with مصطفی renaming and moving folders. Issue #137's rule in the same file makes those actions System Admin only. QA found the conflict, not the plan. The orchestrator changed the actor to یاشار, the way #137's own examples are written, so that each example still tests what it is about (the manual name stays fixed). This is a deviation from "exactly as approved" and is disclosed in the report. Step 1 never cross-checked the new examples against the rest of their feature file.
- **"No backend change needed for the correction path" was half true.** The design said a naming change is a name correction, so issue #110 covers it with no new code. That held for a plain edit. It did not hold for issue #136's composition correction: `correctComposition` ran before `relocate` and used the old naming. The code review caught this, not the unit tests and not CI round 1.
- **Product paths for manual products.** The design flagged the risk that a manual product's path is not its full name. In practice, every lookup that matched `fullName` had to learn about folders. That took two QA rounds, the second prompted by review.

## Guardrails

- Round 1 (CI run 46333355746, after the first implementation): **all ten jobs green on the first pass.**
- Round 2 (CI run 46337644417, after the review fixes: the backend correction fix and the stricter acceptance lookups): **all ten jobs green.** No failure was routed in either round.

## Friction

- **Step 1 / "Understand the feature":** nothing asks the orchestrator to check new examples against the existing rules of the same file. The #137 contradiction surfaced only after QA had wired it.
- **Step 7 found a real bug after a green CI run.** Without the review, it would have shipped.
- **Tool-level friction:** chained `cd … && git …` commands were refused by the worktree guard twice, and one refusal also dropped an appended heredoc with no error. Separate commands from the worktree root avoided it.
- **Background "waiting" notifications from agents** whose own wait loops finished after they reported. These were noise only.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 2 | 90 | 325k | ~27 min |
| backend-engineer | 1 | 2 | 306 | 489k | ~128 min |
| frontend-engineer | 1 | 0 | 131 | 283k | ~45 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | ~2 × 45 min CI |
| book reviewer (step 3) | 1 | 0 | 10 | 131k | ~2 min |
| code reviewer (step 7) | 1 | 0 | 18 | 158k | ~2.5 min |

The backend dominated: one dispatch writing three layers plus a migration on a heavily shared aggregate, and two later fix rounds. The largest avoidable cost was the second CI round, which a review run before the first dispatch would have folded into one.

## Suggested improvements

1. **Observation:** the new examples contradicted an existing rule in the same file. **Section:** step 1, first bullet list. **Change:** add "- Check every new or changed example against the other rules of its feature file (who may act, what is refused). Where two approved rules conflict, keep the older rule's actor or constraint and note the deviation in the design and the final report."
2. **Observation:** the review found a bug after a green CI run, which cost a second round. **Section:** step 6 / step 7 ordering. **Change:** in step 6, add "In auto mode, run step 7's code review while the first CI round runs, and fold its fixes into the next dispatch, so one CI round confirms both."
