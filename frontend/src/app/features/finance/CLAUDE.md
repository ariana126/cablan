# Finance («فروش», «خزانه», «مالی»): `features/finance/`, `core/finance/`

The sales side of management's cash plan, read live from Nosa, the office's accounting system. It was built
one area at a time, and comments cite an area's design by its number and section (§). **Read the design of
the area you change first**; the plan of the same name in `docs/superpowers/plans/` pins its labels, markup
and HTTP contract.

| Area                                 | Design, `docs/superpowers/specs/`                                                                       | Words                                     |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- | ----------------------------------------- |
| 0 the switch, the big picture        | `2026-12-08-finance-sales-receivables-big-picture-design.md`                                            |                                           |
| 1 status                             | `2026-12-20-finance-proforma-status-design.md`                                                          | `proforma-labels.ts`                      |
| 2 terms, deliveries, obligations     | `2026-12-21-finance-settlement-terms-design.md`, `2026-12-22-proforma-deliveries-above-terms-design.md` | `settlement-labels.ts`                    |
| 3 converting invoices                | `2026-12-21-finance-invoice-conversion-design.md`                                                       | `invoice-labels.ts`                       |
| 3b invoices without a pro-forma      | `2026-12-22-finance-invoices-without-proforma-design.md`                                                | `sales-invoice-labels.ts`                 |
| 4 customer accounts, 5 cheques       | `2026-12-21-finance-receipts-credit-design.md`, `2026-12-22-finance-cheques-design.md`                  | `account-labels.ts`                       |
| 6 «تراز فروش»                        | `2026-12-22-finance-sales-cash-plan-design.md`                                                          | `sales-plan-labels.ts`                    |
| 7 returns                            | `2026-12-22-finance-sales-returns-design.md`                                                            | `return-labels.ts`                        |
| 7b links between pro-formas          | `2026-12-22-finance-agreement-changes-design.md`                                                        | `link-labels.ts`                          |
| 8 follow-ups, statement, cheque list | `2026-12-22-finance-follow-up-design.md`                                                                | `follow-up-labels.ts`, `cheque-labels.ts` |
| a pro-forma's lines                  | `2026-12-27-finance-proforma-items-design.md`                                                           | `proforma-line-labels.ts`                 |
| «تعهد اولیه», from before the start  | `2026-12-28-finance-opening-obligations-design.md`                                                      | `account-labels.ts`                       |
| «دریافت پرداخت», the treasurer's     | `2026-12-28-finance-receipt-triage-design.md`                                                           | `receipt-triage-labels.ts`                |

**The two invoice files are easy to mix up**: `invoice-labels.ts` words a pro-forma's own invoices,
`sales-invoice-labels.ts` those no pro-forma stands behind.

**Trap: a null `proformaReference` doesn't mean an invoice's obligation.** An opening one has neither reference.
On an account ask `opening`; the sales plan's and follow-ups' records carry no flag, and lead to the customer's
account.

## The switch

- **The whole area is a startup toggle** (`FeatureFlagsStore`, `core/features/`): while it is off it exists for
  no role, and a bookmark goes home for everyone alike. While it is on, a role without access gets the not-found
  page in place, as on every page.
- **Trap: a finance page is switched by the `'finance'` at the end of its `page(…)` in `navigation.ts`.** The
  argument is optional, so without it the page shows while finance is off, and nothing fails.
- **Trap: `canReach`, `navigationFor` and `shortcutsFor` take the features, and default to all off.** Asked
  about a finance page without them, `canReach` always says no.
- Known gap: the not-found catch-all doesn't read the features, so after a hard reload on an unknown URL the
  drawer lacks «فروش», «خزانه» and «مالی» until a real page opens.

## Reading

- **A failed read has two alerts**, by problem type: 503 `sales-data-unavailable` says Nosa can't be reached,
  anything else that the page didn't load. A single record's 404 is the not-found page, in place. New pages use
  `readFailure()` (`read-failure.ts`).
- **A detail code holds «/»** («02/1/002»). Give `routerLink` an array, which encodes it as one segment; the
  router hands the page the decoded value. The API takes it as a query parameter, so a stub of that read matches
  on the pathname, not a glob.
- **Times are on Tehran's clock** (`formatTehranJalaliDateTime`), not the viewer's.
- **Amounts are Persian digits; numbers that identify something keep Latin ones**: documents, cheques, vouchers,
  and also the numbers of terms and deliveries («قسط 1», «تحویل 2»), as the server's own titles have them.
- **What stands for "nothing" differs by page, on purpose.** Accounts, invoices and histories write «-», the
  sales plan «—». What Nosa leaves blank on a pro-forma has words of its own, but its detail code is «—». A zero is «۰» in the rows of
  the statement and the cheque list, but «—» in totals and follow-ups (`rialsOrNone`). Use the constant of the
  page's label file.
- **Three texts repeat a rule of the server's: change both sides together.** `receiptLabels()` (the backend's
  `receiptLabel`; the server's own label wins where there is one), `obligationTitle()`, and
  `invoiceTermsTotal()`, which rounds as the API does.
- **Figures never belong to an older choice.** While a page or a dialog reads again, whatever opens on the old
  figures is off: the sales plan's figures, a pro-forma's moves and links, the link dialog's choices.
- **A `disabledInteractive` button keeps its focus but still takes clicks**, so its handler checks for itself.
- **Filters kept in the address** go through `keepInAddress`. Those of follow-ups and cheques are read only once
  the answer is in: before that a value can't be told from an unknown one. «دریافت پرداخت» sends its own to the
  API, so it reads them at once.
- A button that clears an empty state goes with it, so move the focus to a filter first. Take a `mat-select`,
  not the customer box, which opens its list on focus.

## Writing

- **Every write sends back what the page showed**: the record's `version` (a status move its status), and each
  amount the person confirmed. `expectedToCredit` and `expectedReleased` are always numbers: the API refuses a
  `null`. A return's row of 0 is left out: the API refuses one.
- **An overtaken write must not be sent again on old figures.** The dialog says so, has the page read again
  behind it and disables its submit. Which refusals mean that is in `server-errors.ts`:

  | Dialog                                                 | Overtaken when                | Then                                                                                   |
  | ------------------------------------------------------ | ----------------------------- | -------------------------------------------------------------------------------------- |
  | approval                                               | `isProformaStatusChanged`     | submit off                                                                             |
  | the other moves                                        | `isProformaMoveStale`         | submit off, old figures dropped                                                        |
  | terms, deliveries, undoing a conversion                | `isProformaChanged`           | submit off                                                                             |
  | conversion                                             | `isConversionStale`           | the proposal is read again and the rows start over; submit **stays on**                |
  | an invoice's terms and their removal                   | `isInvoiceStale`              | submit off                                                                             |
  | the same                                               | `isObligationSettled`         | the page reads again; submit **stays on**                                              |
  | settling, moving to credit, opening credit, obligation | `isAccountChanged`            | submit off                                                                             |
  | a return, and the account's writes with a reason alone | `isReturnStale`               | submit off                                                                             |
  | setting a receipt aside, or allocating it to sales     | `isReceiptDecisionStale`      | submit off; a decision sent from its row shows on the page                             |
  | adding a link                                          | `linkStaleness`               | `'target'`: the choice is cleared and the choices read again; `'proforma'`: submit off |
  | removing a link                                        | `linkStaleness`, either value | submit off                                                                             |

  A 503 or no answer is none of these: it can be sent again.

- **A receipt's `version` is its customer's**, so one decision on «دریافت پرداخت» makes it old on every row of
  that customer. No other decision is taken until the list has been read again.
- **Refusals are worded in `server-errors.ts` by type**, as the area's plan words them. A new refusal that means
  "overtaken" also joins the right set there, or the dialog lets the old figures be sent again.
- **Whether amounts fit and add up is the API's to judge**, with two exceptions. The conversion's dialog refuses a
  reduction above its forecast's amount. The return's checks each amount and the total before it sends, so a refusal
  of those there means that its proposal is old.
- **The two decisions on a bounced cheque are opposites**, though both ask only for a reason: «برگشت … به
  پرداخت‌نشده» undoes everything the cheque settled or moved to credit, and «در انتظار وصول …» undoes nothing.
- **After a write the dialog closes with `true`, and the page reads again and focuses its `<h1>`**: the button
  that opened the dialog may be gone. The terms and deliveries of a pro-forma are the exception, since their
  buttons stay.
- The account's dialogs get a `send` closure from the page, and no gateway. The page adds the detail code and
  the version, so a new write can reuse one of them.
- **Material closes a dialog on Back, but not when a router link inside it is followed.** A dialog holding links
  closes itself on `NavigationStart` (`sales-plan-entries-dialog.ts`).

## Markup that must not change

Browser tests outside this project find these by role, name and position, and read the words in the label files
verbatim. Each page's and dialog's class comment holds its full contract: read it before changing the markup.

- **A customer account's page, an invoice's and «دریافت پرداخت» have one `<dl>` each** (a dialog's own aside). Every `dt` and
  `dd` on the page is read in pairs, so a second list breaks it. A pro-forma's page has two; its account link stays
  outside the facts' one.
- **The account's sheets show no count**: each would be one more `role="status"` on the page.
- **The account's action buttons sit in a `.cell-actions` `<div>` inside the `<td>`**, never on the `<td>` itself: a
  row taller than its buttons would lose its line there.
- An empty section of a record's page is a sentence, with no table.
- **A row's button shows a short word, and its `aria-label` says it in full.** The dialog it opens is titled
  exactly that name; on «دریافت پرداخت» the name ends in the receipt and the title doesn't.
- A list's row opens through its one link, stretched over the row, never a click handler on the `tr`. An invoice
  Nosa dropped shows «-» and is still a link, named by its reference.
- Status and warning pills are an icon and a word, never `mat-chip`s, and their text is exactly the label.
- A figure on «تراز فروش» is a button showing the amount alone: no icon, against the rule for buttons.
- A follow-up group's header is named exactly by its title, so the hidden `role="status"` gives counts only and
  never names a kind.
- The progress bar shows only while loading: it is what tells "empty" from "not read yet".
