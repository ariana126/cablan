# Maintenance findings

To dismiss a finding, set its status to `dismissed`. Keep every line in the table; write `\|` for a bar.

| ID | Check | Title | Place | First report | Status |
| --- | --- | --- | --- | --- | --- |
| lessons-2026-12-27-finance-profo-4550e088 | lessons | Root `CLAUDE.md`, design checklist: "for work that reads Nosa, the plan says how the build session gets the login, or the design finds the columns itself". | 2026-12-27-finance-proforma-items.md | 2026-12-28 | open |
| lessons-2026-12-27-finance-profo-ffb1a79b | lessons | The full accessibility audit has 637 tests and takes about 45 minutes on this machine. Give it an hour: a first run was cut off at 1,700 seconds. | 2026-12-27-finance-proforma-items.md | 2026-12-28 | open |
| lessons-2026-12-27-finance-profo-4043d2c4 | lessons | `frontend/a11y/accessibility.spec.ts`, "new family dialog, refused without a name": three of its four variants failed (the other 634 checks passed). It fails on `main` without this feature too: `chooseOption` clicks an option of the list that is still closing. Wait for the first list to close. | 2026-12-27-finance-proforma-items.md | 2026-12-28 | open |
| lessons-2026-12-27-finance-profo-7edc73ce | lessons | maybe an open check: The plan asked for a comparison with a discounted pro-forma and one with an addition or deduction. Nosa has neither, so those columns are untested on real data. | 2026-12-27-finance-proforma-items.md | 2026-12-28 | open |
| lessons-2026-12-27-finance-profo-68de32bc | lessons | maybe an open check: Task 3: "Nosa's printed pro-forma or its screen: never compared." Task 6, the check on staging, is open. | 2026-12-27-finance-proforma-items.md | 2026-12-28 | open |
| lessons-2026-12-27-run-records.m-27824778 | lessons | Root `CLAUDE.md`, design checklist: "a design that rests on how past sessions or data look is checked against several of them, not one". | 2026-12-27-run-records.md | 2026-12-28 | open |
| lessons-2026-12-27-run-records.m-0f735c28 | lessons | `.claude/hooks/guard-generated-files.sh`: its exact-path rules don't fire for a worktree's files when `CLAUDE_PROJECT_DIR` is the main checkout. Work happens in worktrees, so this matters. | 2026-12-27-run-records.md | 2026-12-28 | open |
| explored-approve-unseen-weights | explored | A reviewer can approve daily BOM weights that changed after their page loaded, and an old page can undo a correction | backend/src/modules/boms/infrastructure/http/controllers/bom/bom.controller.ts | 2026-12-28 | open |
| explored-session-end-loses-form | explored | A form that is open when the one-hour session ends closes without a word and loses what was typed | frontend/src/app/core/http/access-token-interceptor.ts | 2026-12-28 | open |
| security-shared-rate-limit | security | Everyone behind the proxy shares one sign-in limit and one request limit | backend/src/configure-app.ts | 2026-12-28 | open |
| explored-500-cause-not-logged | explored | The cause of an unexpected server error is never logged | backend/src/framework/infrastructure/http/exception.filter.ts | 2026-12-28 | open |
| explored-bom-missing-material | explored | A daily BOM can be saved without one of its MI's materials and then scores as a perfect match | backend/src/modules/boms/application/service/bom-composition.factory.ts | 2026-12-28 | open |
| explored-inspector-deletes-approved-bom | explored | A QC inspector can delete an approved daily BOM, and the audit entry doesn't say it had been reviewed | backend/src/modules/boms/application/commands/delete-bom/delete-bom.handler.ts | 2026-12-28 | open |
| explored-no-own-password-change | explored | Only the System Admin can change a password, and the API sets no minimum length | backend/src/modules/identity/infrastructure/http/controllers/ | 2026-12-28 | open |
| explored-username-outer-space | explored | A username can be saved with a space at its end and then fails at sign-in | backend/src/modules/identity/domain/value/username.vo.ts | 2026-12-28 | open |
| security-login-timing | security | Sign-in answers faster for a username that does not exist | backend/src/modules/identity/application/commands/login/login.handler.ts | 2026-12-28 | open |
| performance-child-tables-without-index | performance | Five child tables have no index on their parent's ID, nor two of them on the component and material | backend/prisma/schema/ | 2026-12-28 | open |
| performance-customer-list-growth | performance | The customer list's work grows with customers times documents | backend/src/modules/finance/application/queries/list-customer-accounts/list-customer-accounts.handler.ts | 2026-12-28 | open |
| performance-nosa-reads-in-turn | performance | Finance pages wait for Nosa one query at a time | backend/src/modules/finance/application/queries/ | 2026-12-28 | open |
| performance-folder-code-loop | performance | Changing a folder's code runs many queries per product under a lock | backend/src/modules/products/application/commands/edit-product-folder/edit-product-folder.handler.ts | 2026-12-28 | open |
| code-quality-unused-get-boms | code-quality | GET /boms returns every daily BOM in full and no screen uses it | backend/src/modules/boms/application/queries/list-boms/list-boms.handler.ts | 2026-12-28 | open |
| disk-anonymous-volumes-left | disk | Starting a stack seems to leave unused Docker volumes behind each time | backend/Makefile | 2026-12-28 | open |
| docs-adr-0003-modules | docs | ADR 0003 lists modules that no longer exist and leaves out three that do | docs/adrs/0003-modular-monolith.md | 2026-12-28 | open |
| docs-adr-0002-integration-deploy | docs | ADR 0002 is out of date on integrations and on how a change is deployed | docs/adrs/0002-architecture-characteristics.md | 2026-12-28 | open |
| docs-adr-0001-template | docs | ADR 0001 points to a template that isn't there | docs/adrs/0001-record-architecture-decisions.md | 2026-12-28 | open |
| docs-acceptance-wait-until | docs | Two waits in the acceptance tests break the rule of their CLAUDE.md | acceptance-tests/screenplay/bom-registration/mi-form.ts | 2026-12-28 | open |
| sessions-random-acceptance-failures | sessions | Three acceptance runs of one commit each failed on another scenario, and the fourth passed | CI run 50215911036 | 2026-12-28 | open |
| sessions-lint-polling | sessions | Backend lint takes longer than an agent waits for a command, so agents keep checking on it | backend/package.json | 2026-12-28 | open |
| sessions-acceptance-log-size | sessions | Acceptance job logs are so large that reading a failure is slow | .github/workflows/ci.yml | 2026-12-28 | open |
