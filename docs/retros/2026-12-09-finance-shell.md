# Retro — `/develop-feature` on the finance shell (area 0)

| Field | Value |
| --- | --- |
| Date | 2026-12-08 22:40 → 2026-12-09 ~03:30 (+03:30), ≈ 4 h 50 min |
| Invoked as | `/develop-feature acceptance-tests/specs/finance/viewing-proformas.feature --auto --retro Design: docs/superpowers/specs/2026-12-08-finance-sales-receivables-big-picture-design.md (area 0) and ADR 0012; plan: docs/superpowers/plans/2026-12-08-finance-shell.md (contract pinned there). Also covers the new examples in home/role-based-home-page.feature and authentication/registring-user.feature.` |
| Mode | Auto |
| Orchestrator model | Opus 5.5 (`claude-opus-5-5`) |
| Subagent models | qa-engineer, backend-engineer, frontend-engineer: inherited (no `model` override passed); book reviewer and code reviewer (`general-purpose`): inherited |
| Claude Code | 2.1.339 |
| Branch / commit | `wip/finance-shell` (CLAUDE.local flow), squashed onto `main`; this run's feat commit |
| Feature | `acceptance-tests/specs/finance/viewing-proformas.feature` — 1 example + 2 outlines (9 scenarios); plus 2 new examples in `home/role-based-home-page.feature`, 1 changed example there, and 2 personas added to 4 outlines of `authentication/registring-user.feature` |
| Supersedes | — |

## The shape of the run

- **Step 1** was not run inside the command: the brainstorm that preceded it produced the
  big-picture design, ADR 0012, the area-0 plan (contract pinned) and the approved Gherkin, all
  committed before `/develop-feature` started. No per-feature `<feature>-design.md` was written; the
  big-picture design's area 0 plus the ADR stood in for it. UI surface: UI-voiced scenarios ⇒ UI built.
- **Steps 2 and 3 in parallel** (QA and backend pure layers), as the plan pinned field names.
- **Step 3 book review**: 7 findings; 6 routed (start date as a port, explicit `customer | null`,
  domain-side start filter, unit named, port location, `FINANCE_ROLES`), 1 dropped (a
  `ProformaNumber` VO — YAGNI). Routed in the same message as step 4.
- **Step 4**: infrastructure, plus an unplanned add-on mid-step: an automated security-review hook
  flagged `trustServerCertificate: true`; routed as an optional pinned certificate.
- **Step 5**: frontend after `make sync-api-contract`; the orchestrator wired `deploy/staging/*`
  meanwhile (plan Task 5).
- **Step 6**: per `CLAUDE.local.md`, the wip-branch CI run instead of local `run-guardrails`.
- **Step 7** ran *while* CI round 1 ran; its fixes forced CI round 2.
- **Step 8**: root `CLAUDE.md` by the orchestrator; project/module CLAUDE.md files by their agents.
- Auto-mode stops: none taken; the one decision deferred to the user (the Nosa certificate for
  staging) is left for the by-hand staging check (plan Task 6), which is outside this command.

## Where the step-1 plan was wrong

- **Plan:** "Prisma role enum + migration (via `make migrate`)". **True:** `app_user.role` is a plain
  string; no migration was needed.
- **Plan:** the test stack's `FINANCE_START_DATE` is asserted by the background step; a
  `PUT /api/testing/finance/start-date` only "if QA asks". **True:** QA chose the endpoint (a step
  that only asserts an unreadable setting checks nothing), which in turn made the handler's
  constructor-injected `FinanceStartDate` wrong — it became a `FinanceStartDates` port read per
  request. The plan pinned a test-only fallback without pinning what it implies for the pure layers.
- **Plan:** "the suite's existing between-scenario reset clears it too". **True:** the reset knew
  only identity's hook; the backend generalised `PostTruncateHook` into discovered providers — a
  framework change the plan never mentioned.
- **Plan:** `LocalDate`. **True:** the codebase's date VO is maintenance's `CalendarDate`, which
  finance may not import; finance got its own.
- **Plan:** `customer: { detailCode: string | null; name: string | null }` in the domain.
  **True:** the reviewer made it `customer | null`; the HTTP shape stayed as pinned.
- **Plan:** guard "redirects to home" for a wrong role. **True:** the app's rule is a not-found page
  in place; kept for the wrong-role case, redirect only for the toggle-off case.
- **Plan:** Nosa TLS with an unverified certificate, accepted. **True:** two reviews escalated it —
  pinned CA first, then "refuse to start unless `NOSA_TLS_INSECURE=true`".
- **Unforeseen:** OpenAPI generation depends on `FINANCE_ENABLED` (module not imported when off), so
  the backend added `every-feature-on.ts` to keep the spec identical on every machine.

## Guardrails

| Round | Run | Result | Routed |
| --- | --- | --- | --- |
| 1 | CI 48172822858, 57 min | **10/10 green first pass** | — |
| 2 | CI 48183724594, 46 min (after step-7 review fixes) | 10/10 green | — |

`make fix-violations` ran locally before each round (~10 min each); both clean.

## Friction

- **Step 7 after step 6 cost a full CI round** (46 min): the review's fixes landed after round 1 was
  already green. (§6, §7 ordering.)
- **Step 6 still says "`make run-guardrails`"**; on this machine it refuses, and `CLAUDE.local.md`
  overrides it. Worked because the orchestrator knew; a fresh reader of this file would not. (§6.)
- **Step 10 assumes the design and plan are still uncommitted**; here they had been committed in the
  brainstorm before the command started, so commit 1 had nothing in it. (§10.)
- **Interim "waiting on lint" notifications**: the backend and frontend agents stopped ~10 times on
  their own background `make` runs; each woke the orchestrator for nothing. (How this works.)
- **ts-jest does not type-check here** (backend finding): a spec naming a not-yet-existing enum
  member passed. `nest build` / lint is the real check. (Steps 3–4, backend dispatch.)
- **Step 3's book review returned before step 4 was dispatched**, so its fixes and the
  infrastructure went in one message — efficient, but the review never saw the infrastructure; the
  step-7 review caught the security default there. (§3.)
- **Commit trailer**: §10 says `Claude Opus 5`; the session's attribution said `Claude Opus 5.5` — used
  the latter.

## Cost

Figures as the `Agent` results reported them. Tool-use and wall-clock fields were reported per
resume for some agents and cumulatively for others; values below are the last reported, marked
where summed.

| Agent / step | Dispatches | Messages | Tool uses | Tokens | Wall clock |
| --- | --- | --- | --- | --- | --- |
| qa-engineer | 1 | 0 | 55 | 183,230 | 14 min |
| backend-engineer | 1 | 3 | 75 + 9 (two resumes, as reported) | 342,189 | ≈ 2 h 27 min (sum of reports; overlapping) |
| frontend-engineer | 1 | 3 | 104 | 268,543 | ≈ 2 h 7 min (last report) |
| orchestrator (steps 1, 7, 8) | — | — | — | — | — |
| guardrails (step 6) | — | — | — | — | CI 57 + 46 min; local fix-violations ≈ 2 × 10 min |
| book reviewer (step 3) | 1 | 0 | 4 | 81,151 | 49 s |
| code reviewer (step 7) | 1 | 0 | 17 | 126,562 | 1 min 51 s |

The backend dominated, most of it waiting on its own lint and image rebuild (a new npm dependency).
The largest avoidable cost was CI round 2 (46 min), caused by reviewing after CI rather than before.

## Suggested improvements

1. **Observation:** step-7 fixes forced a second CI round. **Section:** §6/§7. **Change:** in §6,
   before the first bullet, add: "Run step 7's code review on the working tree *before* the first
   full guardrails round, and route its Critical/Important findings first; a review after a green
   round always costs a second round."
2. **Observation:** §6 names `make run-guardrails`, which refuses on machines with
   `CABLAN_HEAVY_CHECKS_IN_CI`. **Section:** §6. **Change:** replace "then `make run-guardrails`"
   with "then `make run-guardrails` — or, where `CABLAN_HEAVY_CHECKS_IN_CI` is set, the dispatched
   CI run `CLAUDE.local.md` describes; a refusal is not a failure".
3. **Observation:** design and plan were committed before the command started. **Section:** §10.
   **Change:** item 1 becomes "`docs(<feature>): design and plan` — the step-1 files, **if not
   already committed**; skip it otherwise".
4. **Observation:** the plan pinned a test-only fallback endpoint without its consequence for the
   pure layers. **Section:** §1 plan bullet. **Change:** add "For every test-only endpoint the plan
   allows (even as a fallback), state which domain/application value it changes at runtime — a value
   the tests can change is a port, not a constant."
5. **Observation:** ts-jest without type-checking let a spec pass on an `undefined` enum member.
   **Section:** §3 backend dispatch. **Change:** append to the dispatch: "ts-jest does not
   type-check here — confirm a new spec's red is a behaviour failure, and run `nest build` (or
   `make backend/lint`) before reporting."
