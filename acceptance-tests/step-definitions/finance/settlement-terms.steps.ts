import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { EnsureProblemDetail } from '../../screenplay/common/problem-detail';
import { theStaleVersionRefusal } from '../../screenplay/common/stale-write-context';
import { thatProforma } from '../../screenplay/finance/proforma-status';
import { ChangeTheProformaInNosa } from '../../screenplay/finance/sales-documents';
import {
  aPrepaymentOnly,
  attemptToChangeThePrepayment,
  attemptToSaveOneDelivery,
  attemptToSaveTheTerms,
  changeTheDeliveryDateAsAPrecondition,
  changeTheDeliveryDateOnThePage,
  changeThePrepaymentAsAPrecondition,
  changeThePrepaymentOnThePage,
  deliveryFromGherkin,
  EnsureTheDeliveriesShownAre,
  EnsureTheDueDateShownIs,
  EnsureTheNosaHintShownIs,
  EnsureTheTermsShownAre,
  EnsureTheTermsStateShownIs,
  ensureTheForecastFallsDueOn,
  ensureTheNumberOfDeliveriesIs,
  ensureTheNumberOfOutObligationsIs,
  ensureTheObligationsAre,
  ensureThePrepaymentAmountIs,
  ensureTheProformaHasNoActiveObligations,
  ensureTheProformaHasNoObligations,
  ensureTheProformaHasNoTerms,
  saveTheDeliveriesAsAPrecondition,
  saveTheDeliveriesOnThePage,
  saveTheTermsAsAPrecondition,
  saveTheTermsOnThePage,
  seeTheTermsAsAPrecondition,
  termFromGherkin,
} from '../../screenplay/finance/settlement-terms';

// finance/settlement-terms.feature (finance area 2, issue #172). Reused from elsewhere: the
// background (finance/viewing-proformas.steps.ts, «امروز … باشد» —
// maintenance-management/common.steps.ts), «… وارد سیستم شده باشد», «اکنون … ساعت … باشد»,
// «پیغام خطای عدم دسترسی نشان داده شود» and «{persona} پیش‌فاکتور … را با تاریخ تأیید … تأیید کرده
// باشد» (step-definitions/common.steps.ts); area 1's moves and their preconditions, «… را مشاهده می
// کند», «هشدارهای آن …» (which knows area 2's two flags), «هشدارهای پیش‌فاکتورها …», «سابقه آن …»
// and «پیغام خطای لزوم ذکر دلیل …» (finance/proforma-status.steps.ts).

const termsFrom = (table: DataTable) => table.hashes().map(termFromGherkin);
const deliveriesFrom = (table: DataTable) =>
  table.hashes().map(deliveryFromGherkin);

// Preconditions — over the API, as یاشار where the Gherkin names nobody, else as the persona.

Given(
  'اینکه برنامه تحویل پیش‌فاکتور {string} به صورت زیر ثبت شده باشد',
  (number: string, table: DataTable) =>
    saveTheDeliveriesAsAPrecondition('یاشار', number, deliveriesFrom(table)),
);

const termsSaved = (number: string, table: DataTable) =>
  saveTheTermsAsAPrecondition('یاشار', number, termsFrom(table));
Given('شرایط تسویه پیش‌فاکتور {string} به صورت زیر ثبت شده باشد', termsSaved);
Given(
  'اینکه شرایط تسویه پیش‌فاکتور {string} به صورت زیر ثبت شده باشد',
  termsSaved,
);

// Checked, not arranged: the truncated database holds no terms.
Given('اینکه پیش‌فاکتور {string} شرایط تسویه نداشته باشد', (number: string) =>
  ensureTheProformaHasNoTerms(number),
);

Given(
  '(اینکه )شرایط تسویه پیش‌فاکتور {string} فقط پیش‌پرداخت {string} {string} باشد',
  (number: string, amount: string, due: string) =>
    saveTheTermsAsAPrecondition('یاشار', number, aPrepaymentOnly(amount, due)),
);

// Nosa, edited in place — the same list re-seeded in the same order (`sales-documents.ts`).
const finalAmountInNosa = (number: string, finalAmount: number) =>
  performAsTheSystemAdmin(ChangeTheProformaInNosa(number, { finalAmount }));
Given(
  'اینکه مبلغ نهایی پیش‌فاکتور {string} در نوسا {int} شده باشد',
  finalAmountInNosa,
);
Given(
  'مبلغ نهایی پیش‌فاکتور {string} در نوسا {int} شده باشد',
  finalAmountInNosa,
);

Given(
  'اینکه روش پرداخت پیش‌فاکتور {string} در نوسا {string} باشد',
  (number: string, paymentMethod: string) =>
    performAsTheSystemAdmin(ChangeTheProformaInNosa(number, { paymentMethod })),
);

Given(
  'توضیحات پیش‌فاکتور {string} در نوسا {string} باشد',
  (number: string, description: string) =>
    performAsTheSystemAdmin(ChangeTheProformaInNosa(number, { description })),
);

Given(
  '{actorName} برنامه تحویل پیش‌فاکتور {string} را با تحویل {int} در تاریخ {string} ثبت کرده باشد',
  (personaName: string, number: string, delivery: number, date: string) =>
    saveTheDeliveriesAsAPrecondition(personaName, number, [
      deliveryFromGherkin({ تحویل: String(delivery), تاریخ: date }),
    ]),
);

Given(
  '{actorName} شرایط تسویه پیش‌فاکتور {string} را به صورت زیر ثبت کرده باشد',
  (personaName: string, number: string, table: DataTable) =>
    saveTheTermsAsAPrecondition(personaName, number, termsFrom(table)),
);

Given(
  '{actorName} تاریخ تحویل {int} پیش‌فاکتور {string} را با دلیل {string} به {string} تغییر داده باشد',
  (
    personaName: string,
    delivery: number,
    number: string,
    reason: string,
    date: string,
  ) =>
    changeTheDeliveryDateAsAPrecondition(
      personaName,
      number,
      delivery,
      date,
      reason,
    ),
);

// The concurrency rule: both read the pro-forma and note the version they saw.
Given(
  '{actorName} و {actorName} هر دو شرایط تسویه پیش‌فاکتور {string} را دیده باشند',
  (first: string, second: string, number: string) =>
    seeTheTermsAsAPrecondition([first, second], number),
);

// «آن» — the pro-forma the scenario's earlier step named.
Given(
  '{actorName} پیش‌پرداخت آن را به {string} تغییر داده باشد',
  (personaName: string, amount: string) =>
    changeThePrepaymentAsAPrecondition(personaName, thatProforma(), amount),
);

// Entering terms and deliveries — through the pro-forma's page.

When(
  '{actor} شرایط تسویه پیش‌فاکتور {string} را به صورت زیر ثبت می کند',
  (actor: Actor, number: string, table: DataTable) =>
    saveTheTermsOnThePage(actor, number, termsFrom(table)),
);

When(
  '{actor} برنامه تحویل پیش‌فاکتور {string} را به صورت زیر ثبت می کند',
  (actor: Actor, number: string, table: DataTable) =>
    saveTheDeliveriesOnThePage(actor, number, deliveriesFrom(table)),
);

When(
  '{actor} برنامه تحویل پیش‌فاکتور {string} را با دلیل {string} به صورت زیر ثبت می کند',
  (actor: Actor, number: string, reason: string, table: DataTable) =>
    saveTheDeliveriesOnThePage(actor, number, deliveriesFrom(table), reason),
);

const deliveryDateOnThePage = (
  actor: Actor,
  delivery: number,
  number: string,
  reason: string,
  date: string,
) => changeTheDeliveryDateOnThePage(actor, number, delivery, date, reason);
When(
  '{actor} تاریخ تحویل {int} پیش‌فاکتور {string} را با دلیل {string} {string} ثبت می کند',
  deliveryDateOnThePage,
);
When(
  '{actor} تاریخ تحویل {int} پیش‌فاکتور {string} را با دلیل {string} به {string} تغییر می دهد',
  deliveryDateOnThePage,
);

When(
  '{actor} پیش‌پرداخت پیش‌فاکتور {string} را با دلیل {string} به {string} تغییر می دهد',
  (actor: Actor, number: string, reason: string, amount: string) =>
    changeThePrepaymentOnThePage(actor, number, amount, reason),
);

// «تلاش …» — over the API as the actor; the step requires a refusal, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند شرایط تسویه پیش‌فاکتور {string} را به صورت زیر ثبت کند',
  (actor: Actor, number: string, table: DataTable) =>
    attemptToSaveTheTerms(actor, number, termsFrom(table)),
);

When(
  '{actor} تلاش می کند شرایط تسویه پیش‌فاکتور {string} را با دلیل {string} به صورت زیر ثبت کند',
  (actor: Actor, number: string, reason: string, table: DataTable) =>
    attemptToSaveTheTerms(actor, number, termsFrom(table), reason),
);

When(
  '{actor} تلاش می کند شرایط تسویه پیش‌فاکتور {string} را با پیش‌پرداخت {string} {string} ثبت کند',
  (actor: Actor, number: string, amount: string, due: string) =>
    attemptToSaveTheTerms(actor, number, aPrepaymentOnly(amount, due)),
);

const oneDelivery = (
  actor: Actor,
  number: string,
  delivery: number,
  date: string,
) => attemptToSaveOneDelivery(actor, number, delivery, date);
When(
  '{actor} تلاش می کند برنامه تحویل پیش‌فاکتور {string} را با تحویل {int} در تاریخ {string} ثبت کند',
  oneDelivery,
);
When(
  '{actor} تلاش می کند برنامه تحویل پیش‌فاکتور {string} را فقط با تحویل {int} در تاریخ {string} ثبت کند',
  oneDelivery,
);

When(
  '{actor} تلاش می کند پیش‌پرداخت پیش‌فاکتور {string} را بدون دلیل به {string} تغییر دهد',
  (actor: Actor, number: string, amount: string) =>
    attemptToChangeThePrepayment(actor, number, amount, {
      withoutAReason: true,
    }),
);

When(
  '{actor} تلاش می کند پیش‌پرداخت پیش‌فاکتور {string} را به {string} تغییر دهد',
  (actor: Actor, number: string, amount: string) =>
    attemptToChangeThePrepayment(actor, number, amount, {
      withoutAReason: false,
    }),
);

// Terms and deliveries as the page shows them, after a «… ثبت می کند».

Then(
  'شرایط تسویه پیش‌فاکتور {string} به صورت زیر باشد',
  (_number: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(EnsureTheTermsShownAre(table.hashes())),
);

Then(
  'شرایط تسویه پیش‌فاکتور {string} {string} باشد',
  (_number: string, state: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheTermsStateShownIs(state)),
);

Then(
  'شرایط تسویه پیش‌فاکتور {string} {string} با جمع {string} باشد',
  (_number: string, state: string, sum: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheTermsStateShownIs(state, sum)),
);

Then(
  'سررسید {string} {string} نمایش داده شود',
  (title: string, shown: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheDueDateShownIs(title, shown)),
);

Then(
  'برنامه تحویل پیش‌فاکتور {string} به صورت زیر باشد',
  (_number: string, table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheDeliveriesShownAre(table.hashes()),
    ),
);

Then(
  'کنار شرایط تسویه، روش پرداخت نوسا {string} و توضیحات {string} نمایش داده شود',
  (paymentMethod: string, description: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheNosaHintShownIs(paymentMethod, description),
    ),
);

// Facts about the record — over the API, read by an observer other than the actor.

Then('پیش‌فاکتور {string} همچنان شرایط تسویه نداشته باشد', (number: string) =>
  ensureTheProformaHasNoTerms(number),
);

Then('شرایط تسویه پیش‌فاکتور {string} (هنوز )ثبت نشده باشد', (number: string) =>
  ensureTheProformaHasNoTerms(number),
);

Then('پیش‌فاکتور {string} تعهد فعالی نداشته باشد', (number: string) =>
  ensureTheProformaHasNoActiveObligations(number),
);

Then('پیش‌فاکتور {string} همچنان برنامه تحویل نداشته باشد', (number: string) =>
  ensureTheNumberOfDeliveriesIs(number, 0),
);

Then(
  'برنامه تحویل پیش‌فاکتور {string} همچنان {int} تحویل داشته باشد',
  (number: string, count: number) =>
    ensureTheNumberOfDeliveriesIs(number, count),
);

Then(
  'مبلغ پیش‌پرداخت پیش‌فاکتور {string} همچنان {string} باشد',
  (number: string, amount: string) =>
    ensureThePrepaymentAmountIs(number, amount),
);

// Obligations — backend rules, read over the API.

Then(
  'تعهدات پیش‌فاکتور {string} به صورت زیر باشد',
  (number: string, table: DataTable) =>
    ensureTheObligationsAre(number, table.hashes(), { activeOnly: false }),
);

Then(
  'تعهدات فعال پیش‌فاکتور {string} به صورت زیر باشد',
  (number: string, table: DataTable) =>
    ensureTheObligationsAre(number, table.hashes(), { activeOnly: true }),
);

Then('پیش‌فاکتور {string} تعهدی نداشته باشد', (number: string) =>
  ensureTheProformaHasNoObligations(number),
);

Then(
  'پیش‌فاکتور {string} {int} تعهد خارج از محاسبه داشته باشد',
  (number: string, count: number) =>
    ensureTheNumberOfOutObligationsIs(number, count),
);

Then(
  'سررسید تعهد پیش‌بینی پیش‌فاکتور {string} {string} باشد',
  (number: string, date: string) => ensureTheForecastFallsDueOn(number, date),
);

// Refusals — the actor's last response, the «تلاش …» just made. Area 1's own sit in
// proforma-status.steps.ts («لزوم ذکر دلیل» among them).

const REFUSALS: Record<string, { status: number; type: string }> = {
  'مجموع شرایط تسویه بیشتر از مبلغ نهایی': {
    status: 400,
    type: 'settlement-terms-exceed-final-amount',
  },
  'الباقی صفر': { status: 400, type: 'settlement-remainder-zero' },
  'بیش از یک الباقی': {
    status: 400,
    type: 'settlement-terms-multiple-remainders',
  },
  'سررسید قبل از تاریخ پیش‌فاکتور': {
    status: 400,
    type: 'settlement-due-date-before-proforma',
  },
  'سررسید نادرست پیش‌پرداخت': {
    status: 400,
    type: 'settlement-prepayment-due-basis',
  },
  'تاریخ تحویل قبل از تاریخ پیش‌فاکتور': {
    status: 400,
    type: 'delivery-date-before-proforma',
  },
  'تغییر شرایط تسویه در این وضعیت مجاز نیست': {
    status: 409,
    type: 'settlement-not-editable',
  },
};

Then(
  new RegExp(`^پیغام خطای (${Object.keys(REFUSALS).join('|')}) نشان داده شود$`),
  (refusal: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureProblemDetail(REFUSALS[refusal].status, REFUSALS[refusal].type),
    ),
);

// 409 `delivery-in-use`, naming the terms that use the delivery in its `terms` extension.
Then(
  'پیغام خطای حذف تحویل مورد استفاده در {string} نشان داده شود',
  (titles: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureProblemDetail(409, 'delivery-in-use'),
      Ensure.that(
        LastResponse.body<{ terms?: string[] }>().terms,
        equals(titles.split('،').map((title) => title.trim())),
      ),
    ),
);

// A stale version: 409 `proforma-changed` for a pro-forma (areas 2 and 3), `customer-account-changed`
// for a customer's account (area 4, receipts-and-credit.feature) — whichever the last «تلاش …» wrote
// (`common/stale-write-context.ts`).
Then('پیغام خطای تغییر توسط کاربر دیگر نشان داده شود', () =>
  actorInTheSpotlight().attemptsTo(
    EnsureProblemDetail(409, theStaleVersionRefusal()),
  ),
);
