---
schema: 1
feature: finance-proforma-list-invoice-count
spec: docs/superpowers/specs/2026-12-28-finance-proforma-list-invoice-count-design.md
plan: docs/superpowers/plans/2026-12-28-finance-proforma-list-invoice-count.md
issues: [192]
branches: ["director/192-2b742ab1","wip/192-finance-proforma-list-invoice-count"]
outcome: landed
started: 2026-12-28T13:28:07.624Z
ended: 2026-12-28T15:50:40.010Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":14,"input_tokens":82,"output_tokens":16834,"cache_read_tokens":3821733,"cache_write_tokens":231042}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":61,"input_tokens":76,"output_tokens":19915,"cache_read_tokens":5492122,"cache_write_tokens":356805}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":55,"input_tokens":78,"output_tokens":20102,"cache_read_tokens":4043712,"cache_write_tokens":145739}
  general-purpose: {"dispatches":5,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":3,"input_tokens":48,"output_tokens":20693,"cache_read_tokens":1414585,"cache_write_tokens":482355}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":6,"input_tokens":32,"output_tokens":6906,"cache_read_tokens":1017372,"cache_write_tokens":156179}
ci:
  - {"run":52326563594,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 1
---

# Run: finance-proforma-list-invoice-count

## Lessons

Where the plan was wrong: it pinned a plain `<th>` over an end-aligned count, against `ui/CLAUDE.md`. The three older
figure columns had the same fault, so the amount would have read as the invoice count beside it. The frontend agent saw
it but followed the plan; both reviews raised it. CI has no check for it.

CI passed on the first run.

What to change:

1. A plan that adds a table column says how it is aligned, header included, and names `endAlignedColumns` for its spec.
2. A plan that adds a response field lists the specs that pin whole bodies (grep for a neighbouring field's name) and
   the stubs in `frontend/a11y/accessibility.spec.ts`: both were missing here.

## Notes from the tasks

- Task 1: the red run was reasoned from the code («ستون نیست»), not run: the suite refuses on this machine.
- Task 2: `finance.http.spec.ts` and `proforma-status.http.spec.ts` "compare whole response bodies and failed without"
  the new field; the plan didn't list them.
- Task 3: departs from the plan's plain `<th>`. The figures' headers («تاریخ», «اعتبار تا», «مبلغ نهایی (ریال)»,
  «فاکتورها») and the missing texts («ثبت نشده», «-») are `.cell-end`, as `ui/CLAUDE.md` asks.
- Task 3: the page was "not seen in a browser", and the accessibility suite was not run.
- `CLAUDE.md` files changed: none needed.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-28-finance-proforma-list-invoice-count.md
BASE of branch: 67ada84c. Branch: wip/192-finance-proforma-list-invoice-count (first branch director/192-2b742ab1)

## Pre-flight
| Pair / task | Checked | Found |
|---|---|---|
| 1-2 | step reads the page only; no shared file | clean |
| 1-3 | step looks up header «فاکتورها», literal «-», «2» after digit normalisation; page renders that header, «-» and «۲» | clean |
| 2-3 | ProformaView.invoiceCount integer required -> AppProforma.invoiceCount via `?? 0`; sync between | clean |
| 1 | tag removal, planned file deletion, step definition | clean |
| 2 | domain cases vs Set-size implementation | clean; page uses invoices.length, which differs from distinct count only if the source answers one invoice twice |
| 3 | header list, zero, copy | clean |

Ruling: page handler keeps `invoices.length` as the plan says — the port promises one entry per invoice and pro-forma — costs a list/page mismatch only if the source breaks that promise.
Task 1: complete (commits 67ada84..ae3cc27, review clean). Agent a7509b1ee9a5fb3bc
minor (deferred): Task 1 — ragged comment wrap at invoice-conversion.steps.ts:60-61
Ruling: the red run was reasoned from code, not run — heavy checks refuse here, a red CI round buys little — costs nothing if the final CI run is green on both scenarios.
Task 2: in progress, base ae3cc27, agent a6d4ecc3950d436a5
Task 2: implemented 7172234d (DONE_WITH_CONCERNS, observations only: 2 http specs pin whole bodies and got invoiceCount: 0). Contract synced in next commit.
Task 3: in progress, base = the sync commit
Task 2: complete (commits ae3cc27..7172234, review clean)
minor (deferred): Task 2 — page counts rows, list counts distinct references; can differ only if the source breaks its one-entry-per-invoice promise
Task 3: implemented 5a621f31 (concerns: not seen in browser; plain th on an end-aligned column, as neighbours)
Task 3 review: Important — end-aligned count under a start-aligned header (plan-mandated). Final review: same + a11y stubs, class comment, page-object comment (minors). No other findings.
Ruling: override the plan's plain <th>: all four end-aligned columns of the list (تاریخ, اعتبار تا, مبلغ نهایی, فاکتورها) get .cell-end headers, and their "missing" text .cell-end too — ui/CLAUDE.md requires it and the new column makes the amount readable as an invoice count — costs only a desktop alignment change on three older columns.
Fix wave (single, task 3 + final review) dispatched on base 5a621f31: agent a1892124ba3e81758 (frontend), a7509b1ee9a5fb3bc (two comments)
Task 3: complete (commits dcbe2b9..1a03ec2, fix round 1, re-review clean)
Final review: clean after the one fix wave (0631072, 1a03ec2).
