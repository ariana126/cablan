import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorCalled, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { withLatinDigits } from '../../screenplay/common/persian-digits';
import { EnsureProblemDetail } from '../../screenplay/common/problem-detail';
import { escapedForARegExp } from '../../screenplay/common/text-patterns';
import {
  attemptToRemoveTheTerms,
  attemptToSaveTheTerms,
  attemptToViewTheInvoiceList,
  beginToRegisterTheTerms,
  EnsureTheDialogWarns,
  EnsureTheDialogWarnsOfNoProforma,
  EnsureTheInvoiceListIsOpen,
  EnsureTheInvoiceListSays,
  EnsureTheInvoiceListWasWithheld,
  EnsureTheInvoicesShownAre,
  EnsureTheRefusalSays,
  ensureEveryObligationShownIs,
  ensureTheInvoiceHasNoWarning,
  ensureTheInvoiceIsNotListed,
  ensureTheInvoiceObligationsHaveNotChanged,
  ensureTheInvoiceStatusIs,
  ensureTheObligationsShownAre,
  ensureTheStillOwedListedIs,
  ensureTheWarningListedIs,
  forgetTheInvoices,
  INVOICE_REFUSAL_SENTENCES,
  oneTerm,
  registerTheTermsInTheOpenDialog,
  removeTheTermsAsAPrecondition,
  removeTheTermsOnThePage,
  saveTheTermsAsAPrecondition,
  saveTheTermsOnThePage,
  termsFromGherkin,
  termsNamed,
  viewTheInvoice,
  viewTheInvoiceList,
} from '../../screenplay/finance/invoices-without-proforma';
import {
  allocateAsAPrecondition,
  allocateOnThePage,
  ensureTheAccountHasNoFirmObligations,
  undoTheAllocationAsAPrecondition,
} from '../../screenplay/finance/receipts-and-credit';
import {
  EnsureNoInvoicesNoticeIsShown,
  FollowTheInvoicesNotice,
} from '../../screenplay/finance/sales-cash-plan';
import {
  ChangeTheInvoiceTotalInNosa,
  RedateTheInvoiceInNosa,
} from '../../screenplay/finance/sales-documents';

// finance/invoices-without-proforma.feature (finance area 3b, issue #185). Reused from elsewhere:
// Nosa's invoices, their links and deletion, conversions, the pro-forma's close and «فاکتور … در
// پیش‌فاکتور … همچنان …» (invoice-conversion.steps.ts); receipts, «تعهدات قطعی حساب مشتری … به صورت
// زیر باشد» and «تعهد تسویه شده است» (receipts-and-credit.steps.ts); «الباقی صفر» and «بیش از یک
// الباقی» (settlement-terms.steps.ts); «لزوم ذکر دلیل» and «سابقه آن …» (proforma-status.steps.ts);
// the sales plan and its notices (sales-cash-plan.steps.ts).

Before(() => {
  forgetTheInvoices();
});

// Preconditions, over the API, as یاشار where the Gherkin names nobody.

Given(
  '(اینکه )شرایط تسویه فاکتور {string} با {string} ثبت شده باشد',
  (invoice: string, terms: string) =>
    saveTheTermsAsAPrecondition('یاشار', invoice, termsNamed(terms)),
);

Given(
  '(اینکه )شرایط تسویه فاکتور {string} به صورت زیر ثبت شده باشد',
  (invoice: string, table: DataTable) =>
    saveTheTermsAsAPrecondition(
      'یاشار',
      invoice,
      termsFromGherkin(table.hashes()),
    ),
);

Given(
  '{actorName} شرایط تسویه فاکتور {string} را با {string} ثبت کرده باشد',
  (personaName: string, invoice: string, terms: string) =>
    saveTheTermsAsAPrecondition(personaName, invoice, termsNamed(terms)),
);

Given(
  '{actorName} شرایط تسویه فاکتور {string} را با دلیل {string} به {string} {string} {string} تغییر داده باشد',
  (
    personaName: string,
    invoice: string,
    reason: string,
    amount: string,
    methods: string,
    due: string,
  ) =>
    saveTheTermsAsAPrecondition(
      personaName,
      invoice,
      oneTerm(amount, methods, due),
      reason,
    ),
);

Given(
  '{actorName} شرایط تسویه فاکتور {string} را با دلیل {string} حذف کرده باشد',
  (personaName: string, invoice: string, reason: string) =>
    removeTheTermsAsAPrecondition(personaName, invoice, reason),
);

// Area 4's steps name a pro-forma after the obligation; an invoice's own has none.

Given(
  '{actorName} {int} ریال از {receipt} را به {obligation} تخصیص داده باشد',
  (personaName: string, amount: number, receipt: string, obligation: string) =>
    allocateAsAPrecondition(personaName, receipt, [{ obligation, amount }]),
);

Given(
  '{actorName} تخصیص {receipt} به {obligation} را با دلیل {string} برگردانده باشد',
  (personaName: string, receipt: string, obligation: string, reason: string) =>
    undoTheAllocationAsAPrecondition(
      personaName,
      receipt,
      { obligation },
      reason,
    ),
);

Given(
  'مبلغ کل فاکتور {string} در نوسا {int} شده باشد',
  (invoice: string, amount: number) =>
    performAsTheSystemAdmin(ChangeTheInvoiceTotalInNosa(invoice, amount)),
);

Given(
  'تاریخ فاکتور {string} در نوسا {string} شده باشد',
  (invoice: string, date: string) =>
    performAsTheSystemAdmin(
      RedateTheInvoiceInNosa(invoice, withLatinDigits(date)),
    ),
);

// Viewing, entering, changing, removing and paying, through the pages.

When(
  '{actor} لیست فاکتورهای بدون پیش‌فاکتور را مشاهده می کند',
  (actor: Actor) => viewTheInvoiceList(actor),
);

When(
  '{actor} لیست فاکتورهای بدون پیش‌فاکتور را با فیلتر وضعیت {string} مشاهده می کند',
  (actor: Actor, choice: string) => viewTheInvoiceList(actor, choice),
);

// Not {string}: sales-returns.feature says this of 10347, a wholly linked invoice this list does not
// hold, and still has a pending step of its own for it. Merge the two when that task is built.
When(
  /^(\S+) فاکتور "(?!10347")([^"]*)" را مشاهده می کند$/,
  (personaName: string, invoice: string) =>
    viewTheInvoice(actorCalled(personaName), invoice),
);

When(
  '{actor} شرایط تسویه فاکتور {string} را به صورت زیر ثبت می کند',
  (actor: Actor, invoice: string, table: DataTable) =>
    saveTheTermsOnThePage(actor, invoice, termsFromGherkin(table.hashes())),
);

When(
  '{actor} شرایط تسویه فاکتور {string} را با {string} ثبت می کند',
  (actor: Actor, invoice: string, terms: string) =>
    saveTheTermsOnThePage(actor, invoice, termsNamed(terms)),
);

When(
  '{actor} شرایط تسویه فاکتور {string} را با دلیل {string} به صورت زیر تغییر می دهد',
  (actor: Actor, invoice: string, reason: string, table: DataTable) =>
    saveTheTermsOnThePage(
      actor,
      invoice,
      termsFromGherkin(table.hashes()),
      reason,
    ),
);

When(
  '{actor} شرایط تسویه فاکتور {string} را با دلیل {string} و {string} تغییر می دهد',
  (actor: Actor, invoice: string, reason: string, terms: string) =>
    saveTheTermsOnThePage(actor, invoice, termsNamed(terms), reason),
);

When(
  '{actor} شرایط تسویه فاکتور {string} را با دلیل {string} حذف می کند',
  (actor: Actor, invoice: string, reason: string) =>
    removeTheTermsOnThePage(actor, invoice, reason),
);

When(
  '{actor} ثبت شرایط تسویه فاکتور {string} را آغاز می کند',
  (actor: Actor, invoice: string) => beginToRegisterTheTerms(actor, invoice),
);

When(
  '{actor} {int} ریال از {receipt} را به {obligation} تخصیص می دهد',
  (actor: Actor, amount: number, receipt: string, obligation: string) =>
    allocateOnThePage(actor, receipt, [{ obligation, amount }]),
);

// «تلاش …», over the API; the step requires a refusal, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند شرایط تسویه فاکتور {string} را به صورت زیر ثبت کند',
  (actor: Actor, invoice: string, table: DataTable) =>
    attemptToSaveTheTerms(actor, invoice, termsFromGherkin(table.hashes())),
);

When(
  '{actor} تلاش می کند شرایط تسویه فاکتور {string} را با {string} ثبت کند',
  (actor: Actor, invoice: string, terms: string) =>
    attemptToSaveTheTerms(actor, invoice, termsNamed(terms)),
);

When(
  '{actor} تلاش می کند شرایط تسویه فاکتور {string} را با دلیل {string} و {string} تغییر دهد',
  (actor: Actor, invoice: string, reason: string, terms: string) =>
    attemptToSaveTheTerms(actor, invoice, termsNamed(terms), reason),
);

When(
  '{actor} تلاش می کند شرایط تسویه فاکتور {string} را بدون دلیل به {string} {string} {string} تغییر دهد',
  (
    actor: Actor,
    invoice: string,
    amount: string,
    methods: string,
    due: string,
  ) => attemptToSaveTheTerms(actor, invoice, oneTerm(amount, methods, due)),
);

When(
  '{actor} تلاش می کند شرایط تسویه فاکتور {string} را با دلیل {string} حذف کند',
  (actor: Actor, invoice: string, reason: string) =>
    attemptToRemoveTheTerms(actor, invoice, reason),
);

When(
  '{actor} تلاش می کند شرایط تسویه فاکتور {string} را بدون دلیل حذف کند',
  (actor: Actor, invoice: string) => attemptToRemoveTheTerms(actor, invoice),
);

When(
  '{actor} تلاش می کند لیست فاکتورهای بدون پیش‌فاکتور را مشاهده کند',
  (actor: Actor) => attemptToViewTheInvoiceList(actor),
);

// The list.

Then('فاکتورها به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheInvoicesShownAre(table.hashes())),
);

// Not one «پیغام {string} …»: other features say their own texts in the same words.
Then(
  /^پیغام "(\d+ فاکتور بدون شرایط تسویه، به مبلغ [\d,]+ ریال)" نشان داده شود$/,
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheInvoiceListSays(sentence)),
);

Then(
  'هشدار فاکتور {string} {string} باشد',
  (invoice: string, warning: string) =>
    ensureTheWarningListedIs(actorInTheSpotlight(), invoice, warning),
);

Then(
  'باقی‌مانده فاکتور {string} در لیست فاکتورهای بدون پیش‌فاکتور {string} باشد',
  (invoice: string, amount: string) =>
    ensureTheStillOwedListedIs(actorInTheSpotlight(), invoice, amount),
);

Then(
  'فاکتور {string} در لیست فاکتورهای بدون پیش‌فاکتور با فیلتر وضعیت {string} نباشد',
  (invoice: string, choice: string) =>
    ensureTheInvoiceIsNotListed(actorInTheSpotlight(), invoice, choice),
);

Then('لیست فاکتورهای بدون پیش‌فاکتور نمایش داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheInvoiceListWasWithheld()),
);

Then('پیغام فاکتورهای بی‌شرایط تسویه نشان داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureNoInvoicesNoticeIsShown()),
);

Then('آن پیغام به لیست فاکتورهای بدون پیش‌فاکتور برود', () =>
  actorInTheSpotlight().attemptsTo(
    FollowTheInvoicesNotice(),
    EnsureTheInvoiceListIsOpen(),
  ),
);

// The invoice's page, after a change the actor made on it.

const obligationsShown =
  (activeOnly: boolean) => (invoice: string, table: DataTable) =>
    ensureTheObligationsShownAre(
      actorInTheSpotlight(),
      invoice,
      table.hashes(),
      { activeOnly },
    );
Then('تعهدات فاکتور {string} به صورت زیر باشد', obligationsShown(false));
Then('تعهدات فعال فاکتور {string} به صورت زیر باشد', obligationsShown(true));

Then(
  'تعهدات فاکتور {string} {string} باشند',
  (invoice: string, state: string) =>
    ensureEveryObligationShownIs(actorInTheSpotlight(), invoice, state),
);

Then('هشدارهای فاکتور {string} "-" باشد', (invoice: string) =>
  ensureTheInvoiceHasNoWarning(actorInTheSpotlight(), invoice),
);

// The terms dialog left open.

Then(
  /^هشدار "(این مشتری پیش‌فاکتوری دارد که هنوز کامل فاکتور نشده است: [^"]*)" نشان داده شود$/,
  (warning: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheDialogWarns(warning)),
);

Then('هشدار پیش‌فاکتور هنوز کامل فاکتورنشده نشان داده نشود', () =>
  actorInTheSpotlight().attemptsTo(EnsureTheDialogWarnsOfNoProforma()),
);

Then(
  '{actor} بتواند شرایط تسویه فاکتور {string} را با {string} ثبت کند',
  (actor: Actor, invoice: string, terms: string) =>
    registerTheTermsInTheOpenDialog(actor, invoice, termsNamed(terms)),
);

// Facts, over the API, read by an observer other than the actor.

Then(
  'وضعیت فاکتور {string} (همچنان ){string} باشد',
  (invoice: string, status: string) =>
    ensureTheInvoiceStatusIs(invoice, status),
);

Then('تعهدات فاکتور {string} تغییری نکرده باشد', (invoice: string) =>
  ensureTheInvoiceObligationsHaveNotChanged(invoice),
);

Then('تعهدات قطعی حساب مشتری {string} خالی باشد', (customer: string) =>
  ensureTheAccountHasNoFirmObligations(customer),
);

// Refusals: the actor's last response.

const REFUSALS: Record<string, string> = {
  'جمع شرایط تسویه با مبلغ بدون پیش‌فاکتور برابر نیست':
    'invoice-terms-total-mismatch',
  'سررسید قبل از تاریخ فاکتور': 'invoice-term-due-before-invoice',
  'مبلغ قسط صفر': 'settlement-amount-zero',
};

Then(
  new RegExp(`^پیغام خطای (${Object.keys(REFUSALS).join('|')}) نشان داده شود$`),
  (refusal: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureProblemDetail(400, REFUSALS[refusal]),
    ),
);

Then(
  new RegExp(
    `^پیغام خطای "(${INVOICE_REFUSAL_SENTENCES.map(escapedForARegExp).join('|')})" نشان داده شود$`,
  ),
  (sentence: string) =>
    actorInTheSpotlight().attemptsTo(EnsureTheRefusalSays(sentence)),
);
