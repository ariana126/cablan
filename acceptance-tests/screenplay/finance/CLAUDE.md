# Finance («مالی»)

For the features in `specs/finance/`, their steps, `screenplay/finance/` and the finance page objects in
`screenplay/ui/`. The header comment of each module here gives its doors and names the design and the plan that
pin its HTTP and markup contract: **read it before changing that area.**

Comments call the areas by number: 0 viewing-proformas (`proforma-list.ts`), 1 proforma-status,
2 settlement-terms, 3 invoice-conversion, 3b invoices-without-proforma, 4 receipts-and-credit, 5 cheques,
6 sales-cash-plan, 7 sales-returns, 7b agreement-changes, 8 follow-up, customer-statement and cheque-list.
receipt-triage has no number.

## Doors

- **UI** for the plain `When`s and for every `Then` about what a page shows.
- **HTTP** for preconditions, for every «تلاش …», and for facts about the record. Facts are read through
  `performAsAnObserverOtherThanTheActor`, so the refusal that a later «پیغام خطای …» judges survives.
- **Nosa's side goes through the test stack's `testing/finance/*` endpoints**, only in `sales-documents.ts`. The
  suite never touches Nosa.

## Nosa's side

- **Each `testing/finance` call replaces everything of its kind**, so a step resends the scenario's whole set.
  «… زیر در نوسا ثبت شده باشند» adds to what the background put there.
- **Never reorder a set, and delete only the last pro-forma seeded.** A pro-forma's reference is its position,
  so any other change hands its record in Cablan to another one. A receipt line's reference has its place in the
  voucher.
- **A customer has one name per detail code.** A record moved to another code takes that code's name, or two
  accounts share a name and «حساب مشتری "…"» can't tell them apart.
- **«دریافت‌های زیر …» also allocates its receipts to sales**, since every feature but receipt-triage speaks of
  receipts sales already has. «… و هنوز تعیین تکلیف نشده باشند» leaves them pending. A voucher's cheques are other
  receipts than its line, so «چک‌های دریافتی زیر …» gives them what the voucher was seeded as
  (`sales-documents.ts#AllocateToSalesWhatIsTheirsIn`). Never seed one voucher both ways.
- **Every decision on a receipt moves the version of all its customer's rows**: read the list again before the
  next, or count up. A 409 in a precondition is a bug in the step.
- **Sales' reads don't show a receipt that isn't allocated to it**, one moved to another code included: take its
  reference from the triage (`receipt-decisions.ts#theReceiptInTriage`).
- The start date is set in every scenario: no endpoint reads it back, so a check of it would prove nothing.
- **Look references up by number, and never build one.** Receipts, returns and invoices are also noted when found,
  because Nosa may drop them later and their number then reads «-».

## Writes and refusals over HTTP

- **A «تلاش …» sends a body that is right in all but what the scenario names**, with the version read just before,
  and requires a 4xx. The server's checks run in a fixed order, so a stale version or a missing reason would
  refuse it first, for the wrong reason. For a conversion whose proposal is itself refused, send empty `firm` and
  `shrinks`: the DTO accepts them, and the refusal of the proposal comes before the rows are checked.
- **A proposal's rows of 0 are not sent**: the API refuses them.
- **What a persona noted in «… دیده باشند» is what their next write sends.** A noted version or proposal is spent
  by that write. Area 1's noted status isn't: it stays for the scenario.
- **Voiding, closing and replacing send the amounts the person saw** (`expectedToCredit`, `expectedReleased`). Without
  them the write is refused, but only once there is money to free, so a simple scenario won't show the mistake.
- **A «تلاش …» that «تعهدات پیش‌فاکتور … تغییری نکرده باشد» may follow calls `noteTheObligationsBeforeTheAttempt`
  first.** One that «پیغام خطای تغییر توسط کاربر دیگر» may follow sets `common/stale-write-context.ts`.
- «… نداشته باشد» in a `Given` is mostly checked, not arranged: the truncated database already makes it true.

## Reading the pages

- **After «ثبت», wait for the dialog to close and for the page to show the change.** Where the page would look the
  same either way, the step finds a sign that can't: an invoice's terms saved again show only in its «سابقه».
- **The rows from before a filter, a search or a new range look like an answer.** The sales plan keeps the old
  answer on screen while it loads, and other filters send no request. Wait for the rows or periods asked for.
- **An absence must not pass on a page that hasn't answered.** Require the answer first, and let a missing row or
  column fail rather than read as "none". Some of area 8's reads also fail at ten rows, a full page (`onOnePage`).
- **Some records are missing from their list on purpose, so their page is opened by its address**: the account of a
  customer known only through an invoice without terms, and an invoice issued wholly from pro-formas.
- **A terms dialog opens with the saved rows, and picking a payment method already chosen drops it.** Pick only those
  that differ.
- **Opening one follow-up group may close another**, and a closed group's rows can't be read: read each before the next.
- «… را آغاز می کند» leaves its dialog open, and the `Then`s read that dialog. The page behind it is hidden from
  role locators.
- In a row of the sales plan «—» is compared as it is. In its details and decisions «—» and «-» are the same.
- **A page's facts are read pairwise from every `<dt>` and `<dd>` on it.** On an account's page, read them only
  while no dialog with a `<dl>` is open.

## Sentences that several features say

- **Each page's messages are written out**, never one generic step
  ([why](../../CLAUDE.md#rules-every-area-shares)). A named refusal, such as «پیغام خطای لزوم ذکر دلیل», has one definition, in the
  first area that needed it. The later step files' headers say where.
- «آن» is the last pro-forma a precondition named (`rememberThatProforma`), so a new precondition calls it.
- «سابقه آن …» reads the page that was opened last (`common/finance-page-context.ts`): every step that opens a
  page sets it.
- **An obligation without a pro-forma is an invoice's own** («-» in a table, `SettlementRow.proformaNumber` left out),
  **or an opening one** («حساب قبلی» in a table): named by its due date, never by a `SettlementRow`.
- «پیش‌فاکتورهای زیر …» marks the moves as not watched in the audit log. viewing-audit-log watches them, through
  `common/proforma-audit-context.ts`, which adds a wait for the entry.
