# The audit log

For `specs/audit-logging/`, its steps, `screenplay/audit-logging/` and `screenplay/ui/audit-log-page.ts`. The header
comment of each module gives its doors.

- **HTTP throughout**, but for «یاشار … بارگذاری گروهی … را برمی گرداند», which is about the button on the page.
- **The background's ten rows are ten real changes.** Whatever else they need, such as an account, the default family,
  an MI or an order, is made at `NOISE_INSTANT`, long before them, so that its own entries sort last
  (`audit-log-fixtures.ts`). A new prerequisite of a row goes there too, or it lands among the ten.
- **Lists are compared from the top, or by presence, never as a whole**, because that noise is always there.
  The exception is a table of staged entries: «فقط رویدادهای ردیف …» also checks that its other rows are absent.
- **A record id in the Gherkin is a placeholder**, translated to the real one. A precondition that replaces the record
  binds the placeholder again (`rebindRecordIdPlaceholder`).
- **«رویداد ویرایش», «… تایید» and «… بازگشت به در انتظار تایید» are the ones since a baseline**, taken just before the
  change (`approval-audit-fixtures.ts`). Without it, the background's older edit would answer.
- **An import lets a minute pass first**, so that it sorts after the background on the frozen clock.
- **«هیچ رویدادی …» checks the answer's status first**: a refused list is empty too. Where it says who may not see an
  entry, the precondition has already waited for that entry to exist.
- **A persona's own account is an entry too**, and at the same instant it could be «آخرین رویداد». Where a pro-forma's
  move is watched, their account is made a minute earlier (`finance/proforma-status.ts`).
- A note of several lines is one Gherkin cell, its lines joined by «؛ ».
- An entry no request can make any more, such as a standard BOM's «برند», is staged through
  `testing/audit-log/legacy-entries`. The shift scenarios stage theirs there too, at a Tehran instant, since only the
  instant matters.
- The background already registers «مسی» with «M-100», so a later «مواد اولیه "مسی" با کد …» edits it.
- «مواد اولیه … با کد … در سیستم ثبت شده باشد» is a precondition here and an outcome elsewhere, so the steps set
  `common/material-statement-context.ts`. The pro-forma ones set `common/proforma-audit-context.ts`.
