import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { EnsureTheListWasWithheld } from '../../screenplay/finance/page-reading';
import {
  allocateTheSetAsideToSalesAsAPrecondition,
  allocateToSalesAsAPrecondition,
  allocateToSalesOnThePage,
  attemptToAllocateToSales,
  attemptToSetAside,
  attemptToViewTheTriage,
  EnsureThePendingTotalIs,
  ensureTheReceiptIsUndecided,
  EnsureTheTriageRowsAre,
  ensureTheTriageStateIs,
  setAsideAsAPrecondition,
  setAsideOnTheTriagePage,
  viewEveryReceiptOfTheDay,
  viewTheReceiptHistory,
  viewTheTriage,
} from '../../screenplay/finance/receipt-triage';
import { receiptLineFromGherkin } from '../../screenplay/finance/receipts-and-credit';
import { AddUndecidedReceiptLinesInNosa } from '../../screenplay/finance/sales-documents';

// finance/receipt-triage.feature, and the treasurer's decisions in the other finance features. What
// sales then sees or is refused, «پیغام خطای دریافت به فروش تخصیص نیافته» and «… دارای تخصیص»
// included, is receipts-and-credit.steps.ts's; «سابقه آن …» and «لزوم ذکر دلیل» are
// proforma-status.steps.ts's.

/** «دریافت کنارگذاشته سند "520"»: the state stands inside the receipt's name. */
const lineOf = (voucher: string) => `دریافت سند "${voucher}"`;

Given(
  'دریافت‌های زیر در نوسا ثبت شده باشند و هنوز تعیین تکلیف نشده باشند',
  (table: DataTable) =>
    performAsTheSystemAdmin(
      AddUndecidedReceiptLinesInNosa(
        table.hashes().map(receiptLineFromGherkin),
      ),
    ),
);

// Decisions already made — over the API, as the persona named.

Given(
  '(اینکه ){actorName} {receipt} را به فروش تخصیص داده باشد',
  (personaName: string, receipt: string) =>
    allocateToSalesAsAPrecondition(personaName, receipt),
);

Given(
  '(اینکه ){actorName} {receipt} را با دلیل {string} کنار گذاشته باشد',
  (personaName: string, receipt: string, reason: string) =>
    setAsideAsAPrecondition(personaName, receipt, reason),
);

Given(
  '(اینکه ){actorName} دریافت کنارگذاشته سند {string} را با دلیل {string} به فروش تخصیص داده باشد',
  (personaName: string, voucher: string, reason: string) =>
    allocateTheSetAsideToSalesAsAPrecondition(
      personaName,
      lineOf(voucher),
      reason,
    ),
);

// Checked, not arranged.
Given('(اینکه ){receipt} هنوز تعیین تکلیف نشده باشد', (receipt: string) =>
  ensureTheReceiptIsUndecided(receipt),
);

// The page.

When('{actor} صفحه دریافت پرداخت را مشاهده می کند', (actor: Actor) =>
  viewTheTriage(actor),
);

When(
  '{actor} دریافت‌های روز {string} را با همه وضعیت‌ها در صفحه دریافت پرداخت مشاهده می کند',
  (actor: Actor, day: string) => viewEveryReceiptOfTheDay(actor, day),
);

When(
  '{actor} {receipt} را به فروش تخصیص می دهد',
  (actor: Actor, receipt: string) => allocateToSalesOnThePage(actor, receipt),
);

When(
  '{actor} دریافت کنارگذاشته سند {string} را با دلیل {string} به فروش تخصیص می دهد',
  (actor: Actor, voucher: string, reason: string) =>
    allocateToSalesOnThePage(actor, lineOf(voucher), reason),
);

When(
  '{actor} {receipt} را با دلیل {string} کنار می گذارد',
  (actor: Actor, receipt: string, reason: string) =>
    setAsideOnTheTriagePage(actor, receipt, reason),
);

When(
  '{actor} سابقه {receipt} را در دریافت پرداخت مشاهده می کند',
  (actor: Actor, receipt: string) => viewTheReceiptHistory(actor, receipt),
);

// «تلاش …» — over the API as the actor; a 4xx is required, «پیغام خطای …» says which.

When('{actor} تلاش می کند صفحه دریافت پرداخت را مشاهده کند', (actor: Actor) =>
  attemptToViewTheTriage(actor),
);

When(
  '{actor} تلاش می کند {receipt} را به فروش تخصیص دهد',
  (actor: Actor, receipt: string) => attemptToAllocateToSales(actor, receipt),
);

When(
  '{actor} تلاش می کند {receipt} را با دلیل {string} کنار بگذارد',
  (actor: Actor, receipt: string, reason: string) =>
    attemptToSetAside(actor, receipt, reason),
);

When(
  '{actor} تلاش می کند {receipt} را بدون دلیل کنار بگذارد',
  (actor: Actor, receipt: string) => attemptToSetAside(actor, receipt),
);

// What the page shows.

Then('ردیف‌های دریافت پرداخت به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheTriageRowsAre(table.hashes())),
);

Then('جمع دریافت‌های منتظر تصمیم {string} باشد', (total: string) =>
  actorInTheSpotlight().attemptsTo(EnsureThePendingTotalIs(total)),
);

Then('ردیف‌های دریافت پرداخت نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheListWasWithheld()),
);

// Where a receipt's triage stands — over the API, read by an observer other than the actor.

Then(
  'وضعیت {receipt} در دریافت پرداخت (همچنان ){string} باشد',
  (receipt: string, state: string) => ensureTheTriageStateIs(receipt, state),
);

Then(
  'وضعیت {receipt} در دریافت پرداخت {string} با دلیل {string} باشد',
  (receipt: string, state: string, reason: string) =>
    ensureTheTriageStateIs(receipt, state, reason),
);
