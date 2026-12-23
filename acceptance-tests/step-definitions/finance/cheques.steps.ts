import { Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import {
  AddChequeMovesInNosa,
  attemptToReturnToUnpaid,
  awaitCollectionAsAPrecondition,
  awaitCollectionOnThePage,
  ensureNothingIsDecidedOfTheCheque,
  EnsureTheChequeIsShownUnflagged,
  EnsureTheChequeStateShownIs,
  EnsureTheReceiptHasNoBouncedChequeFlag,
  ensureTheAccountHistoryHas,
  ensureTheAccountIsFlagged,
  ensureTheProformaHasNoBouncedChequeFlag,
  ensureTheReceiptIsFlaggedOnTheAccount,
  returnToUnpaidAsAPrecondition,
  returnToUnpaidOnThePage,
  SetTheChequeMovesInNosa,
} from '../../screenplay/finance/cheques';
import { EnsureTheVoucherLineIsShown } from '../../screenplay/finance/receipts-and-credit';

// finance/cheques.feature (finance area 5, issue #183). Everything it says of receipts, credit,
// obligations and pro-forma flags is area 4's, on its own definitions (receipts-and-credit.steps.ts,
// «پیغام خطای چک برگشتی» in its refusals too); the background's start date, pro-formas, terms,
// deliveries, approval and today, the logins, and «لزوم ذکر دلیل» / «عدم دسترسی», come from where
// that file says.

// A cheque's moves in Nosa.

Given(
  '(اینکه )گردش چک {string} در نوسا {string} باشد',
  (number: string, moves: string) =>
    performAsTheSystemAdmin(SetTheChequeMovesInNosa(number, moves)),
);

Given(
  'پس از آن گردش چک {string} در نوسا {string} باشد',
  (number: string, moves: string) =>
    performAsTheSystemAdmin(AddChequeMovesInNosa(number, moves)),
);

// Decisions already made — over the API, as the persona named.

Given(
  '{actorName} {receipt} را با دلیل {string} در انتظار وصول گذاشته باشد',
  (personaName: string, receipt: string, reason: string) =>
    awaitCollectionAsAPrecondition(personaName, receipt, reason),
);

Given(
  '{actorName} {receipt} را با دلیل {string} به پرداخت‌نشده برگردانده باشد',
  (personaName: string, receipt: string, reason: string) =>
    returnToUnpaidAsAPrecondition(personaName, receipt, reason),
);

// Checked, not arranged.
Given('درباره {receipt} تصمیمی گرفته نشده باشد', (receipt: string) =>
  ensureNothingIsDecidedOfTheCheque(receipt),
);

// The two decisions — through the account page.

When(
  '{actor} {receipt} را با دلیل {string} به پرداخت‌نشده برمی گرداند',
  (actor: Actor, receipt: string, reason: string) =>
    returnToUnpaidOnThePage(actor, receipt, reason),
);

When(
  '{actor} {receipt} را با دلیل {string} در انتظار وصول می گذارد',
  (actor: Actor, receipt: string, reason: string) =>
    awaitCollectionOnThePage(actor, receipt, reason),
);

// «تلاش …» — over the API as the actor; a 4xx is required, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند {receipt} را با دلیل {string} به پرداخت‌نشده برگرداند',
  (actor: Actor, receipt: string, reason: string) =>
    attemptToReturnToUnpaid(actor, receipt, reason),
);

When(
  '{actor} تلاش می کند {receipt} را بدون دلیل به پرداخت‌نشده برگرداند',
  (actor: Actor, receipt: string) => attemptToReturnToUnpaid(actor, receipt),
);

// What the account page open shows.

Then('وضعیت {receipt} {string} باشد', (receipt: string, state: string) =>
  actorInTheSpotlight().attemptsTo(EnsureTheChequeStateShownIs(receipt, state)),
);

Then(
  'دریافت سند {string} با نوع {string}، مبلغ {string} و بدون هشدار در دریافت‌های آن باشد',
  (voucher: string, kind: string, amount: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheVoucherLineIsShown(voucher, kind, amount, '-'),
    ),
);

Then(
  'چک {string} با مبلغ {string} و بدون هشدار در دریافت‌های آن باشد',
  (number: string, amount: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheChequeIsShownUnflagged(number, amount),
    ),
);

Then('{receipt} هشدار چک برگشتی نداشته باشد', (receipt: string) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheReceiptHasNoBouncedChequeFlag(receipt),
  ),
);

// What the account list and the account page show, opened by the step.

Then(
  'هشدار حساب مشتری {string} {string} باشد',
  (customer: string, flag: string) => ensureTheAccountIsFlagged(customer, flag),
);

Then(
  'هشدار {receipt} در حساب مشتری {string} {string} باشد',
  (receipt: string, customer: string, flag: string) =>
    ensureTheReceiptIsFlaggedOnTheAccount(receipt, customer, flag),
);

Then(
  'سابقه حساب مشتری {string} شامل {string} با دلیل {string} باشد',
  (customer: string, change: string, reason: string) =>
    ensureTheAccountHistoryHas(customer, change, reason),
);

// A pro-forma's flags — over the API, like «هشدارهای پیش‌فاکتور …».

Then('پیش‌فاکتور {string} هشدار چک برگشتی نداشته باشد', (number: string) =>
  ensureTheProformaHasNoBouncedChequeFlag(number),
);
