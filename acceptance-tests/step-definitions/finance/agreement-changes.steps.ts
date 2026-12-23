import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { escapedForARegExp } from '../../screenplay/common/text-patterns';
import {
  AGREEMENT_REFUSAL_SENTENCES,
  attemptToLink,
  EnsureItIsSaid,
  EnsureTheAgreementRefusalSays,
  EnsureTheEndingShownIs,
  EnsureTheLinksShownAre,
  EnsureThePrepaymentDetailsSay,
  EnsureTheProposedTermsAre,
  ensureTheProformaHasNoLink,
  ensureTheStatusHasNotChanged,
  forgetTheLinksNoted,
  linkAsAPrecondition,
  linkOnThePage,
  removeTheLinkOnThePage,
  startEditingTheTerms,
  startTheReplacementOnThePage,
} from '../../screenplay/finance/agreement-changes';
import { ensureTheReleasedIs } from '../../screenplay/finance/receipts-and-credit';
import { DeleteTheProformaInNosa } from '../../screenplay/finance/sales-documents';

// finance/agreement-changes.feature (finance area 7b, issue #187): the links between pro-formas and
// what ending one shows. Everything else it says is defined where it belongs: the moves, their
// attempts and preconditions, «… هر دو … دیده باشند» and «سابقه پیش‌فاکتور … شامل …» in
// proforma-status.steps.ts («… باطل کرده باشد» in audit-logging/viewing-audit-log.steps.ts); terms,
// deliveries and obligations in settlement-terms.steps.ts; invoices in invoice-conversion.steps.ts;
// receipts and credit in receipts-and-credit.steps.ts; cheques in cheques.steps.ts; the sales plan in
// sales-cash-plan.steps.ts.

Before(() => {
  forgetTheLinksNoted();
});

// Preconditions — links over the API, as the persona named.

Given(
  '(اینکه ){actorName} پیش‌فاکتور {string} را با دلیل {string} جایگزین پیش‌فاکتور {string} ثبت کرده باشد',
  (personaName: string, number: string, reason: string, other: string) =>
    linkAsAPrecondition(personaName, 'replacement', number, other, reason),
);

Given(
  '(اینکه ){actorName} پیش‌فاکتور {string} را الحاقیه پیش‌فاکتور {string} ثبت کرده باشد',
  (personaName: string, number: string, other: string) =>
    linkAsAPrecondition(personaName, 'add-on', number, other),
);

Given('پیش‌فاکتور {string} در نوسا حذف شده باشد', (number: string) =>
  performAsTheSystemAdmin(DeleteTheProformaInNosa(number)),
);

// Recording and removing a link — through the pro-forma's page.

When(
  '{actor} پیش‌فاکتور {string} را با دلیل {string} جایگزین پیش‌فاکتور {string} ثبت می کند',
  (actor: Actor, number: string, reason: string, other: string) =>
    linkOnThePage(actor, 'replacement', number, other, reason),
);

When(
  '{actor} پیش‌فاکتور {string} را الحاقیه پیش‌فاکتور {string} ثبت می کند',
  (actor: Actor, number: string, other: string) =>
    linkOnThePage(actor, 'add-on', number, other),
);

When(
  '{actor} ثبت جایگزینی پیش‌فاکتور {string} را با پیش‌فاکتور قبلی {string} آغاز می کند',
  (actor: Actor, number: string, other: string) =>
    startTheReplacementOnThePage(actor, number, other),
);

const linkRemoved = (actor: Actor, number: string, reason: string) =>
  removeTheLinkOnThePage(actor, number, reason);
When(
  '{actor} پیوند پیش‌فاکتور {string} را با دلیل {string} حذف می کند',
  linkRemoved,
);
When(
  '{actor} از صفحه پیش‌فاکتور {string} پیوند جایگزینی را با دلیل {string} حذف می کند',
  linkRemoved,
);

When(
  '{actor} ویرایش شرایط تسویه پیش‌فاکتور {string} را آغاز می کند',
  (actor: Actor, number: string) => startEditingTheTerms(actor, number),
);

// «تلاش …» — over the API; the step requires a refusal, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را با دلیل {string} جایگزین پیش‌فاکتور {string} ثبت کند',
  (actor: Actor, number: string, reason: string, other: string) =>
    attemptToLink(actor, 'replacement', number, other, reason),
);

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را بدون دلیل جایگزین پیش‌فاکتور {string} ثبت کند',
  (actor: Actor, number: string, other: string) =>
    attemptToLink(actor, 'replacement', number, other),
);

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را الحاقیه پیش‌فاکتور {string} ثبت کند',
  (actor: Actor, number: string, other: string) =>
    attemptToLink(actor, 'add-on', number, other),
);

// Refusals in their own words. Not {string}: other features quote theirs in the same sentence.
Then(
  new RegExp(
    `^پیغام خطای "(${AGREEMENT_REFUSAL_SENTENCES.map(escapedForARegExp).join('|')})" نشان داده شود$`,
  ),
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheAgreementRefusalSays(sentence)),
);

// Facts — over the API, read by an observer other than the actor.

Then('پیش‌فاکتور {string} پیوندی نداشته باشد', (number: string) =>
  ensureTheProformaHasNoLink(number),
);

Then('وضعیت پیش‌فاکتور {string} تغییری نکرده باشد', (number: string) =>
  ensureTheStatusHasNotChanged(number),
);

Then(
  'آزادشده {obligation} پیش‌فاکتور {string} {string}، تسویه‌شده آن {string} و باقی‌مانده آن {string} باشد',
  (
    obligation: string,
    number: string,
    released: string,
    settled: string,
    stillOwed: string,
  ) => ensureTheReleasedIs(number, obligation, released, settled, stillOwed),
);

// What the page viewed, or the dialog left open, shows.

Then('پیوندهای آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheLinksShownAre(table.hashes())),
);

Then('اثر بر پیش‌پرداخت به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheEndingShownIs(table.hashes())),
);

Then('جزئیات پیش‌پرداخت آن شامل {string} باشد', (text: string) =>
  actorInTheSpotlight().attemptsTo(EnsureThePrepaymentDetailsSay(text)),
);

Then('شرایط پیشنهادی به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProposedTermsAre(table.hashes())),
);

const itIsSaid = (sentence: string) =>
  actorInTheSpotlight().attemptsTo(EnsureItIsSaid(sentence));

// The sentences this feature quotes, each by its opening words, so a bare «"…" نشان داده شود» stays
// free for other features.
Then(
  /^"((?:به اعتبار مشتری: |با ثبت، پیش‌فاکتور |ابتدا فاکتورهای این پیش‌فاکتور |پیشنهاد بر اساس شرایط پیش‌فاکتور )[^"]*)" نشان داده شود$/,
  itIsSaid,
);
Then(/^هشدار "(تا تأیید پیش‌فاکتور جدید [^"]*)" نشان داده شود$/, itIsSaid);
