# Retro — `/develop-feature` on product classification (issue #149)

| Field | Value |
| --- | --- |
| Date | 2026-12-15, ≈ 17:35 (CET) → 23:55, ≈ 6 h 20 min, 2 h 33 min of it CI rounds |
| Invoked as | `/develop-feature acceptance-tests/specs/bom-registration/product-classification.feature --auto --retro Every commit message must contain "Refs #149" and none may use closing keywords.` |
| Mode | Auto, in an unattended worktree session |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, and both `general-purpose` reviewers: inherited (no `model` override passed) |
| Claude Code | 2.1.348 |
| Branch / commit | `worktree-auto-issue-149-c4dd3c81`, CI on `wip/issue-149`; this run's feat commit |
| Feature | `product-classification.feature` (47 scenarios, new), with `product-tree.feature` (61) and `registring-product.feature` (49) changed around the same design |
| Supersedes | — |

## The shape of the run

- One design and one plan covered all three feature files; the two later files are verification runs.
- **Steps 2 and 3 ran in parallel**, with field names and problem types pinned in the plan. The backend
  wrote domain and application first, infrastructure in a second message.
- **Step 3's book review** covered domain and application.
- **Step 5**: no browser pass; the machine has no browser. The agent wrote accessibility audits for
  each new state, which first ran in CI.
- Between the backend's and the frontend's reports, QA ran 677 scenarios against a live backend with a
  stand-in that failed at the first browser action: 231 passed whole, 446 stopped there, none failed
  for another reason.
- **Step 6**: whole-diff review first, then three full CI rounds (the floor was `all`).
- **Step 8**: the backend and frontend agents drafted replacement passages outside the repo and the
  orchestrator applied them with a script; QA edited its own file. `claude-md-improver` was not invoked.

## Where the step-1 plan was wrong

- **The refusal order.** The plan put the changed record's own taken name before the clash of product
  full names. An approved scenario (renaming «CCA» to «مس») expects the clash. Corrected in the plan
  and pinned by a spec.
- **Reordering attributes with branch-specific lists.** The plan said allowed values "follow". The
  first implementation lost values and allowed forbidden combinations; the reviewer found it. The rule
  needed a new refusal the plan did not have, 409 `product-family-structure-incomplete`.
- **Locks of the new schema migration.** The plan stated them for the data migration only. The schema
  migration could deadlock with an old instance still serving, which the backend then reproduced.
- **Request size.** Adding an attribute sends a value for every product; at about 1000 products that
  passed Express's 100 kB default. Nothing in the plan bounded the request.
- **Removing an attribute** asks for confirmation in the finished UI; the plan did not say, and QA had
  assumed it did not.

## Guardrails

| Round | Run | Result |
| --- | --- | --- |
| 1 | [49633444557](https://github.com/ariana126/cablan/actions/runs/49633444557), full, 61 min | 7 of 10 jobs green. Unit tests: no acceptance-scope rule for the new feature folder (orchestrator). Accessibility: 5 of 287 (frontend: a long label over its select; an audit clicking before a branch rendered). Acceptance: 2 of 1186 (the same label; a `Then` reading an order number left from an earlier scenario, QA) |
| 2 | [49647740429](https://github.com/ariana126/cablan/actions/runs/49647740429), full, 46 min | 9 of 10 green. Acceptance: 1 of 1186, a race that round 1 had passed: a click on a select whose panel was still closing (QA) |
| 3 | [49659349717](https://github.com/ariana126/cablan/actions/runs/49659349717), full, 46 min | green, all ten jobs, 1186 of 1186 scenarios, none pending |

The first pass was not green. No failure needed a second fix.

## Friction

- **The acceptance-scope rule was found by CI** (step 6). `make run-unit-tests` at the root includes the
  selector's own test, but each agent runs its project's tests only, so nobody ran it before round 1.
- **The backend agent refused to edit `CLAUDE.md`** on the orchestrator's word (step 8), although the
  step allows it. Drafts in a fixed "Current / New" format worked well instead.
- **The orchestrator misread one failure** (step 6): it told QA a step hard-coded ORD-5001. The step
  reads a remembered number. QA checked rather than followed, and found the real gap.
- **Two races were invisible to every local check.** A dry-run binds steps and a unit test has no
  animation. QA settled the second by driving the real dialog in a throwaway headless Chromium: the old
  wait stuck 10 times out of 10, the new one 0 out of 70. The same could have been done before round 1.
- **`areas="all"` makes `ci-scoped.yml` ignore `paths`** (step 6). A fix-loop run meant for three
  feature files beside round 3 ran the whole suite instead. `paths` needs `areas` left empty.
- **A refused or repeated save in a dialog** was only found in review: signal forms send nothing while
  the last refusal stands. 28 other files call `submit()` the same way and were left alone.

## Cost

Tokens are summed over each agent's reports. Tool uses and wall clock are taken from the same reports;
some of those may be cumulative, so read them as approximate.

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 4 | 201 | 1,079k | 90 min |
| backend-engineer | 1 | — | 197 | 865k | 142 min |
| frontend-engineer | 1 | 3 | 141 | 878k | 69 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | 153 min |
| book reviewer (step 3) | 1 | 0 | 22 | 191k | 3 min |
| code reviewer (steps 6–7) | 1 | 0 | 45 | 366k | 5 min |

The CI rounds and the backend dominated. The largest avoidable cost was the second and third rounds:
every failure in them, and all but one in the first, came from code no browser had run before CI.

## Suggested improvements

1. **Root unit tests before the first round** (step 6). Add: "Before the first dispatch run
   `node --test scripts/acceptance-scope/select.test.mjs`; a new module or feature folder needs a rule
   in `areas.json`, and only this test says so."
2. **A throwaway browser for new locators** (step 6, before the first round). Add: "Where the suite is
   CI-only, have `qa-engineer` drive each new dialog once in a throwaway headless Chromium container
   before the first round: open every select twice in a row, and click every field whose label is data."
3. **Schema migrations too** (step 1 checklist, "Bulk writes"). Add: "State the locks of every
   migration, the schema ones included, and what an old instance can still write between two of them."
4. **Request size** (step 1 checklist). Add: "For a request that carries one entry per existing record,
   its size at the largest realistic count, against the server's body limit."
5. **Docs authorization** (step 8). Replace the last bullet's "`SendMessage` it, and say outright that
   it is authorized" with "`SendMessage` it for a draft outside the repo, each change as the exact
   current passage and its replacement, and apply the draft yourself".
6. **Fix-loop runs** (step 6, the scoped-run bullet). Change "`paths` plus `acceptance-only` gives a
   quick answer" to "`paths` plus `acceptance-only`, with `areas` left empty (`all` overrides
   `paths`), gives a quick answer".
