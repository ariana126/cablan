# Retro — inspection-monitoring-dashboard (issue #145)

| Field | Value |
| --- | --- |
| Date | 2026-12-06 17:17 → ~20:30 (+03:30), about 3¼ h |
| Invoked as | `/develop-feature acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature --auto --retro Every commit message must contain "Refs #145" and none may use closing keywords. The issue also asks for a UI redesign … Design reference attached to issue #145: <url>` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, the DDD reviewer and the code reviewer: all inherited (`claude-opus-5-5`); no `model` override passed |
| Claude Code | 2.1.337 |
| Branch / commit | `worktree-auto-issue-145-1bf6926d` (CI on `wip/issue-145`); this run's feat commit |
| Feature | `acceptance-tests/specs/quality-control/inspection-monitoring-dashboard.feature`, 16 scenarios + 1 outline of 4 examples (19 pickles) |
| Supersedes | — |

## Shape of the run

- Unattended session driven by the board automation; the Gherkin was the stakeholder-approved
  proposal from the issue, committed first as its own commit.
- Step 1: design and plan written without stopping. UI surface: **no scenario treated as
  UI-voiced** — every `When` is «… داشبورد پایش بازرسی را … مشاهده می کند», but what each pins is a
  backend computation, so the suite goes through the API; the page was still built from the
  issue's attached HTML reference and covered by frontend unit tests plus the accessibility gate.
- Steps 2 and 3 in parallel (the plan pinned every response field). Step 3 book review → six
  findings routed, two dropped (measuring "time since last visit" to `min(to, now)` contradicts the
  approved Gherkin; renaming `performedBy*` fields contradicts the pinned contract).
- Step 4 folded into step 3's single dispatch (auto: "all layers in one go").
- Step 5 after `make sync-api-contract`.
- Step 6 on GitHub (`CLAUDE.local.md`), dispatched as a WIP commit pushed to `wip/issue-145` from
  the worktree branch. Step 7's code review ran **while** CI round 1 was running, so its fixes
  needed a second CI round anyway.

## Where the step-1 plan was wrong

- The plan said QA would resolve ids "via `GET /qc-executions/filter-options` or existing helpers".
  QA reported "no such endpoint exists in the backend today" and used `GET users`; the backend
  agent, in the same run, declared the dashboard route "before `filter-options` and `:id`" — the
  endpoint does exist. Harmless here, but QA's claim went unchallenged in its report.
- "`Math.round` of averages" was underspecified: the backend first averaged gaps already floored to
  whole minutes; the DDD review caught the double rounding.
- "The reader only filters in SQL" was true in spirit, false in cost: the first implementation
  reused `matching()`, whose `lag()` window scans the whole history before the range applies. Only
  the code review caught it; the plan never said the dashboard must not reuse the history read.
- The plan's range semantics ("ISO instants, inclusive") left the minute's end unstated: the
  frontend sent `HH:mm:59.999`, the suite `HH:mm:00.000`. The code review caught the mismatch.

## Guardrails

- Round 1 (`47667994464`, WIP commit `cc7b3b2`): **all ten green on the first pass**. `gh run watch`
  exited 0 twice on GitHub API 502s while the acceptance job was still running — a polling loop on
  `gh run view … status` was what actually waited.
- Round 2 (`47675090155`): after the review fixes (backend reader, frontend four fixes, QA two
  fixes). Nine green, **Run integration tests red**: the backend's new integration case for
  `visitRecords` expected `performedByName: "نیکروش"` (the spec's `recordAt()` constant) for a
  row recorded through the real command, which snapshots the fixture user's name
  (`بازرس <id>`). Routed to backend-engineer (1st routed fix); test-only, no production change.
  It could not be checked locally: integration tests are CI-only on this machine.
- Round 3 (`47680090581`, commit `29a2729`): **all ten green**. Landed tree = this tree.

## Friction

- **Agents ran in the background despite `run_in_background: false`** being the instruction in "How
  this works" — the tool started them async regardless, so steps 2/3 and 5 were waits on
  notifications, not blocking calls. (How this works.)
- **The worktree-isolation guard refused compound shell commands** (`cd … &&`, a heredoc followed by
  `git add`, a `curl` into a fresh dir) — each had to be split into single commands. Not this file's
  concern, but it cost turns. (Step 1, writing the feature file.)
- **Step 7's review found a real performance problem after CI was green**, so the expensive CI round
  was spent twice. Running the code review before the first CI dispatch would have cost one round.
  (Steps 6 and 7 ordering.)
- The backend agent's "waiting on background checks" interim notifications arrived four times per
  dispatch; each is a wake-up with nothing to do. (How this works.)

- **A new integration test written on a machine that can't run integration tests** reached CI
  unrun and failed there on its first attempt — a whole CI round for a wrong expected string.
  (Step 6, "have the fixing agent confirm its own fix against a targeted, live check" — on this
  machine that check doesn't exist for integration specs.)
- Step 8: each agent updated its own project/module CLAUDE.md as part of its work (maintenance
  module, backend root, frontend, acceptance-tests); the root CLAUDE.md names no QC endpoint or page,
  so nothing there changed and `claude-md-improver` was not run separately.

## Cost

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 1 | 52 + 16 | 199,603 → 255,580 (as reported, cumulative) | 14 min + 5 min |
| backend-engineer | 1 | 2 | 75 + 18 + 18 | 243,842 → 367,729 (cumulative) | 38 min + 36 min + 49 min (as reported per segment) |
| frontend-engineer | 1 | 1 | 148 + 18 | 365,297 + 151,606 | 50 min + 16 min |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | 3 CI rounds, ~25–35 min each |
| book reviewer (step 3) | 1 | 0 | 10 | 112,811 | 1.4 min |
| code reviewer (step 7) | 1 | 0 | 21 | 231,877 | 2.6 min |

The backend dominated wall clock: three rounds, each ending in a full local lint/format/
architecture/swagger/unit pass in containers (~10+ min each). The largest avoidable cost was the
second CI round, caused by reviewing after the first dispatch instead of before.

## Suggested improvements

1. *Observation:* the code review found an Important issue after CI round 1 was green, forcing a
   second round. *Section:* "### 6. Guardrails" / "### 7. Review and refactor". *Change:* in step 6,
   before the first bullet, add: "**Run step 7's `superpowers:requesting-code-review` first** and
   route its Critical/Important findings before the first full guardrails run; step 7 then only
   re-reviews what changed since."
2. *Observation:* the plan's "inclusive" bound and "Math.round of averages" were read two ways.
   *Section:* step 1, the plan bullet. *Change:* append to "The plan breaks that into tasks per
   agent …": "Where a value is a time or a rounded number, the plan states its precision at both
   ends (e.g. `to` is the end of the stated minute, `HH:mm:59.999`; averages are taken on
   milliseconds and rounded once)."
3. *Observation:* a read query reused an existing reader whose window function scans all history.
   *Section:* step 1, design bullet on decisions. *Change:* add to the "decisions that are expensive
   to reverse" list: "for a new read over a growing table, which existing reader it may reuse and
   whether its cost must scale with the filtered range rather than with all history."
4. *Observation:* an integration spec written blind failed on its first CI run. *Section:* step 3's
   backend dispatch. *Change:* add to the dispatch: "Where `CABLAN_HEAVY_CHECKS_IN_CI` stops you
   running a new integration spec, trace each expected value back to the fixture or handler that
   produces it and say so in your report, so the orchestrator knows that spec has never run."
