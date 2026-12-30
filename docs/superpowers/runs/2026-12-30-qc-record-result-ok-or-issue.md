---
schema: 1
feature: qc-record-result-ok-or-issue
spec: docs/superpowers/specs/2026-12-30-qc-record-result-ok-or-issue-design.md
plan: docs/superpowers/plans/2026-12-30-qc-record-result-ok-or-issue.md
issues: [201]
branches: ["wip/201-qc-record-result-ok-or-issue"]
outcome: landed
started: 2026-12-30T10:00:02.666Z
ended: 2026-12-30T12:34:48.468Z
agents:
  main: {"dispatches":1,"models":["claude-opus-5-6"],"active_minutes":32,"input_tokens":114,"output_tokens":31033,"cache_read_tokens":8536281,"cache_write_tokens":167141}
  backend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":64,"input_tokens":108,"output_tokens":48384,"cache_read_tokens":9327138,"cache_write_tokens":429419}
  frontend-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":38,"input_tokens":86,"output_tokens":56099,"cache_read_tokens":8075773,"cache_write_tokens":252379}
  general-purpose: {"dispatches":4,"models":["claude-opus-5-6","claude-sonnet-5-6"],"active_minutes":6,"input_tokens":62,"output_tokens":42998,"cache_read_tokens":2768757,"cache_write_tokens":636051}
  qa-engineer: {"dispatches":1,"models":["claude-sonnet-5-6"],"active_minutes":21,"input_tokens":54,"output_tokens":39156,"cache_read_tokens":3597267,"cache_write_tokens":574812}
ci:
  - {"run":52744997335,"workflow":"CI","result":"success","minutes":18}
fix_rounds: 3
---

# Run: qc-record-result-ok-or-issue

## Lessons

- An agreed scenario let the line inspector view the records, which an older rule denies. Check the actor of every new
  example against the access rules while designing. A step that reads as the System Admin would have hidden it.
- The plan pinned the error field `activities.<i>.notes`, but the API reported nested failures under the body's own
  property. Try a pinned error path against the real API while designing.
- The spec said "no new frontend label" for the audit log. That holds for types and actions, but a new audit **field**
  needs a label as well.
- No task review noticed that the last screen before recording hid the chosen result; the whole-branch review did.
- CI failed once in `reporting-standard-bom.feature`, unrelated: its step reads the list once while it reloads. Only that
  shard was re-run. The step should wait for the list.
- Accessibility was run locally, as CI skips it.

## Notes from the tasks

- An agreed scenario changed while building, on the business's answer: مصطفی views the old record, not نیکروش, whom an
  older rule denies the records.
- Beyond the plan: an opt-in full path for nested validation errors (`validation-problems.ts`), without which
  `activities.<i>.notes` could not be answered; audit labels for `result`; the result shown in the submission dialog.
- Task 4: "The recording dialog's table is now always stacked into one card per activity, on desktop too, because the
  dialog is narrower than 40rem."
- Task 4: "Material's single-selection indicator is hidden; the chosen toggle shows its own check icon above its label."
- Task 4: other toggle groups probably clip their focus ring; not checked, not changed.
- Documentation changed: `backend/CLAUDE.md`, and the files of the maintenance module, `qc-executions`, `qc-inspection`
  and the acceptance area `quality-control`.

## Ledger
<!-- ledger -->

# SDD ledger — plan: docs/superpowers/plans/2026-12-30-qc-record-result-ok-or-issue.md
Branch wip/201-qc-record-result-ok-or-issue, base 7de2ea4a. Issue #201. Spec reachable.

## Preflight
| Pair / task | Produces vs consumes | Found |
|---|---|---|
| T1-T4 | markup: toggle group named by activity, textarea «توضیحات {activity}», mat-error | agree. T1 is red until T4 |
| T1-T2 | request `result` optional, response `result` required | agree |
| T2-T4 | contract through T3 sync | agree |
| T1 self | removes this task's pending file, but the old-record step is also pending in qc-dashboard-reported-issues.planned.steps.ts | conflict: ambiguous step |
| T1 self | "running the feature fails" step | acceptance runs are CI-only on this machine |
| T2 self | integration test (step 3), "run them" | integration tests are CI-only here; local = unit + lint |
| T4 self | tests vs code | agree |

Ruling: T1 also removes #202's literal pending copy of «پیش از امکان ثبت نتیجه …» — #202's spec says so — cheap to undo.
Ruling: red run of T1 = check-steps + lint + typecheck; integration test of T2 proven in CI — heavy checks refuse here — a failure shows up later, in CI.
Task 1: implemented dc6f4146 (agent a37c633df8e245f0e). Under review.
Question asked to the business (#201): old-record scenario has نیکروش view records, older rule denies them. Pending answer; until then the step reads as System Admin. When answered: fix feature text and make the step read as the actor.
Task 2: dispatched, base dc6f4146.
Task 1: review approved, no Critical/Important. Minors to fix together with the answer to the question (same agent): count every textbox in the dialog (qc-submission EnsureNotOfferedToWriteQcNotesFor); WaitUntil on aria-checked in ChooseTheResult; shared locator helpers in qc-inspection-page; rename ChooseTheQcResult -> ScanAndChooseTheQcResult; wrap comments; stray blank line in CLAUDE.md.
Question accepted by director; waiting for the answer.
ANSWER (#201, business): access unchanged; old-record scenario's actor نیکروش -> مصطفی (agreed text; only that word). Spec updated by main session. TODO once Task 2's agent is done: resume a37c633df8e245f0e to change that word, make the step read AS THE ACTOR (no admin behind the scenes), and fix the Task 1 minors.
Task 2: implemented 939a1cfa (agent a39eb9b823b33cb89), base 0dc47ec8. Under review. Integration spec proven only in CI.
Ruling: opt-in nested validation path in framework accepted — the pinned `activities.<i>.notes` needs it — cheap to undo.
Ruling: T4 also labels audit field `result` and its values — audit log would show raw `ok`/`issue` to Persian readers — small extra scope.
Need `make backend/build` before generate-swagger/fix-violations (shared image has the old Prisma client).
Task 1 fix (answer + minors): resumed a37c633df8e245f0e, base 939a1cfa.
Task 2: review: spec ok; the 1 Important (audit label) is frontend work -> goes in T4's dispatch. Minors 1-3 (mixed nested failure dropped, QcResult type in DTO, formatting) -> resume a39eb9b823b33cb89 after the QA fix.
Task 1: complete (dc6f4146, 836953e3; fix diff read by main session, clean but one slip). Open minor for the next QA round: ui/qc-inspection-page.ts, choiceOf/notesLabelOf were inserted between recordingDialogOf's doc comment and its const; move them above the comment.
Task 2 fix round: resumed a39eb9b823b33cb89, base 836953e3.
Task 2: complete (939a1cfa, b5c32ca1; fix read by main session, clean).
Task 3: complete (contract synced).
Task 4: dispatched, base = the sync commit.
Task 4: implemented d3ecd2aa (agent afb53f8e4d09db078), base 9860ff71. Under review.
minor (deferred): other toggle groups (/qc-executions, PM overview, sales plan) probably clip the focus ring; outside this task. For the report as a technical note.
Task 4: complete (d3ecd2aa, approved). Minors for the final fix wave: qc-equipment-checklist.spec.ts:104 double whenStable without comment; :188,203 context.root.remove() not in cleanup; field-labels.ts:128 punctuation.
Final whole-branch review: dispatched.
Final review (d3ecd2aa): ready with fixes. Fix wave base d3ecd2aa: frontend afb53f8e4d09db078 (Important 1: result in submission dialog; 3 spec/comment minors), QA a37c633df8e245f0e (misplaced comment).
Ruling: the submission dialog shows each activity's result — not in the spec, but the inspector can't correct a record afterwards — cheap to undo.
minor (deferred): backend comments still say "ticked" (record-qc-executions.command.ts:6, QcActivityToRecordDto) -> do in #202's backend task.
Note for report: during a deploy the new frontend may briefly be ahead of the backend; sendings are refused, nothing wrong recorded.
CI run 52744997335 (22a58088): all green but shard 3, reporting-standard-bom.feature (MI list read once while reloading -> []). Outside this branch's changes; re-running failed jobs. Technical note for the report: that step should wait. Local accessibility run going.
CI run 52744997335: success on the second attempt (only shard 3 re-run). Local accessibility: every QC state passed; rest finishing.
