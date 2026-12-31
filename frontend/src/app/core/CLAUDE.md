# core/: gateways, errors, session, roles, dates and files

Shared code without UI. A folder that belongs to one feature has its rules beside that feature: the table in the
[project file](../../../CLAUDE.md) says which.

## Gateways

- **Features never inject a generated service.** Each domain has a gateway here, which maps the API's all-optional
  responses to `App*` interfaces with every field present. A new endpoint is a gateway method with its spec, not an
  `HttpClient` call in a feature. Features may import request DTOs and enums from `api/model`.
- **Rebuild a request body from the model, never send `model()`.** Signal forms tag array items with bookkeeping that a
  strict server reads as extra properties.

## Server errors

- **Branch on `type`** (the `PROBLEM` vocabulary in `http/problem-details.ts`), never on `detail`. A 403 is matched by
  its status, since the contract gives it no `type`.
- **Every message is written here, in Persian; nothing echoes the API's text.** Two exceptions: the PM import's reason
  for each cell, and the QC folder's `equipment-retired`.
- **Each feature with a form has a `server-errors.ts`** that returns `ValidationError`s bound to a field or to the
  form's root. `features/materials/server-errors.ts` is the shape.
- **Every edit and delete mapper calls `recordHasDependentsMessage()` first**, and shows its sentence in the open
  dialog's alert. A spec flushes `recordHasDependentsBody()` (`http/testing/`).
- **`submit()` sends nothing while the server's last refusal stands on the form.** Where a retry with nothing edited
  makes sense, use `submitOrRetry` (`forms/`).
- **Dialogs still map a 403**, though the button that opened them is hidden from a role without the right: a role can
  change mid-session.

## Correcting a record in use

Only the System Admin may (`canCorrectRecordsInUse`). The dialogs save through `CorrectionConfirmation.save()`
(`ui/correction-confirmation/`).

- **The 409 `record-has-dependents` is the prompt.** The edit goes out without the flag first, and «تایید» sends it
  again with `applyToRelatedRecords`. Any other refusal is thrown to the dialog's own mapper.
- **`returnFocusTo` is a plain field, never an `app-searchable-select`**: focus opens its list, which covers the error a
  refused re-send shows. It isn't the submit button either, which is disabled while the save is pending.
- **`correctable` is the dialog's own judgement**: a change the correction doesn't cover gets the plain refusal.
- **`{ beforeConfirming }` is a step before the confirmation**, where `false` stops the save. **`{ impact }`** says what
  will be touched; the buttons never wait for it. **`{ change }`** puts a sentence of what changes before the message.
- **Retired equipment that nothing references answers `equipment-retired` instead**, so its dialog sends the System
  Admin's rename again with the flag directly.
- A spec signs in with `signInAs`, then uses `answerCorrectionConfirmation` or `askedToConfirm`
  (`ui/correction-confirmation/testing/`).

## Session

- **The token is in `localStorage`**, so any script on this origin can read it. The gain is a session that survives a
  reload and is shared by tabs. **If the API ever sets an `httpOnly` cookie, delete `SessionStore` outright.** Logging
  out in one tab leaves the others in.
- **`accessTokenInterceptor` attaches it.** A call that must go out without it opts out at the call site
  (`{ context: anonymous() }`), never by a list of URLs in the interceptor.
- **Expiry is judged by this browser's clock alone**: the token's lifetime (`exp - iat`) since it was received. Never
  compare `exp` with `Date.now()`, which logs out anyone whose clock runs fast. A token that can't be judged is expired.
- **Without a live session every URL goes to `/login`**, unknown ones too, so an outsider can't tell which pages exist.
  Only `/login` is unguarded.
- **Any 401 ends the session**, closes the open dialogs and goes to `/login?returnUrl=…`. Three exceptions: a request
  marked `SKIP_AUTH`, a token stored while the refused request was in flight, and a 401 during a navigation, which is
  the guard's.
- **The guard and the role checks are UX, not security**: the API enforces.
- **In a spec**: `localStorage.clear()` in `beforeEach`. Use `fakeAccessToken()`, since a bare string is dropped on first
  use as expired. `moveClock()` ages a session, with `vi.useRealTimers()` in `afterEach`. `signInAs(role, httpMock)` signs
  in as `guardedRoute` does.

## Roles and pages

- **The token carries no role.** `CurrentUserStore` reads it once per session, so a change of role reaches the API at once
  and the UI at the next reload or sign-in.
- **`identity/navigation.ts` says which pages a role reaches.** The drawer, the home page, the breadcrumb and
  `guardedRoute` all read it. A page opened from another, without an entry of its own, goes in that page's `within`.
- **A withheld page renders not-found in place, never a redirect**, which would prove that it exists. Only a page
  of a switched-off section redirects home (`switchedOnGuard`): it is off for every role, so that tells nothing.
- **`EVERYONE` means the BOM-side roles, not every role.** `OVERSEERS` is `EVERYONE` but the QC Inspector. `ANY_ROLE` is
  for home alone.
- **The Factory Manager reaches every page but `users` and the finance ones**, and has none of the System Admin's own
  powers.
- **«اطلاعات پایه» is always second to last and «مدیریت سیستم» last.** A new category goes in `WORK_AREAS`.
- **Home shows each role's `SHORTCUTS`, not the menu.** A new role needs a row there. Two labels differ from the menu's
  on purpose, as the stakeholders approved: «وضعیت تعمیرات و نگهداری» and «برنامه PM تجهیزات».
- **Home's markup must not change**, since browser tests outside this project rely on it: one `h1`, then one `<section>`
  per group, named by an `h2` that holds exactly the category's label. It holds only links, each named exactly by its
  shortcut's label.
- **`identity/permissions.ts` says which actions a role may take on a page it reaches.** Some functions admit the same
  roles and are still separate, so that neither moves with the other. Don't merge them.

## Numbers and search

- **A number a visitor reads is in Persian digits**: `formatPersianNumber` for a quantity, `toPersianDigits` for text that
  must not be regrouped, the `persianNumber` pipe in a template. Not `DecimalPipe`: Angular writes Latin digits under
  `fa`. There is no `LOCALE_ID` on purpose.
- **An identifier keeps Latin digits** (an order number, an MI code). One that a visitor types goes through
  `toLatinDigits` before it is sent.
- **The search folds letters and digits; never show or send the folded text** (`i18n/search-normalizer.ts`).

## Dates

- **Dates are Jalali.** An instant shows in the viewer's own time zone, except where the business states Tehran's
  (`formatTehranJalaliDateTime`).
- **A calendar date is not an instant.** A due date crosses HTTP as `YYYY-MM-DD`, Tehran's day. Convert it with
  `date/calendar-date.ts`, never with `new Date('2026-09-23')` or `toISOString()`: that is midnight in UTC, the day before
  anywhere west of Greenwich.
- **There is one calendar implementation, the date adapter's.** `jalali-datetime.ts` only formats.
- **`monthYearLabel: 'LLL uuuu'` is load-bearing** (`material/jalali-date-adapter.ts`): the adapter widens the month's name
  for that exact string only.
- **Never name `MatDatepickerIntl` or `MatPaginatorIntl` in `app.config.ts`.** Either pulls its whole component into the
  first bundle, over its budget. A datepicker outside `app-jalali-datetime-field` provides `PersianDatepickerIntl` itself,
  and every component with a `mat-paginator` provides `PersianPaginatorIntl` (ESLint checks the paginator's alone).

## Files

- **The API builds the Excel exports**, and names the file in `Content-Disposition`. No spreadsheet library here.
- **Two files are built here**: the PM dashboard's CSV, whose byte-order mark is what makes Excel read the Persian, and
  the QR stickers' PDF, whose libraries load only on a download.
- **Don't widen `allowedCommonJsDependencies`** in `angular.json`, or drop what it lists: `jspdf`'s optional parts need them.
- **`FileSaver` clicks a real `<a download>`. Keep it**: a browser test captures the download event. A page's spec
  substitutes `FileSaver`.

## Audit labels

They are in `features/audit-log/`.

- **A new record type or action needs an entry in every label map**: `RECORD_TYPE_LABELS`, `ACTION_LABELS`, the changes
  dialog's `ACTED_LABELS` and the page's `ACTION_KINDS`. Once it is in the gateway's `AppRecordType` or `AppAuditAction`,
  a missing one fails the typecheck.
- **Trap: a new field without a label fails nothing, and shows its raw key** (`field-labels.ts`).
- **Keep the labels nothing writes any more**: old entries still need them.
