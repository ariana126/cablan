import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { theFinancePageOpenedIs } from '../../screenplay/common/finance-page-context';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { withLatinDigits } from '../../screenplay/common/persian-digits';
import { EnsureProblemDetail } from '../../screenplay/common/problem-detail';
import { theLastVersionedWriteWasOn } from '../../screenplay/common/stale-write-context';
import {
  allocateAsAPrecondition,
  allocateInTheOpenDialog,
  allocateToTheOpeningObligationAsAPrecondition,
  allocateToTheOpeningObligationOnThePage,
  attemptToRecordAnOpeningObligation,
  attemptToUndoTheOpeningObligation,
  ensureTheAccountHasNoOpeningObligation,
  ensureTheStillOwedOfTheOpeningObligationIs,
  recordAnOpeningObligationAsAPrecondition,
  recordOpeningObligationsOnThePage,
  undoTheOpeningObligationOnThePage,
  allocateOnThePage,
  attemptToAllocate,
  attemptToMoveToCredit,
  attemptToSetTheOpeningCredit,
  attemptToSpendCredit,
  attemptToUndoTheAllocation,
  attemptToUndoTheCreditMove,
  attemptToViewTheAccountList,
  beginToAllocateOnThePage,
  ChangeTheProformaCustomerInNosa,
  ChangeTheReceiptAmountInNosa,
  chequeFromGherkin,
  ClearTheAccountSearch,
  DeleteTheReceiptInNosa,
  EnsureNoReceiptOfTheVoucherIsShown,
  EnsureOnlyTheseAccountsAreShown,
  EnsureTheAccountFactsShownAre,
  EnsureTheAccountListIs,
  EnsureTheAccountListWasWithheld,
  EnsureTheAccountSearchMessageIs,
  EnsureTheActiveObligationsShownAre,
  EnsureTheAllocatableObligationsAre,
  EnsureTheChequeIsNotShownApart,
  EnsureTheChequeIsShown,
  EnsureTheReceiptsShownAre,
  EnsureTheReceiptWarningShownIs,
  EnsureTheSettlementsShownAre,
  EnsureTheVoucherLineIsShown,
  ensureTheCreditIs,
  ensureTheProformaFlagsAre,
  ensureTheReceiptAmountsAre,
  ensureTheReceiptBalanceIs,
  ensureTheReceiptHasNoAllocation,
  ensureTheReceiptHasNotChanged,
  ensureTheSettledIs,
  ensureTheStillOwedIs,
  ensureTheUnallocatedOfTheAccountIs,
  forgetTheReceiptsNoted,
  moveToCreditAsAPrecondition,
  moveToCreditOnThePage,
  MoveTheReceiptInNosa,
  receiptLineFromGherkin,
  RedateTheReceiptInNosa,
  searchTheAccountList,
  seeTheAccountAsAPrecondition,
  setTheOpeningCreditAsAPrecondition,
  setTheOpeningCreditOnThePage,
  settlementRowFromGherkin,
  spendCreditAsAPrecondition,
  spendCreditOnThePage,
  undoTheAllocationAsAPrecondition,
  undoTheAllocationOnThePage,
  undoTheCreditMoveOnThePage,
  undoTheCreditSpendAsAPrecondition,
  undoTheCreditSpendOnThePage,
  viewTheAccountList,
  viewTheCustomerAccount,
} from '../../screenplay/finance/receipts-and-credit';
import {
  AddChequesInNosa,
  AddReceiptLinesInNosa,
} from '../../screenplay/finance/sales-documents';

// finance/receipts-and-credit.feature (finance area 4, issue #175). Reused from elsewhere: the
// background's start date and pro-formas (finance/viewing-proformas.steps.ts), «برنامه تحویل
// پیش‌فاکتور … به صورت زیر ثبت شده باشد», «فاکتورهای فروش زیر در نوسا ثبت شده باشند», «فاکتور …
// طبق پیشنهاد به تعهد قطعی تبدیل شده باشد», «فاکتور … در پیش‌فاکتور … همچنان …», «تعهدات پیش‌فاکتور
// … تغییری نکرده باشد», the attempts «… به در انتظار تأیید برگرداند», «پیش‌پرداخت … با دلیل … تغییر
// دهد» and «تبدیل فاکتور … برگرداند» (finance/invoice-conversion.steps.ts); «شرایط تسویه پیش‌فاکتور
// … به صورت زیر ثبت شده باشد / فقط پیش‌پرداخت …» and «پیغام خطای تغییر توسط کاربر دیگر …», which
// asserts 409 `customer-account-changed` after an area-4 attempt (finance/settlement-terms.steps.ts,
// `common/stale-write-context.ts`); area 1's approvals, «… را باطل کند / باطل می کند / مختومه می
// کند», «… پیش‌فاکتور … را مشاهده می کند», «اقدامات مجاز آن …», «وضعیت پیش‌فاکتور … (همچنان) …»,
// «سابقه آن …» (which reads the account page's history after «… حساب مشتری … را مشاهده می کند»,
// `common/finance-page-context.ts`) and «پیغام خطای لزوم ذکر دلیل …» (finance/proforma-status.steps.ts);
// «امروز … باشد» (maintenance-management/common.steps.ts); «اکنون … ساعت … باشد», «… وارد سیستم شده
// باشد» and «پیغام خطای عدم دسترسی نشان داده شود» (step-definitions/common.steps.ts).
//
// Background fixtures this file does not touch, and why they still hold: the start date (1405/08/01)
// puts every pro-forma and receipt the scenarios read in finance's sight, and voucher 410
// (1405/07/25) out of it; the delivery schedule and the terms give pro-forma 1405090801 its firm
// prepayment (30,000,000, due 1405/09/15 — 3 days after the approval) and two forecasts (due 30 and
// 60 days after delivery 1's invoice, 1405/11/05 and 1405/12/05), which conversion of invoice 10347
// turns into the firm «قسط 1/2 فاکتور 10347»; the approval on 1405/09/12 is what makes the
// prepayment firm, so allocatable; «امروز 1405/10/10» is after every receipt's date.

Before(() => {
  forgetTheReceiptsNoted();
  theFinancePageOpenedIs('proforma');
  theLastVersionedWriteWasOn('proforma');
});

const amountIn = (text: string): number => Number(withLatinDigits(text));

const oneRow = (proformaNumber: string, obligation: string, amount = 0) => ({
  proformaNumber,
  obligation,
  amount,
});

// Receipts and cheques in Nosa — added to what the scenario put there, the whole set resent, and
// allocated to sales (sales-documents.ts). «… و هنوز تعیین تکلیف نشده باشند» is
// receipt-triage.steps.ts's.

const receiptsInNosa = (table: DataTable) =>
  performAsTheSystemAdmin(
    AddReceiptLinesInNosa(table.hashes().map(receiptLineFromGherkin)),
  );
Given('دریافت‌های زیر در نوسا ثبت شده باشند', receiptsInNosa);
Given('اینکه دریافت‌های زیر در نوسا ثبت شده باشند', receiptsInNosa);

Given('چک‌های دریافتی زیر در نوسا ثبت شده باشند', (table: DataTable) =>
  performAsTheSystemAdmin(
    AddChequesInNosa(table.hashes().map(chequeFromGherkin)),
  ),
);

// Nosa, edited in place — the same lists resent with only that line changed (or dropped).

Given(
  'مبلغ {receipt} در نوسا {int} شده باشد',
  (receipt: string, amount: number) =>
    performAsTheSystemAdmin(ChangeTheReceiptAmountInNosa(receipt, amount)),
);

Given('{receipt} در نوسا حذف شده باشد', (receipt: string) =>
  performAsTheSystemAdmin(DeleteTheReceiptInNosa(receipt)),
);

Given(
  '{receipt} در نوسا به کد تفصیلی {string} منتقل شده باشد',
  (receipt: string, detailCode: string) =>
    performAsTheSystemAdmin(MoveTheReceiptInNosa(receipt, detailCode)),
);

Given(
  'تاریخ {receipt} در نوسا {string} شده باشد',
  (receipt: string, date: string) =>
    performAsTheSystemAdmin(RedateTheReceiptInNosa(receipt, date)),
);

Given(
  'کد تفصیلی مشتری پیش‌فاکتور {string} در نوسا {string} شده باشد',
  (number: string, detailCode: string) =>
    performAsTheSystemAdmin(
      ChangeTheProformaCustomerInNosa(number, detailCode),
    ),
);

// Allocations and credit already made — over the API, as the persona named.

Given(
  '(اینکه ){actorName} {int} ریال از {receipt} را به {obligation} پیش‌فاکتور {string} تخصیص داده باشد',
  (
    personaName: string,
    amount: number,
    receipt: string,
    obligation: string,
    number: string,
  ) =>
    allocateAsAPrecondition(personaName, receipt, [
      oneRow(number, obligation, amount),
    ]),
);

Given(
  '(اینکه ){actorName} {int} ریال از {receipt} را به اعتبار حساب مشتری منتقل کرده باشد',
  (personaName: string, amount: number, receipt: string) =>
    moveToCreditAsAPrecondition(personaName, receipt, amount),
);

Given(
  '{actorName} {int} ریال از اعتبار حساب مشتری {string} را خرج {obligation} پیش‌فاکتور {string} کرده باشد',
  (
    personaName: string,
    amount: number,
    customer: string,
    obligation: string,
    number: string,
  ) =>
    spendCreditAsAPrecondition(personaName, customer, [
      oneRow(number, obligation, amount),
    ]),
);

Given(
  '{actorName} خرج اعتبار برای {obligation} پیش‌فاکتور {string} را با دلیل {string} برگردانده باشد',
  (personaName: string, obligation: string, number: string, reason: string) =>
    undoTheCreditSpendAsAPrecondition(
      personaName,
      oneRow(number, obligation),
      reason,
    ),
);

Given(
  '{actorName} تخصیص {receipt} به {obligation} پیش‌فاکتور {string} را با دلیل {string} برگردانده باشد',
  (
    personaName: string,
    receipt: string,
    obligation: string,
    number: string,
    reason: string,
  ) =>
    undoTheAllocationAsAPrecondition(
      personaName,
      receipt,
      oneRow(number, obligation),
      reason,
    ),
);

// Checked, not arranged: the truncated database holds no allocation.
Given('(اینکه ){receipt} تخصیصی نداشته باشد', (receipt: string) =>
  ensureTheReceiptHasNoAllocation(receipt),
);

Given(
  'اینکه {actorName} اعتبار اولیه حساب مشتری {string} را با دلیل {string} {string} ریال ثبت کرده باشد',
  (personaName: string, customer: string, reason: string, amount: string) =>
    setTheOpeningCreditAsAPrecondition(
      personaName,
      customer,
      amountIn(amount),
      reason,
    ),
);

// The concurrency rule: both read the account and note its version; their next write sends it.
Given(
  'اینکه {actorName} و {actorName} هر دو حساب مشتری {string} را دیده باشند',
  (first: string, second: string, customer: string) =>
    seeTheAccountAsAPrecondition([first, second], customer),
);

// The account pages — through the browser.

When(
  '{actor} حساب مشتری {string} را مشاهده می کند',
  (actor: Actor, customer: string) => viewTheCustomerAccount(actor, customer),
);

When('{actor} لیست حساب‌های مشتریان را مشاهده می کند', (actor: Actor) =>
  viewTheAccountList(actor),
);

When(
  '{actor} در لیست حساب‌های مشتریان {string} را جستجو می کند',
  (actor: Actor, text: string) => searchTheAccountList(actor, text),
);

When('{actor} جستجو را پاک کند', (actor: Actor) =>
  actor.attemptsTo(ClearTheAccountSearch()),
);

// Allocating, moving to credit, spending, undoing — through the account page.

When(
  '{actor} {int} ریال از {receipt} را به {obligation} پیش‌فاکتور {string} تخصیص می دهد',
  (
    actor: Actor,
    amount: number,
    receipt: string,
    obligation: string,
    number: string,
  ) => allocateOnThePage(actor, receipt, [oneRow(number, obligation, amount)]),
);

When(
  '{actor} {receipt} را به صورت زیر تخصیص می دهد',
  (actor: Actor, receipt: string, table: DataTable) =>
    allocateOnThePage(
      actor,
      receipt,
      table.hashes().map(settlementRowFromGherkin),
    ),
);

When(
  '{actor} تخصیص {receipt} را آغاز می کند',
  (actor: Actor, receipt: string) => beginToAllocateOnThePage(actor, receipt),
);

When(
  '{actor} {int} ریال از {receipt} را به اعتبار حساب مشتری منتقل می کند',
  (actor: Actor, amount: number, receipt: string) =>
    moveToCreditOnThePage(actor, receipt, amount),
);

When(
  '{actor} {int} ریال از اعتبار حساب مشتری {string} را خرج {obligation} پیش‌فاکتور {string} می کند',
  (
    actor: Actor,
    amount: number,
    customer: string,
    obligation: string,
    number: string,
  ) =>
    spendCreditOnThePage(actor, customer, [oneRow(number, obligation, amount)]),
);

When(
  '{actor} اعتبار اولیه حساب مشتری {string} را با دلیل {string} {string} ریال ثبت می کند',
  (actor: Actor, customer: string, reason: string, amount: string) =>
    setTheOpeningCreditOnThePage(actor, customer, amountIn(amount), reason),
);

When(
  '{actor} تخصیص {receipt} به {obligation} پیش‌فاکتور {string} را با دلیل {string} برمی گرداند',
  (
    actor: Actor,
    receipt: string,
    obligation: string,
    number: string,
    reason: string,
  ) =>
    undoTheAllocationOnThePage(
      actor,
      receipt,
      oneRow(number, obligation),
      reason,
    ),
);

When(
  '{actor} خرج اعتبار برای {obligation} پیش‌فاکتور {string} را با دلیل {string} برمی گرداند',
  (actor: Actor, obligation: string, number: string, reason: string) =>
    undoTheCreditSpendOnThePage(actor, oneRow(number, obligation), reason),
);

When(
  '{actor} انتقال {receipt} به اعتبار را با دلیل {string} برمی گرداند',
  (actor: Actor, receipt: string, reason: string) =>
    undoTheCreditMoveOnThePage(actor, receipt, reason),
);

// «تلاش …» — over the API as the actor, logged in afresh; the step requires a 4xx, «پیغام خطای …»
// says which.

When(
  '{actor} تلاش می کند {int} ریال از {receipt} را به {obligation} پیش‌فاکتور {string} تخصیص دهد',
  (
    actor: Actor,
    amount: number,
    receipt: string,
    obligation: string,
    number: string,
  ) => attemptToAllocate(actor, receipt, [oneRow(number, obligation, amount)]),
);

When(
  '{actor} تلاش می کند {int} ریال از {receipt} را به اعتبار حساب مشتری منتقل کند',
  (actor: Actor, amount: number, receipt: string) =>
    attemptToMoveToCredit(actor, receipt, amount),
);

When(
  '{actor} تلاش می کند {int} ریال از اعتبار حساب مشتری {string} را خرج {obligation} پیش‌فاکتور {string} کند',
  (
    actor: Actor,
    amount: number,
    customer: string,
    obligation: string,
    number: string,
  ) =>
    attemptToSpendCredit(actor, customer, [oneRow(number, obligation, amount)]),
);

When(
  '{actor} تلاش می کند اعتبار اولیه حساب مشتری {string} را با دلیل {string} {string} ریال ثبت کند',
  (actor: Actor, customer: string, reason: string, amount: string) =>
    attemptToSetTheOpeningCredit(actor, customer, amountIn(amount), reason),
);

When(
  '{actor} تلاش می کند انتقال {receipt} به اعتبار را با دلیل {string} برگرداند',
  (actor: Actor, receipt: string, reason: string) =>
    attemptToUndoTheCreditMove(actor, receipt, reason),
);

When(
  '{actor} تلاش می کند تخصیص {receipt} به {obligation} پیش‌فاکتور {string} را بدون دلیل برگرداند',
  (actor: Actor, receipt: string, obligation: string, number: string) =>
    attemptToUndoTheAllocation(actor, receipt, oneRow(number, obligation)),
);

When(
  '{actor} تلاش می کند لیست حساب‌های مشتریان را مشاهده کند',
  (actor: Actor) => attemptToViewTheAccountList(actor),
);

// The allocate dialog left open by «… را آغاز می کند».

Then('تعهدات قابل تخصیص به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheAllocatableObligationsAre(table.hashes()),
  ),
);

Then(
  '{actor} بتواند {int} ریال از آن را به {obligation} پیش‌فاکتور {string} تخصیص دهد',
  (actor: Actor, amount: number, obligation: string, number: string) =>
    allocateInTheOpenDialog(actor, oneRow(number, obligation, amount)),
);

// What the account page shows, after «… حساب مشتری … را مشاهده می کند».

Then('دریافت‌های آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheReceiptsShownAre(table.hashes())),
);

Then(
  'دریافت تخصیص‌نیافته آن {string} و اعتبار حساب آن {string} باشد',
  (unallocated: string, credit: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheAccountFactsShownAre(unallocated, credit),
    ),
);

Then(
  'چک {string} با سررسید {string} در دریافت‌های آن باشد',
  (number: string, dueDate: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheChequeIsShown(number, dueDate)),
);

Then('دریافت سند {string} در دریافت‌های آن نباشد', (voucher: string) =>
  actorInTheSpotlight().attemptsTo(EnsureNoReceiptOfTheVoucherIsShown(voucher)),
);

Then(
  'دریافت سند {string} با نوع {string}، مبلغ {string} و هشدار {string} در دریافت‌های آن باشد',
  (voucher: string, kind: string, amount: string, warning: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheVoucherLineIsShown(voucher, kind, amount, warning),
    ),
);

Then('چک {string} جداگانه در دریافت‌های آن نباشد', (number: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheChequeIsNotShownApart(number)),
);

Then('هشدار {receipt} {string} باشد', (receipt: string, warning: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheReceiptWarningShownIs(receipt, warning),
  ),
);

// What the list shows, after «… لیست حساب‌های مشتریان را مشاهده می کند».

Then('حساب‌های مشتریان به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheAccountListIs(table.hashes())),
);

// What the list shows after a search in it, or once that search is cleared.

Then('فقط حساب‌های مشتریان زیر دیده شوند', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureOnlyTheseAccountsAreShown(table.hashes()),
  ),
);

// Literal, not «پیغام {string} …»: the sales cash plan (sales-cash-plan.steps.ts) and area 8's
// pages define their own «پیغام "…" نشان داده شود» texts, which a {string} here would
// make ambiguous.
const NO_ACCOUNT_MATCHES = 'حسابی با این نام یا کد تفصیلی یافت نشد.';

Then(`پیغام "${NO_ACCOUNT_MATCHES}" نشان داده شود`, () =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheAccountSearchMessageIs(NO_ACCOUNT_MATCHES),
  ),
);

Then('لیست حساب‌های مشتریان نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheAccountListWasWithheld()),
);

// What the pro-forma page shows, after «… پیش‌فاکتور … را مشاهده می کند».

Then('تعهدات فعال آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheActiveObligationsShownAre(table.hashes()),
  ),
);

Then(
  'تسویه‌های {obligation} آن به صورت زیر باشد',
  (obligation: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheSettlementsShownAre(obligation, table.hashes()),
    ),
);

// Facts about receipts — over the API, read by an observer other than the actor.

const receiptBalance = (receipt: string, amount: string) =>
  ensureTheReceiptBalanceIs(receipt, amount);
Then('مانده {receipt} {string} باشد', receiptBalance);
Then('مانده {receipt} همچنان {string} باشد', receiptBalance);

Then('مانده {receipt} تغییری نکرده باشد', (receipt: string) =>
  ensureTheReceiptHasNotChanged(receipt),
);

Then(
  '{receipt} با تخصیص‌یافته {string}، به اعتبار {string} و مانده {string} باشد',
  (receipt: string, allocated: string, toCredit: string, unallocated: string) =>
    ensureTheReceiptAmountsAre(receipt, allocated, toCredit, unallocated),
);

Then(
  'دریافت تخصیص‌نیافته حساب مشتری {string} {string} باشد',
  (customer: string, amount: string) =>
    ensureTheUnallocatedOfTheAccountIs(customer, amount),
);

// Facts about credit — over the API.

const credit = (customer: string, balance: string) =>
  ensureTheCreditIs(customer, balance);
Then('اعتبار حساب مشتری {string} {string} باشد', credit);
Then('اعتبار حساب مشتری {string} همچنان {string} باشد', credit);

Then(
  'اعتبار حساب مشتری {string} {string} با اعتبار اولیه {string} باشد',
  (customer: string, balance: string, openingCredit: string) =>
    ensureTheCreditIs(customer, balance, openingCredit),
);

// Facts about a pro-forma's obligations — over the API. «تعهدات قطعی حساب مشتری …» reads the account's
// statement: customer-statement.steps.ts (area 8).

Then(
  'باقی‌مانده {obligation} پیش‌فاکتور {string} {string} باشد',
  (obligation: string, number: string, amount: string) =>
    ensureTheStillOwedIs(number, obligation, amount),
);

Then(
  'تسویه‌شده {obligation} پیش‌فاکتور {string} {string} و باقی‌مانده آن {string} باشد',
  (obligation: string, number: string, settled: string, stillOwed: string) =>
    ensureTheSettledIs(number, obligation, settled, stillOwed),
);

const settled = (obligation: string, number: string, amount: string) =>
  ensureTheSettledIs(number, obligation, amount);
Then('تسویه‌شده {obligation} پیش‌فاکتور {string} {string} باشد', settled);
Then(
  'تسویه‌شده {obligation} پیش‌فاکتور {string} همچنان {string} باشد',
  settled,
);

Then(
  'هشدارهای پیش‌فاکتور {string} {string} باشد',
  (number: string, labels: string) =>
    ensureTheProformaFlagsAre(
      number,
      labels.split('،').map((label) => label.trim()),
    ),
);

// Opening obligations («تعهد اولیه»), named by their due date. «تعهدات قطعی حساب مشتری … به صورت زیر
// باشد», whose «حساب قبلی» rows are these, is customer-statement.steps.ts's.

Given(
  'اینکه {actorName} تعهد اولیه حساب مشتری {string} را با دلیل {string} {string} ریال با سررسید {string} ثبت کرده باشد',
  (
    personaName: string,
    customer: string,
    reason: string,
    amount: string,
    dueDate: string,
  ) =>
    recordAnOpeningObligationAsAPrecondition(
      personaName,
      customer,
      amountIn(amount),
      dueDate,
      reason,
    ),
);

Given(
  '{actorName} {int} ریال از {receipt} را به تعهد اولیه سررسید {string} حساب مشتری {string} تخصیص داده باشد',
  (
    personaName: string,
    amount: number,
    receipt: string,
    dueDate: string,
    customer: string,
  ) =>
    allocateToTheOpeningObligationAsAPrecondition(
      personaName,
      receipt,
      amount,
      dueDate,
      customer,
    ),
);

When(
  '{actor} تعهد اولیه حساب مشتری {string} را با دلیل {string} به صورت زیر ثبت می کند',
  (actor: Actor, customer: string, reason: string, table: DataTable) =>
    recordOpeningObligationsOnThePage(actor, customer, table.hashes(), reason),
);

When(
  '{actor} {int} ریال از {receipt} را به تعهد اولیه سررسید {string} حساب مشتری {string} تخصیص می دهد',
  (
    actor: Actor,
    amount: number,
    receipt: string,
    dueDate: string,
    customer: string,
  ) =>
    allocateToTheOpeningObligationOnThePage(
      actor,
      receipt,
      amount,
      dueDate,
      customer,
    ),
);

When(
  '{actor} تعهد اولیه سررسید {string} حساب مشتری {string} را با دلیل {string} برمی گرداند',
  (actor: Actor, dueDate: string, customer: string, reason: string) =>
    undoTheOpeningObligationOnThePage(actor, customer, dueDate, reason),
);

When(
  '{actor} تلاش می کند تعهد اولیه حساب مشتری {string} را بدون دلیل {string} ریال با سررسید {string} ثبت کند',
  (actor: Actor, customer: string, amount: string, dueDate: string) =>
    attemptToRecordAnOpeningObligation(
      actor,
      customer,
      amountIn(amount),
      dueDate,
    ),
);

When(
  '{actor} تلاش می کند تعهد اولیه حساب مشتری {string} را با دلیل {string} {string} ریال با سررسید {string} ثبت کند',
  (
    actor: Actor,
    customer: string,
    reason: string,
    amount: string,
    dueDate: string,
  ) =>
    attemptToRecordAnOpeningObligation(
      actor,
      customer,
      amountIn(amount),
      dueDate,
      reason,
    ),
);

When(
  '{actor} تلاش می کند تعهد اولیه سررسید {string} حساب مشتری {string} را با دلیل {string} برگرداند',
  (actor: Actor, dueDate: string, customer: string, reason: string) =>
    attemptToUndoTheOpeningObligation(actor, customer, dueDate, reason),
);

const stillOwedOfTheOpeningObligation = (
  dueDate: string,
  customer: string,
  amount: string,
) => ensureTheStillOwedOfTheOpeningObligationIs(customer, dueDate, amount);
Then(
  'باقی‌مانده تعهد اولیه سررسید {string} حساب مشتری {string} {string} باشد',
  stillOwedOfTheOpeningObligation,
);
Then(
  'باقی‌مانده تعهد اولیه سررسید {string} حساب مشتری {string} همچنان {string} باشد',
  stillOwedOfTheOpeningObligation,
);

Then('تعهدات قطعی حساب مشتری {string} تعهد اولیه نداشته باشد', (name: string) =>
  ensureTheAccountHasNoOpeningObligation(name),
);

// Refusals — the actor's last response, the «تلاش …» just made. Reused on their own definitions:
// «لزوم ذکر دلیل» (proforma-move-reason-required, proforma-status.steps.ts), «تغییر توسط کاربر
// دیگر» (settlement-terms.steps.ts) and «عدم دسترسی» (common.steps.ts). «تعهد تسویه شده است» is
// also what areas 1–3's own attempts are refused with once an obligation is settled (design §5.7).

const REFUSALS: Record<string, { status: number; type: string }> = {
  'مبلغ بیش از مانده دریافت': { status: 400, type: 'receipt-amount-exceeded' },
  'مبلغ بیش از باقی‌مانده تعهد': {
    status: 400,
    type: 'obligation-amount-exceeded',
  },
  'مبلغ تخصیص صفر': { status: 400, type: 'settlement-amount-zero' },
  'تعهد قطعی نیست': { status: 400, type: 'obligation-not-firm' },
  'تعهد مشتری دیگر': { status: 400, type: 'obligation-of-another-customer' },
  'مبلغ بیش از اعتبار حساب': { status: 400, type: 'credit-balance-exceeded' },
  'اعتبار خرج شده است': { status: 400, type: 'credit-already-spent' },
  'دریافت دارای تخصیص': { status: 400, type: 'receipt-has-settlements' },
  'دریافت به فروش تخصیص نیافته': { status: 400, type: 'receipt-not-to-sales' },
  'اعتبار حساب منفی می شود': { status: 400, type: 'credit-balance-negative' },
  'تعهد تسویه شده است': { status: 409, type: 'obligation-settled' },
  'مبلغ تعهد صفر': { status: 400, type: 'opening-obligation-amount-zero' },
  'تسویه از حساب مشتری دیگر': {
    status: 400,
    type: 'proforma-settled-from-another-account',
  },
  // Area 5's (cheques.feature): a bounced cheque allocated or moved to credit.
  'چک برگشتی': { status: 400, type: 'cheque-bounced' },
};

Then(
  new RegExp(`^پیغام خطای (${Object.keys(REFUSALS).join('|')}) نشان داده شود$`),
  (refusal: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureProblemDetail(REFUSALS[refusal].status, REFUSALS[refusal].type),
    ),
);
