import { Before, DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import { EnsureProblemDetail } from '../../screenplay/common/problem-detail';
import { withLatinDigits } from '../../screenplay/common/persian-digits';
import {
  attemptToConvert,
  attemptToUndo,
  convertAsAPrecondition,
  convertOnThePage,
  EnsureTheInvoicesShownAre,
  EnsureThePrepaymentShareShownIs,
  EnsureTheProposedFirmObligationsAre,
  EnsureTheProposedShrinksAre,
  ensureEveryFirmObligationOfTheInvoiceReads,
  ensureTheFirmObligationsOfTheInvoiceAre,
  ensureTheInvoicesAre,
  ensureTheInvoiceStatusIs,
  ensureTheNumberOfFirmObligationsOfTheInvoiceIs,
  ensureTheObligationsHaveNotChanged,
  firmChangeFromGherkin,
  forgetThatInvoice,
  seeTheProposalAsAPrecondition,
  shrinkChangeFromGherkin,
  theInvoiceThatWasNamed,
  undoAsAPrecondition,
  undoOnThePage,
  viewTheProposalOnThePage,
} from '../../screenplay/finance/invoice-conversion';
import { forgetTheNotedObligations } from '../../screenplay/finance/obligation-baseline';
import {
  attemptToMoveTheProforma,
  EnsureTheHistoryStartsWith,
  ensureTheProformaStatusIs,
  moveTheProformaAsAPrecondition,
  thatProforma,
} from '../../screenplay/finance/proforma-status';
import {
  AddInvoicesInNosa,
  ChangeTheInvoiceAmountInNosa,
  DeleteTheInvoiceInNosa,
  InvoiceInNosa,
  UnlinkTheInvoiceInNosa,
} from '../../screenplay/finance/sales-documents';
import {
  attemptToChangeThePrepayment,
  deliveryFromGherkin,
  ensureTheProformaHasNoTerms,
  saveTheDeliveriesAsAPrecondition,
} from '../../screenplay/finance/settlement-terms';

// finance/invoice-conversion.feature (finance area 3, issue #174). Reused from elsewhere: the
// background's start date and pro-formas (finance/viewing-proformas.steps.ts), «شرایط تسویه
// پیش‌فاکتور … به صورت زیر ثبت شده باشد», «اینکه برنامه تحویل …», «مبلغ نهایی پیش‌فاکتور … در نوسا …
// شده باشد», the delivery-date change, «تعهدات (فعال) پیش‌فاکتور … به صورت زیر باشد» (which reads
// area 3's «فاکتور» column and out-reasons) and area 2's refusals «سررسید قبل از تاریخ پیش‌فاکتور»
// and «تغییر توسط کاربر دیگر» (finance/settlement-terms.steps.ts); area 1's approvals and moves,
// «پیش‌فاکتور … تغییر وضعیتی نداشته باشد», «… را مشاهده می کند», «اقدامات مجاز آن …», «هشدارهای آن
// …» (which knows area 3's two flags), «هشدارهای پیش‌فاکتورها …», «تعداد فاکتورهای پیش‌فاکتورها …»,
// «وضعیت پیش‌فاکتور … همچنان …», «… را با دلیل … باطل کند» and the refusal «لزوم ذکر دلیل»
// (finance/proforma-status.steps.ts); «امروز … باشد» (maintenance-management/common.steps.ts);
// «اکنون … ساعت … باشد», «… وارد سیستم شده باشد» and «پیغام خطای عدم دسترسی نشان داده شود»
// (step-definitions/common.steps.ts).

Before(() => {
  forgetThatInvoice();
  forgetTheNotedObligations();
});

const firmChangesFrom = (table: DataTable) =>
  table.hashes().map(firmChangeFromGherkin);
const shrinkChangesFrom = (table: DataTable) =>
  table.hashes().map(shrinkChangeFromGherkin);

const invoiceCustomerFrom = (
  row: Record<string, string>,
): Pick<InvoiceInNosa, 'customer'> => {
  const detailCode = row['کد تفصیلی']?.trim();
  if (detailCode === undefined) {
    return {};
  }
  return {
    customer:
      detailCode === '-' ? null : { detailCode, name: row['مشتری'].trim() },
  };
};

/**
 * «فاکتورهای فروش زیر در نوسا ثبت شده باشند» — one Gherkin row per (invoice, pro-forma) line,
 * grouped by number into one invoice with several lines, in the table's order. «-» for the
 * pro-forma is an invoice with no pro-forma line; the customer is sent only where the table has its
 * columns (sales-cash-plan.feature), «-» being none.
 */
const invoicesFrom = (table: DataTable): InvoiceInNosa[] => {
  const invoices: InvoiceInNosa[] = [];
  for (const row of table.hashes()) {
    const number = row['شماره'].trim();
    const proformaNumber = row['پیش‌فاکتور'].trim();
    const lines =
      proformaNumber === '-'
        ? []
        : [
            {
              proformaNumber,
              amount: Number(withLatinDigits(row['مبلغ برای پیش‌فاکتور'])),
            },
          ];
    const invoice = invoices.find((candidate) => candidate.number === number);
    if (invoice) {
      invoice.lines.push(...lines);
    } else {
      invoices.push({
        number,
        date: withLatinDigits(row['تاریخ'].trim()),
        totalAmount: Number(withLatinDigits(row['مبلغ کل'])),
        ...invoiceCustomerFrom(row),
        lines,
      });
    }
  }
  return invoices;
};

// Preconditions — over the API, as یاشار where the Gherkin names nobody, else as the persona.

// Area 2's «اینکه …» twin lives in settlement-terms.steps.ts.
Given(
  'برنامه تحویل پیش‌فاکتور {string} به صورت زیر ثبت شده باشد',
  (number: string, table: DataTable) =>
    saveTheDeliveriesAsAPrecondition(
      'یاشار',
      number,
      table.hashes().map(deliveryFromGherkin),
    ),
);

const invoicesInNosa = (table: DataTable) =>
  performAsTheSystemAdmin(AddInvoicesInNosa(invoicesFrom(table)));
Given('فاکتورهای فروش زیر در نوسا ثبت شده باشند', invoicesInNosa);
Given('اینکه فاکتورهای فروش زیر در نوسا ثبت شده باشند', invoicesInNosa);

Given(
  '(اینکه )فاکتور {string} پیش‌فاکتور {string} طبق پیشنهاد به تعهد قطعی تبدیل شده باشد',
  (invoice: string, proforma: string) =>
    convertAsAPrecondition('یاشار', invoice, proforma),
);

// Checked, not arranged: an invoice nobody converted reads «تبدیل‌نشده».
Given(
  'فاکتور {string} در پیش‌فاکتور {string} تبدیل نشده باشد',
  (invoice: string, proforma: string) =>
    ensureTheInvoiceStatusIs(invoice, proforma, 'تبدیل‌نشده'),
);

// Checked, not arranged: the background approved it and nothing moved it since.
Given(
  '(اینکه )پیش‌فاکتور {string} تغییر وضعیت دیگری نداشته باشد',
  (number: string) => ensureTheProformaStatusIs(number, 'تأییدشده'),
);

const closed = (number: string, reason: string) =>
  moveTheProformaAsAPrecondition('یاشار', number, 'close', { reason });
Given('پیش‌فاکتور {string} با دلیل {string} مختومه شده باشد', closed);
Given('اینکه پیش‌فاکتور {string} با دلیل {string} مختومه شده باشد', closed);

Given(
  'پیش‌فاکتور {string} بدون شرایط تسویه با تاریخ تأیید {string} تأیید شده باشد',
  async (number: string, approvalDate: string) => {
    await ensureTheProformaHasNoTerms(number);
    await moveTheProformaAsAPrecondition('یاشار', number, 'approve', {
      approvalDate,
    });
  },
);

Given(
  '{actorName} پیش‌فاکتور {string} را با دلیل {string} بازگشایی کرده باشد',
  (personaName: string, number: string, reason: string) =>
    moveTheProformaAsAPrecondition(personaName, number, 'reopen', { reason }),
);

// Nosa, edited in place — the same invoices re-seeded, only that one changed (`sales-documents.ts`).

Given(
  'مبلغ فاکتور {string} برای پیش‌فاکتور {string} در نوسا {int} شده باشد',
  (invoice: string, proforma: string, amount: number) =>
    performAsTheSystemAdmin(
      ChangeTheInvoiceAmountInNosa(invoice, proforma, amount),
    ),
);

Given(
  'فاکتور {string} در نوسا دیگر به پیش‌فاکتور {string} وصل نباشد',
  (invoice: string, proforma: string) =>
    performAsTheSystemAdmin(UnlinkTheInvoiceInNosa(invoice, proforma)),
);

Given('فاکتور {string} در نوسا حذف شده باشد', (invoice: string) =>
  performAsTheSystemAdmin(DeleteTheInvoiceInNosa(invoice)),
);

Given(
  '{actorName} فاکتور {string} پیش‌فاکتور {string} را طبق پیشنهاد به تعهد قطعی تبدیل کرده باشد',
  (personaName: string, invoice: string, proforma: string) =>
    convertAsAPrecondition(personaName, invoice, proforma),
);

Given(
  '(اینکه ){actorName} تبدیل فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} برگردانده باشد',
  (personaName: string, invoice: string, proforma: string, reason: string) =>
    undoAsAPrecondition(personaName, invoice, proforma, reason),
);

// The concurrency rules: the personas read the proposal and note it; a later conversion of theirs
// sends what they saw (its version and invoice amount).
Given(
  '{actorName} و {actorName} هر دو پیشنهاد تبدیل فاکتور {string} پیش‌فاکتور {string} را دیده باشند',
  (first: string, second: string, invoice: string, proforma: string) =>
    seeTheProposalAsAPrecondition([first, second], invoice, proforma),
);

Given(
  '{actorName} پیشنهاد تبدیل فاکتور {string} پیش‌فاکتور {string} را دیده باشد',
  (personaName: string, invoice: string, proforma: string) =>
    seeTheProposalAsAPrecondition([personaName], invoice, proforma),
);

// «آن» — the invoice (and its pro-forma) the scenario's earlier step named.
Given(
  '{actorName} آن را طبق پیشنهاد به تعهد قطعی تبدیل کرده باشد',
  (personaName: string) => {
    const { invoiceNumber, proformaNumber } = theInvoiceThatWasNamed();
    return convertAsAPrecondition(personaName, invoiceNumber, proformaNumber);
  },
);

// Viewing, converting and undoing — through the pro-forma's page.

When(
  '{actor} پیشنهاد تبدیل فاکتور {string} پیش‌فاکتور {string} را مشاهده می کند',
  (actor: Actor, invoice: string, proforma: string) =>
    viewTheProposalOnThePage(actor, invoice, proforma),
);

When(
  '{actor} فاکتور {string} پیش‌فاکتور {string} را طبق پیشنهاد به تعهد قطعی تبدیل می کند',
  (actor: Actor, invoice: string, proforma: string) =>
    convertOnThePage(actor, invoice, proforma),
);

When(
  '{actor} فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} و تعهدات قطعی زیر تبدیل می کند',
  (
    actor: Actor,
    invoice: string,
    proforma: string,
    reason: string,
    table: DataTable,
  ) =>
    convertOnThePage(actor, invoice, proforma, {
      reason,
      firm: firmChangesFrom(table),
    }),
);

When(
  '{actor} فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} و کاهش پیش‌بینی زیر تبدیل می کند',
  (
    actor: Actor,
    invoice: string,
    proforma: string,
    reason: string,
    table: DataTable,
  ) =>
    convertOnThePage(actor, invoice, proforma, {
      reason,
      shrinks: shrinkChangesFrom(table),
    }),
);

When(
  '{actor} تبدیل فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} برمی گرداند',
  (actor: Actor, invoice: string, proforma: string, reason: string) =>
    undoOnThePage(actor, invoice, proforma, reason),
);

// «تلاش …» — over the API as the actor; the step requires a refusal, «پیغام خطای …» says which.

When(
  '{actor} تلاش می کند فاکتور {string} پیش‌فاکتور {string} را طبق پیشنهاد به تعهد قطعی تبدیل کند',
  (actor: Actor, invoice: string, proforma: string) =>
    attemptToConvert(actor, invoice, proforma),
);

When(
  '{actor} تلاش می کند فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} و تعهدات قطعی زیر تبدیل کند',
  (
    actor: Actor,
    invoice: string,
    proforma: string,
    reason: string,
    table: DataTable,
  ) =>
    attemptToConvert(actor, invoice, proforma, {
      reason,
      firm: firmChangesFrom(table),
    }),
);

When(
  '{actor} تلاش می کند فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} و کاهش پیش‌بینی زیر تبدیل کند',
  (
    actor: Actor,
    invoice: string,
    proforma: string,
    reason: string,
    table: DataTable,
  ) =>
    attemptToConvert(actor, invoice, proforma, {
      reason,
      shrinks: shrinkChangesFrom(table),
    }),
);

When(
  '{actor} تلاش می کند تبدیل فاکتور {string} پیش‌فاکتور {string} را با دلیل {string} برگرداند',
  (actor: Actor, invoice: string, proforma: string, reason: string) =>
    attemptToUndo(actor, invoice, proforma, reason),
);

// Area 1's and area 2's writes, refused while an invoice is converted.

When(
  '{actor} تلاش می کند پیش‌فاکتور {string} را با دلیل {string} به در انتظار تأیید برگرداند',
  (actor: Actor, number: string, reason: string) =>
    attemptToMoveTheProforma(actor, number, 'step-back', { reason }),
);

When(
  '{actor} تلاش می کند پیش‌پرداخت پیش‌فاکتور {string} را با دلیل {string} به {string} تغییر دهد',
  (actor: Actor, number: string, reason: string, amount: string) =>
    attemptToChangeThePrepayment(actor, number, amount, {
      withoutAReason: false,
      reason,
    }),
);

// What the page shows, after «… را مشاهده می کند» / «… پیشنهاد … را مشاهده می کند».

Then('فاکتورهای آن به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheInvoicesShownAre(table.hashes())),
);

Then('سهم پیش‌پرداخت آن {string} باشد', (share: string) =>
  actorInTheSpotlight().attemptsTo(EnsureThePrepaymentShareShownIs(share)),
);

Then(
  'سهم پیش‌پرداخت آن {string} با مانده سهم پیش‌پرداخت {string} باشد',
  (share: string, shareLeft: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureThePrepaymentShareShownIs(share, shareLeft),
    ),
);

Then('تعهدات قطعی پیشنهادی به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(
    EnsureTheProposedFirmObligationsAre(table.hashes()),
  ),
);

Then('کاهش پیش‌بینی پیشنهادی به صورت زیر باشد', (table: DataTable) =>
  actorInTheSpotlight().attemptsTo(EnsureTheProposedShrinksAre(table.hashes())),
);

Then(
  'سابقه آن از جدیدترین به قدیمی ترین با ردیف‌های زیر شروع شود',
  (table: DataTable) =>
    actorInTheSpotlight().attemptsTo(
      EnsureTheHistoryStartsWith(table.hashes()),
    ),
);

// Facts about the record — over the API, read by an observer other than the actor.

Then(
  'فاکتورهای پیش‌فاکتور {string} به صورت زیر باشد',
  (proforma: string, table: DataTable) =>
    ensureTheInvoicesAre(proforma, table.hashes()),
);

Then(
  'تعهدات قطعی فاکتور {string} در پیش‌فاکتور {string} به صورت زیر باشد',
  (invoice: string, proforma: string, table: DataTable) =>
    ensureTheFirmObligationsOfTheInvoiceAre(invoice, proforma, table.hashes()),
);

// «آن» pro-forma: the one the scenario's earlier steps named.
Then(
  'تعهدات قطعی فاکتور {string} {string} باشند',
  (invoice: string, state: string) =>
    ensureEveryFirmObligationOfTheInvoiceReads(invoice, thatProforma(), state),
);

const invoiceStatus = (invoice: string, proforma: string, status: string) =>
  ensureTheInvoiceStatusIs(invoice, proforma, status);
Then('فاکتور {string} در پیش‌فاکتور {string} {string} باشد', invoiceStatus);
Then(
  'فاکتور {string} در پیش‌فاکتور {string} همچنان {string} باشد',
  invoiceStatus,
);

Then('تعهدات پیش‌فاکتور {string} تغییری نکرده باشد', (proforma: string) =>
  ensureTheObligationsHaveNotChanged(proforma),
);

Then(
  'پیش‌فاکتور {string} فقط {int} تعهد قطعی از فاکتور {string} داشته باشد',
  (proforma: string, count: number, invoice: string) =>
    ensureTheNumberOfFirmObligationsOfTheInvoiceIs(proforma, count, invoice),
);

// Refusals — the actor's last response, the «تلاش …» just made. Reused, and matched by their own
// maps: «لزوم ذکر دلیل» (proforma-move-reason-required, proforma-status.steps.ts), «سررسید قبل از
// تاریخ پیش‌فاکتور» (settlement-due-date-before-proforma) and «تغییر توسط کاربر دیگر»
// (proforma-changed, both settlement-terms.steps.ts).

const REFUSALS: Record<string, { status: number; type: string }> = {
  'جمع تعهد قطعی با مبلغ قابل تبدیل برابر نیست': {
    status: 400,
    type: 'conversion-firm-total-mismatch',
  },
  'مبلغ تعهد قطعی صفر': { status: 400, type: 'conversion-firm-amount-zero' },
  'جمع کاهش پیش‌بینی با مبلغ قابل تبدیل برابر نیست': {
    status: 400,
    type: 'conversion-shrink-total-mismatch',
  },
  'پیش‌بینی کمتر از صفر': {
    status: 400,
    type: 'conversion-forecast-below-zero',
  },
  'پیش‌فاکتور تأییدشده نیست': { status: 409, type: 'proforma-not-approved' },
  'شرایط تسویه ناقص': { status: 409, type: 'settlement-terms-incomplete' },
  'مغایرت مبلغ با تعهدات': { status: 409, type: 'obligations-mismatch' },
  'فاکتور قبلاً تبدیل شده': { status: 409, type: 'invoice-already-converted' },
  'پیش‌فاکتور دارای فاکتور تبدیل‌شده': {
    status: 409,
    type: 'proforma-has-converted-invoices',
  },
  'تغییر شرایط تسویه پیش‌فاکتور دارای فاکتور تبدیل‌شده': {
    status: 409,
    type: 'settlement-terms-locked-by-conversion',
  },
  'تغییر مبلغ فاکتور در نوسا': { status: 409, type: 'invoice-amount-changed' },
};

Then(
  new RegExp(`^پیغام خطای (${Object.keys(REFUSALS).join('|')}) نشان داده شود$`),
  (refusal: string) =>
    actorInTheSpotlight().attemptsTo(
      EnsureProblemDetail(REFUSALS[refusal].status, REFUSALS[refusal].type),
    ),
);
