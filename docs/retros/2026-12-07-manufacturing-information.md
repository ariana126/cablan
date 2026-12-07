# Retro: /develop-feature — Manufacturing Information (MI, «روش تولید»)

| Field | Value |
| --- | --- |
| Date | 2026-12-07 03:24 → 15:55 (+03:30), about 12 h 30 min wall clock |
| Invoked as | `/develop-feature specs/bom-registration/registring-mi.feature --auto --retro Also in scope (all approved, commit 5409657): specs/bom-registration/registring-product.feature, specs/bom-registration/registring-standard-bom.feature, specs/bom-registration/registring-bom.feature, specs/planning/registring-order.feature, specs/bom-analyzing/bom-dashboard.feature, specs/bom-analyzing/resampling-bom.feature, specs/bom-reporting/reporting-standard-bom.feature, specs/bom-reporting/exporting-standard-bom.feature, specs/bom-reporting/exporting-bom.feature, specs/bom-registration/product-tree.feature, specs/bom-registration/registring-material.feature, specs/bom-registration/registring-component.feature, specs/audit-logging/viewing-audit-log.feature. Design: docs/superpowers/specs/2026-12-07-manufacturing-information-design.md; ADR 0011; plan already written and committed: docs/superpowers/plans/2026-12-07-manufacturing-information.md (use it as step 1's plan, don't rewrite it).` |
| Mode | Auto (+ retro) |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer, both reviewers: inherited (no `model` override passed, no `model:` frontmatter) |
| Claude Code | 2.1.337 |
| Branch / commit | `wip/manufacturing-information` → squashed onto `main`; this run's feat commit |
| Feature | `specs/bom-registration/registring-mi.feature` (55 scenarios/examples/outlines) plus 13 changed features; whole suite 1121 scenarios |
| Supersedes | — |

## Shape of the run

- **Step 1** was not run inside the command: the design (brainstorming, with the product owner's answers), ADR 0011, the Gherkin and the plan were produced and approved earlier in the same session and committed (`5409657`, `30244b6`). The command was told to use them.
- **Steps 2 and 3 in parallel.** QA (Business Flow + Technical) and the backend's pure layers started together against the plan's pinned contract.
- **Step 3 book review** found 3 high-severity concurrency gaps (pinning races, a late pin overwritten by a stale save, MI edit not locked); all relayed except renaming the stored change key `standardBomMiCode` (stored data). Step 4 was sent in the same message as the fixes.
- **Step 5** ran (UI-voiced scenarios: MI page, menu, offers, similar MI). The orchestrator synced the contract first. The frontend agent did **no browser pass**: it had no browser tool and the dev backend had been down for 7 days.
- **Auto-mode decisions:** retire `brand-in-product-name.feature` and the `legacy-standard-boms`/`brand-backfill`, `order-backfill`, `tree-backfill` testing endpoints (one-time migrations that can't run on the new schema), removing their Gherkin (one rule in `registring-order.feature`, two examples in `product-tree.feature`); the Gherkin wins over the plan on report order; Persian digits in the standard-weights label (frontend rule) over QA's assumption; the MI menu stays restricted to MI writers.
- **Step 6**: four CI rounds on `wip/manufacturing-information` (CLAUDE.local.md flow), never `run-guardrails` locally (`CABLAN_HEAVY_CHECKS_IN_CI`).
- **Step 7**: one fresh reviewer on the whole diff (620 files). No critical findings; one real race (standard-BOM edit vs pinning) and four carry-over/locking hardening items, all fixed before round 4.
- **Step 8**: root `CLAUDE.md` by the orchestrator; each project's docs by its owning agent. The backend's docs pass found a real bug (the 409 schema's `recordType` enum lacked `ManufacturingInstruction`).
- **An infrastructure detour, not in the command:** the backend agent's image rebuild sat 87 minutes in `npm ci`. Root cause: v2rayA's transparent proxy redirects bridged-container traffic and UFW drops it on INPUT (`[UFW BLOCK] IN=br-… MARK=0x40`). The user applied a UFW `before.rules` mark rule; builds used `--network host` until then.

## Where the step-1 plan was wrong

- **Report row order.** Plan: standard-BOM report rows by `registeredAt` descending. Gherkin: «به ترتیب ثبت» — oldest first; and reversing the product-name sort reverses ties too (CI round 2).
- **Changing a standard BOM's MI.** Plan's `UpdateStandardBomDto` had no `manufacturingInstructionId`, so a validation 400 would precede the 409 the Gherkin expects. Built: optional field, 409 when in use, 400 `standard-bom-manufacturing-instruction-immutable` otherwise.
- **"At least one weight" on PATCH.** Plan kept the DTO's `ArrayMinSize(1)`; removing the only line of an in-use standard BOM then answered 400 before the in-use 409 (CI round 2). Moved into the domain.
- **The in-use check for line changes.** Plan said the System Admin may correct a standard BOM in use without confirmation; it did not say a changed **set of lines** is never correctable, so the handler let it through to line validation (CI round 1).
- **Problem types.** Plan named `manufacturing-instruction-component-not-found`/`-material-not-found`, `standard-bom-weight-missing`, `standard-bom-line-not-in-mi`. Built added `standard-bom-manufacturing-instruction-not-found`, `standard-bom-weight-repeated`, `…-immutable`, `mi-composition-duplicate-entry`, `mi-composition-entry-claimed-twice`, `manufacturing-instruction-composition-entry-not-found`. The orchestrator relayed one of these to QA as a **replacement** for the plan's pair; it was a different refusal, and QA asserted the wrong type until CI round 1.
- **`pinWaitingDailyBoms(tx, …)`.** Plan passed a transaction; the codebase joins the ambient one (`txHost`).
- **`GetCurrentStandardBomQuery`.** Planned; deleted as dead (`boms` reads `currentStandardBomId` from the MI read model).
- **Read models.** Plan omitted nullable `score`/`standardWeight` on the dashboard and `manufacturingInstructionId` on order lines and the daily-BOM register response; the report filter rename `standardBomMiCodes` → `miCodes` was not in the plan at all.
- **Retirements.** Plan scheduled one checkpoint (B7) for the brand feature only; two more testing endpoints and their Gherkin (order and product-tree carry-overs) turned out to be dead on the new schema, discovered only when the backend ran them.
- **Carry-over refusals.** Plan listed two (orphan daily BOMs with no matching code, digit collisions); the code review added two more (orders that would hold one MI twice; standard BOMs whose product/component/material is gone).

## Guardrails

| Round | Run | Result | Failures → owner | Fix landed |
| --- | --- | --- | --- | --- |
| 1 | 47760518519 | 9/10; acceptance 71 of 1121 failed | 65 automation → QA (report fixture never moved to MIs; stale request bodies; observer overwriting یاشار's last response; Persian thousands separator; waits); 4 backend → backend (line change on in-use standard BOM gave 400); 2 UI → frontend (MI code/product change offered correction); 2 Gherkin slips → orchestrator | yes, except below |
| 2 | 47776769615 | 9/10; acceptance 2 failed | report reverse-sort ties → backend (fixed); registring-standard-bom :210 → backend, **mislabelled by the orchestrator** as the "add a line" row | sort yes; :210 no (agent could not reproduce the wrong case) |
| — | (no CI) | — | :210 re-diagnosed from the living-documentation HTTP log: the **removal** row sent `weights: []`, DTO 400 | yes |
| 3 | 47796040408 | **10/10 green** | — | — |
| 4 | 47812347640 | **10/10 green** (review fixes + docs) | — | — |

First pass green: **no** (71 failures). The :210 scenario was routed three times: one real fix, one misdirected by the orchestrator, one on the actual cause — so it did not hit the three-fix cap on the merits, but only just.

## Friction

- **Orchestrator-authored Gherkin was never dry-run before approval** (Step 1; "Steps → 1"). Three slips reached the agents: a 9-cell header over 8-cell rows in `exporting-standard-bom.feature` (stopped the whole suite parsing), two offer scenarios missing the component/material preconditions (QA wrote a read-ahead `Before` hook to compensate), and an audit row describing a standard-length change on a standard BOM. All were fixed by the orchestrator **after** the user approved the Gherkin, inside wip commits.
- **Routing acceptance failures from the CI log alone** (Step 6). The log shows the assertion, not the HTTP exchange; the orchestrator mapped `feature:210` to the wrong outline row and sent the backend chasing an unreproducible case. The living-documentation artifact's `scenario-*.json` had the failing request and response all along.
- **QA's Technical layer was written blind and green only on dry-run** (Step 2). Dry-run proves step binding, not that a fixture still speaks the new contract; the standard-BOM report background fixture still posted product compositions and broke 24 scenarios.
- **"Waiting on background work" was taken at face value** (How this works). The backend agent sat in a hung `npm ci` for 87 minutes; only the user's question surfaced it. The orchestrator then wrongly told the agent the rebuild was unnecessary (the image bakes the Prisma client from `prisma/`).
- **No browser pass was possible** (Step 5). The frontend agent had no browser tool and no running dev backend; nothing in the dispatch anticipated that, and CI's accessibility and acceptance jobs became the only rendered check.
- **Heavy checks forced private infrastructure.** With `CABLAN_HEAVY_CHECKS_IN_CI` set, the backend ran its integration suite against throwaway Postgres containers it created and removed itself — useful (it caught real failures early), but invisible to the command's instructions (Step 3/4, Step 6).
- **Frontend TDD was not strict**: most of the app did not compile mid-change, so specs were written beside the code (Step 5, its agent's report).
- **Contract relay** (Step 2 parallel with 3): relaying the backend's deltas to QA mid-run worked, but one relay was wrong (above), and the plan's field names did not cover read-model nullability.

## Cost

Figures are as the `Agent` notifications reported them. Tool-use and duration figures are per resumed message except where noted; `Tokens` is the last `subagent_tokens` value reported, which appears to be the agent's context size rather than a running total.

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 7 | 664 | 346,686 | 2 h 52 min |
| backend-engineer | 1 | 11 | ≈ 680 (step 3: 331; step 4: reported cumulatively as 456 → ≈ 125; then 17, 21, 22, 12, 142, plus interim) | 127,573 (context compacted mid-run; peak seen 365,782) | ≈ 6 h 20 min (4,154 s + ≈ 7,878 s + 880 + 1,166 + 1,559 + 2,018 + 4,488 s) |
| frontend-engineer | 1 | 2 | 383 | 271,023 | ≈ 1 h 52 min (4,068 + 2,353 + 293 s) |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | 4 CI runs | — | round 1 44 min, round 2 40 min, round 3 52 min, round 4 44 min |
| book reviewer (step 3) | 1 | 0 | 24 | 154,760 | 2 min 16 s |
| code reviewer (step 7) | 1 | 0 | 41 | 214,065 | 3 min 35 s |

The backend dominated (pure layers, then infrastructure with three migrations and ~170 integration tests). The largest avoidable cost was the 87-minute hung build plus its aftermath, followed by CI round 1's 65 automation failures that a contract check on fixtures would have caught before any CI minute was spent.

## Follow-ups

- **Three backend refusals have no Gherkin scenario**, so no acceptance test reaches them: `mi-composition-duplicate-entry`, `mi-composition-entry-claimed-twice`, and `standard-bom-manufacturing-instruction-immutable` (changing the MI of a standard BOM no daily BOM is pinned to). Tracked in issue #146.

## Suggested improvements

1. **Observation:** a mis-mapped outline row cost a full routed fix. **Section:** Step 6, "Route each failure…". **Change:** add — "Before routing an acceptance failure, download the run's living documentation (`gh run download <run> -n living-documentation -D <dir outside the repo>`) and quote, in the routed message, the failing scenario's title, its outline row, and the last HTTP request and response from its `scenario-*.json`. Never route from the log's `feature:line` alone."
2. **Observation:** orchestrator Gherkin edits broke the suite's parse and missed preconditions. **Section:** Step 1, after "Do not edit it". **Change:** add — "If this session authored or edited any `.feature` file, run the cucumber dry-run over the whole suite (`npx cucumber-js --dry-run` in the acceptance-tests container) before the user approves it; a parse error stops every scenario."
3. **Observation:** Gherkin changed after approval with no record. **Section:** Step 10, Auto mode bullet. **Change:** add — "List every edit made to an approved `.feature` file after approval, with the scenario and a one-line reason, under 'Gherkin changed after approval' in the final report and in the `feat` commit body."
4. **Observation:** QA's fixtures passed dry-run but spoke the old contract. **Section:** Step 2 dispatch text. **Change:** append — "Before reporting, grep the Technical layer for every request field the plan removes or renames (list them in your report with zero remaining hits), and name every background fixture you did not touch with why it still holds."
5. **Observation:** an 87-minute hang was reported as 'waiting'. **Section:** How this works. **Change:** add bullet — "An agent that reports it is waiting on its own background work: if two notifications pass with no new output, check the process yourself (`ps -eo etime,args`) and, for a stalled build or install, kill it and tell the agent — don't wait."
6. **Observation:** no browser pass was possible. **Section:** Step 5 dispatch. **Change:** replace "then run the browser pass on the rendered page" with — "then run the browser pass on the rendered page if you have a browser tool and a reachable dev backend; if not, say so first and list the states CI's accessibility audits must cover instead."
7. **Observation:** one relayed contract delta was wrong. **Section:** Step 3, after the book review. **Change:** add — "Relay the backend's contract deltas to QA verbatim (quote the backend's report), never as your own summary."
