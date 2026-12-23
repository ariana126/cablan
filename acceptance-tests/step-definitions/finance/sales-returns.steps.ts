import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { escapedForARegExp } from '../../screenplay/common/text-patterns';
import { ensureTheInvoiceStatusIs } from '../../screenplay/finance/invoices-without-proforma';
import {
  EnsureNoReceiptIsShown,
  EnsureTheActiveObligationsShownInclude,
} from '../../screenplay/finance/receipts-and-credit';
import {
  AddTheReturnsOf,
  attemptToDecide,
  attemptToDecideWith,
  attemptToUndo,
  beginToDecideOnThePage,
  ChangeTheReturnAmountInNosa,
  decideAsAPrecondition,
  decideInTheOpenDialog,
  decideOnThePage,
  DeleteTheReturnInNosa,
  ensureBackToForecastIsNotOffered,
  ensureTheAccountFlagsAre,
  ensureTheActiveForecastsAddUpTo,
  ensureTheCreditProposedIs,
  ensureTheDecisionIs,
  ensureTheInvoiceStillOwes,
  ensureThePartIs,
  ensureTheProposedReductionIs,
  ensureTheReasonIsShownInsteadOfTheButton,
  EnsureTheReturnIsShownUnder,
  EnsureTheReturnLeadsToTheAccountOf,
  EnsureTheReturnRefusalSays,
  EnsureTheReturnsShownAre,
  ensureTheSettlementsAre,
  ensureTheStatusIs,
  ensureTheStatusShownIsWithNoButton,
  ensureTheWarningShownIs,
  forgetTheReturnsNoted,
  MoveTheReturnInNosa,
  RETURN_REFUSAL_SENTENCES,
  undoAsAPrecondition,
  undoOnThePage,
} from '../../screenplay/finance/sales-returns';

// finance/sales-returns.feature (finance area 7, issue #186). Reused from elsewhere: pro-formas,
// their terms, deliveries and moves (viewing-proformas, settlement-terms, proforma-status); invoices,
// conversions and their undo, «فاکتور … در پیش‌فاکتور … همچنان …» (invoice-conversion); receipts,
// allocations, credit, the account page and «تعهد تسویه شده است» (receipts-and-credit); cheques and
// their moves (cheques); an invoice's own terms and page (invoices-without-proforma); the sales plan
// (sales-cash-plan); «لزوم ذکر دلیل» and «سابقه آن …» (proforma-status).

Before(() => {
  forgetTheReturnsNoted();
});

// Nosa's returns.

Given('مرجوعی‌های زیر در نوسا ثبت شده باشند', (table: DataTable) =>
  performAsTheSystemAdmin(AddTheReturnsOf(table.hashes())),
);

Given(
  '(اینکه )مبلغ مرجوعی {string} در نوسا {int} شده باشد',
  (number: string, amount: number) =>
    performAsTheSystemAdmin(ChangeTheReturnAmountInNosa(number, amount)),
);

Given('مرجوعی {string} در نوسا حذف شده باشد', (number: string) =>
  performAsTheSystemAdmin(DeleteTheReturnInNosa(number)),
);

Given(
  'مرجوعی {string} در نوسا به کد تفصیلی {string} منتقل شده باشد',
  (number: string, detailCode: string) =>
    performAsTheSystemAdmin(MoveTheReturnInNosa(number, detailCode)),
);

// Decisions already made, over the API, as یاشار where the Gherkin names nobody.

Given(
  '(اینکه )مرجوعی {string} فاکتور {string} طبق پیشنهاد تعیین تکلیف شده باشد',
  (number: string, invoice: string) =>
    decideAsAPrecondition('یاشار', { number, invoice }),
);

Given(
  '(اینکه )مرجوعی {string} فاکتور {string} طبق پیشنهاد با برگشت {int} ریال به پیش‌بینی در تاریخ {string} تعیین تکلیف شده باشد',
  (number: string, invoice: string, amount: number, date: string) =>
    decideAsAPrecondition('یاشار', { number, invoice }, { amount, date }),
);

Given(
  '{actorName} مرجوعی {string} فاکتور {string} را طبق پیشنهاد تعیین تکلیف کرده باشد',
  (personaName: string, number: string, invoice: string) =>
    decideAsAPrecondition(personaName, { number, invoice }),
);

Given(
  '{actorName} تصمیم مرجوعی {string} فاکتور {string} را با دلیل {string} برگردانده باشد',
  (personaName: string, number: string, invoice: string, reason: string) =>
    undoAsAPrecondition(personaName, { number, invoice }, reason),
);

// Checked, not arranged: nobody registered terms.
Given('(اینکه )فاکتور {string} شرایط تسویه نداشته باشد', (invoice: string) =>
  ensureTheInvoiceStatusIs(invoice, 'بدون شرایط تسویه'),
);

// Deciding and undoing, on the account page.

When(
  '{actor} تعیین تکلیف مرجوعی {string} فاکتور {string} را آغاز می کند',
  (actor: Actor, number: string, invoice: string) =>
    beginToDecideOnThePage(actor, { number, invoice }),
);

When(
  '{actor} مرجوعی {string} فاکتور {string} را طبق پیشنهاد تعیین تکلیف می کند',
  (actor: Actor, number: string, invoice: string) =>
    decideOnThePage(actor, { number, invoice }),
);

When(
  '{actor} مرجوعی {string} فاکتور {string} را طبق پیشنهاد با برگشت {int} ریال به پیش‌بینی در تاریخ {string} تعیین تکلیف می کند',
  (
    actor: Actor,
    number: string,
    invoice: string,
    amount: number,
    date: string,
  ) => decideOnThePage(actor, { number, invoice }, { amount, date }),
);

When(
  '{actor} مرجوعی {string} فاکتور {string} را طبق پیشنهاد بدون برگشت به پیش‌بینی تعیین تکلیف می کند',
  (actor: Actor, number: string, invoice: string) =>
    decideOnThePage(actor, { number, invoice }, null),
);

When(
  '{actor} تصمیم مرجوعی {string} فاکتور {string} را با دلیل {string} برمی گرداند',
  (actor: Actor, number: string, invoice: string, reason: string) =>
    undoOnThePage(actor, { number, invoice }, reason),
);

// «تلاش …», over the API; the step requires a refusal, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند مرجوعی {string} فاکتور {string} را طبق پیشنهاد تعیین تکلیف کند',
  (actor: Actor, number: string, invoice: string) =>
    attemptToDecide(actor, { number, invoice }),
);

When(
  '{actor} تلاش می کند مرجوعی {string} فاکتور {string} را با کسر {int} ریال از {obligation} تعیین تکلیف کند',
  (
    actor: Actor,
    number: string,
    invoice: string,
    amount: number,
    obligation: string,
  ) => attemptToDecideWith(actor, { number, invoice }, amount, obligation),
);

When(
  '{actor} تلاش می کند مرجوعی {string} فاکتور {string} را طبق پیشنهاد با برگشت {int} ریال به پیش‌بینی در تاریخ {string} تعیین تکلیف کند',
  (
    actor: Actor,
    number: string,
    invoice: string,
    amount: number,
    date: string,
  ) => attemptToDecide(actor, { number, invoice }, { amount, date }),
);

When(
  '{actor} تلاش می کند تصمیم مرجوعی {string} فاکتور {string} را بدون دلیل برگرداند',
  (actor: Actor, number: string, invoice: string) =>
    attemptToUndo(actor, { number, invoice }),
);

When(
  '{actor} تلاش می کند تصمیم مرجوعی {string} فاکتور {string} را با دلیل {string} برگرداند',
  (actor: Actor, number: string, invoice: string, reason: string) =>
    attemptToUndo(actor, { number, invoice }, reason),
);

// The account page, and the list for the account's own warnings.

Then('مرجوعی‌های آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheReturnsShownAre(table.hashes())),
);

Then('دریافت‌های آن خالی باشد', () =>
  actorInTheSpotlight().attemptsTo(EnsureNoReceiptIsShown()),
);

Then(
  'هشدارهای حساب مشتری {string} {string} باشد',
  (customer: string, labels: string) =>
    ensureTheAccountFlagsAre(customer, labels, { among: false }),
);

Then(
  'هشدارهای حساب مشتری {string} شامل {string} باشد',
  (customer: string, label: string) =>
    ensureTheAccountFlagsAre(customer, label, { among: true }),
);

Then('هشدار مرجوعی {string} {string} باشد', (number: string, warning: string) =>
  ensureTheWarningShownIs({ number }, warning),
);

Then(
  'مرجوعی {string} به جای دکمه تعیین تکلیف {string} را نشان دهد',
  (number: string, reason: string) =>
    ensureTheReasonIsShownInsteadOfTheButton({ number }, reason),
);

Then(
  'وضعیت مرجوعی {string} {string} و بدون دکمه تعیین تکلیف باشد',
  (number: string, status: string) =>
    ensureTheStatusShownIsWithNoButton({ number }, status),
);

Then(
  '{actor} بتواند تصمیم مرجوعی {string} فاکتور {string} را با دلیل {string} برگرداند',
  (actor: Actor, number: string, invoice: string, reason: string) =>
    undoOnThePage(actor, { number, invoice }, reason),
);

// The decision dialog left open by «… را آغاز می کند».

Then('کسر پیشنهادی به صورت زیر باشد', (table: DataTable) =>
  ensureTheProposedReductionIs(table.hashes()),
);

Then('به اعتبار مشتری {string} باشد', (amount: string) =>
  ensureTheCreditProposedIs(amount),
);

Then('گزینه برگشت به پیش‌بینی نشان داده نشود', () =>
  ensureBackToForecastIsNotOffered(),
);

Then(
  '{actor} بتواند مرجوعی {string} فاکتور {string} را طبق پیشنهاد تعیین تکلیف کند',
  (actor: Actor, number: string, invoice: string) =>
    decideInTheOpenDialog(actor, { number, invoice }),
);

// The pro-forma's and the invoice's pages.

Then(
  'زیر فاکتور {string} {string} با وضعیت {string} باشد',
  (invoice: string, sentence: string, status: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheReturnIsShownUnder(invoice, sentence, status),
    ),
);

Then('آن مرجوعی به حساب مشتری {string} برود', (customer: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheReturnLeadsToTheAccountOf(customer),
  ),
);

Then('تعهدات فعال آن شامل ردیف زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheActiveObligationsShownInclude(table.hashes()),
  ),
);

Then(
  'تسویه‌های {obligation} به صورت زیر باشد',
  (obligation: string, table: DataTable) =>
    ensureTheSettlementsAre(obligation, table.hashes()),
);

// Facts, over the API, read by an observer other than the actor.

Then(
  'مرجوعی {string} (همچنان ){string} باشد',
  (number: string, status: string) => ensureTheStatusIs({ number }, status),
);

Then(
  'وضعیت مرجوعی {string} همچنان {string} باشد',
  (number: string, status: string) => ensureTheStatusIs({ number }, status),
);

Then(
  'مرجوعی {string} با کسر از تعهد {string} و به اعتبار {string} {string} باشد',
  (number: string, reduction: string, credit: string, status: string) =>
    ensureTheDecisionIs({ number }, reduction, credit, status),
);

Then(
  'مرجوعی {string} فاکتور {string} با کسر از تعهد {string} و به اعتبار {string} {string} باشد',
  (
    number: string,
    invoice: string,
    reduction: string,
    credit: string,
    status: string,
  ) => ensureTheDecisionIs({ number, invoice }, reduction, credit, status),
);

Then(
  'مرجوعی {string} فاکتور {string} با مبلغ {string} همچنان {string} باشد',
  (number: string, invoice: string, amount: string, status: string) =>
    ensureThePartIs({ number, invoice }, amount, status),
);

Then(
  'باقی‌مانده تعهدات فاکتور {string} {string} باشد',
  (invoice: string, amount: string) =>
    ensureTheInvoiceStillOwes(invoice, amount),
);

Then(
  'جمع پیش‌بینی‌های فعال پیش‌فاکتور {string} {string} باشد',
  (proforma: string, amount: string) =>
    ensureTheActiveForecastsAddUpTo(proforma, amount),
);

// Refusals in their own words. Not {string}: other features quote theirs in the same sentence.
Then(
  new RegExp(
    `^پیغام خطای "(${RETURN_REFUSAL_SENTENCES.map(escapedForARegExp).join('|')})" نشان داده شود$`,
  ),
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheReturnRefusalSays(sentence)),
);
