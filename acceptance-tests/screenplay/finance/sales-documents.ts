import { d, Interaction, Task } from '@serenity-js/core';
import {
  and,
  Ensure,
  isGreaterThan,
  isLessThan,
} from '@serenity-js/assertions';
import { LastResponse, PostRequest, PutRequest, Send } from '@serenity-js/rest';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';

/** One pro-forma as Nosa holds it, in the Gherkin's terms — the series included. */
export interface ProformaInNosa {
  series: number;
  number: string;
  /** Jalali, as the Gherkin writes it — «1405/09/14». */
  date: string;
  /** Jalali, or `null` when Nosa records no validity. */
  validUntil: string | null;
  /** `null` for a customer matching no detail account — the Gherkin leaves both cells empty. */
  customer: { detailCode: string; name: string } | null;
  finalAmount: number;
  /** Nosa's payment-method text (`_PaymentMethods.pm_Name`, area 2); absent = none. */
  paymentMethod?: string;
  /** Nosa's description (`pr_Desc`, area 2); absent = none. */
  description?: string;
}

/** One sales invoice as Nosa holds it (area 3): a line per pro-forma it was issued from. */
export interface InvoiceInNosa {
  number: string;
  /** Jalali, as the Gherkin writes it. */
  date: string;
  totalAmount: number;
  lines: { proformaNumber: string; amount: number }[];
}

/**
 * What the suite last made true of the world outside Cablan, this scenario: the start date and the
 * pro-formas in Nosa. Only for reaching a pro-forma finance can't see
 * (`proforma-status.ts#referenceOfTheProforma`); reset before every scenario, since the truncate
 * resets the backend's side.
 */
let financeStartDate: string | undefined;
let proformasInNosa: readonly ProformaInNosa[] = [];
let invoicesInNosa: readonly InvoiceInNosa[] = [];

export const forgetTheSalesDocuments = (): void => {
  financeStartDate = undefined;
  proformasInNosa = [];
  invoicesInNosa = [];
};

/** The Jalali start date the scenario set, if it set one. */
export const theFinanceStartDate = (): string | undefined => financeStartDate;

/** The series-20 pro-forma with this number the scenario put in Nosa, if any. */
export const theProformaInNosaNumbered = (
  number: string,
): ProformaInNosa | undefined =>
  proformasInNosa.find(
    (proforma) => proforma.series === 20 && proforma.number === number,
  );

/** The test stack's answer to a testing call — whichever 2xx it chooses. */
const EnsureTheTestStackAgreed = () =>
  Ensure.that(LastResponse.status(), and(isGreaterThan(199), isLessThan(300)));

/**
 * «تاریخ شروع مالی … باشد» — finance reads nothing dated before this Jalali day. Made true per
 * scenario through the test stack's `PUT testing/finance/start-date` `{ date: "YYYY-MM-DD" }`,
 * rather than trusting `FINANCE_START_DATE` in `backend/.env.test.example` to still say 2026-10-23:
 * no endpoint reads that setting back, so a step "asserting" it could only pass vacuously.
 */
export const LetTheFinanceStartDateBe = (jalaliDate: string): Task =>
  Task.where(
    d`#actor lets the finance start date be ${jalaliDate}`,
    PutTheFinanceStartDate(jalaliDate),
    Interaction.where(d`#actor notes the start date ${jalaliDate}`, () => {
      financeStartDate = jalaliDate;
    }),
  );

/** The start date moved without noting it — for a look behind the scenes that puts it back. */
export const PutTheFinanceStartDate = (jalaliDate: string): Task =>
  Task.where(
    d`#actor puts the finance start date at ${jalaliDate}`,
    Send.a(
      PutRequest.to('testing/finance/start-date').with({
        date: jalaliDateToIsoDate(jalaliDate),
      }),
    ),
    EnsureTheTestStackAgreed(),
  );

/**
 * «پیش‌فاکتورهای زیر در نوسا ثبت شده باشند» — exactly these pro-formas are in Nosa. The suite never
 * reaches Nosa: under `NODE_ENV=test` the backend reads sales documents from an in-memory source,
 * which `POST testing/finance/proformas` replaces wholesale (and the between-scenario truncate
 * clears). Dates cross HTTP as ISO Gregorian, an empty «اعتبار تا» as `null`, and a customer
 * with neither a detail code nor a name as `null` (the endpoint refuses empty strings).
 */
export const RecordProformasInNosa = (
  proformas: readonly ProformaInNosa[],
): Task =>
  Task.where(
    `#actor records ${proformas.length} pro-formas in Nosa`,
    Send.a(
      PostRequest.to('testing/finance/proformas').with({
        proformas: proformas.map((proforma) => ({
          series: proforma.series,
          number: proforma.number,
          date: jalaliDateToIsoDate(proforma.date),
          validUntil:
            proforma.validUntil === null
              ? null
              : jalaliDateToIsoDate(proforma.validUntil),
          customer:
            proforma.customer === null ? null : { ...proforma.customer },
          finalAmount: proforma.finalAmount,
          // Sent only when stated: area 0's and area 1's seeding stays as it was.
          ...(proforma.paymentMethod !== undefined
            ? { paymentMethod: proforma.paymentMethod }
            : {}),
          ...(proforma.description !== undefined
            ? { description: proforma.description }
            : {}),
        })),
      }),
    ),
    EnsureTheTestStackAgreed(),
    Interaction.where('#actor notes the pro-formas in Nosa', () => {
      proformasInNosa = [...proformas];
    }),
  );

/**
 * «مبلغ نهایی پیش‌فاکتور … در نوسا … شده باشد», «روش پرداخت / توضیحات پیش‌فاکتور … در نوسا … باشد»
 * (area 2) — one series-20 pro-forma changed in place in Nosa. The in-memory source keys a
 * pro-forma by its seeding position (`in-memory-<n>`), so the **same list in the same order** is
 * sent again with only that pro-forma changed — reordering would give it another key and orphan the
 * record Cablan keeps for it (terms, deliveries, obligations, status).
 */
export const ChangeTheProformaInNosa = (
  number: string,
  change: Partial<
    Pick<ProformaInNosa, 'finalAmount' | 'paymentMethod' | 'description'>
  >,
): Task => {
  if (!theProformaInNosaNumbered(number)) {
    throw new Error(
      `Pro-forma ${number} is not among the series-20 pro-formas this scenario put in Nosa.`,
    );
  }
  return Task.where(
    d`#actor changes pro-forma ${number} in Nosa`,
    RecordProformasInNosa(
      proformasInNosa.map((proforma) =>
        proforma.series === 20 && proforma.number === number
          ? { ...proforma, ...change }
          : proforma,
      ),
    ),
  );
};

/**
 * «فاکتورهای فروش زیر در نوسا ثبت شده باشند» (area 3) — exactly these invoices are in Nosa:
 * `POST testing/finance/invoices` replaces every in-memory invoice (the finance test reset clears
 * them). An invoice's `reference` is derived from its number, so a re-seed keeps it.
 */
export const RecordInvoicesInNosa = (
  invoices: readonly InvoiceInNosa[],
): Task =>
  Task.where(
    `#actor records ${invoices.length} sales invoices in Nosa`,
    Send.a(
      PostRequest.to('testing/finance/invoices').with({
        invoices: invoices.map((invoice) => ({
          number: invoice.number,
          date: jalaliDateToIsoDate(invoice.date),
          totalAmount: invoice.totalAmount,
          lines: invoice.lines.map((line) => ({ ...line })),
        })),
      }),
    ),
    EnsureTheTestStackAgreed(),
    Interaction.where('#actor notes the invoices in Nosa', () => {
      invoicesInNosa = invoices.map((invoice) => ({
        ...invoice,
        lines: invoice.lines.map((line) => ({ ...line })),
      }));
    }),
  );

/**
 * One invoice changed in Nosa (area 3's mismatch and stale-proposal rules): the invoices the
 * scenario put there sent again, only that one changed — or left out, when `change` answers `null`.
 */
const ChangeTheInvoiceInNosa = (
  number: string,
  description: string,
  change: (invoice: InvoiceInNosa) => InvoiceInNosa | null,
): Task => {
  if (!invoicesInNosa.some((invoice) => invoice.number === number)) {
    throw new Error(
      `Invoice ${number} is not among the invoices this scenario put in Nosa.`,
    );
  }
  return Task.where(
    d`#actor ${description} invoice ${number} in Nosa`,
    RecordInvoicesInNosa(
      invoicesInNosa.flatMap((invoice) => {
        if (invoice.number !== number) {
          return [invoice];
        }
        const changed = change(invoice);
        return changed === null ? [] : [changed];
      }),
    ),
  );
};

const lineFor = (invoice: InvoiceInNosa, proformaNumber: string) => {
  if (!invoice.lines.some((line) => line.proformaNumber === proformaNumber)) {
    throw new Error(
      `Invoice ${invoice.number} has no line for pro-forma ${proformaNumber} in Nosa.`,
    );
  }
};

/**
 * «مبلغ فاکتور … برای پیش‌فاکتور … در نوسا … شده باشد» — that line's amount changed; the invoice's
 * total grows with it should the lines now exceed it (the Gherkin states only the line).
 */
export const ChangeTheInvoiceAmountInNosa = (
  number: string,
  proformaNumber: string,
  amount: number,
): Task =>
  ChangeTheInvoiceInNosa(number, 'changes the amount of', (invoice) => {
    lineFor(invoice, proformaNumber);
    const lines = invoice.lines.map((line) =>
      line.proformaNumber === proformaNumber ? { ...line, amount } : line,
    );
    const linesTotal = lines.reduce((sum, line) => sum + line.amount, 0);
    return {
      ...invoice,
      totalAmount: Math.max(invoice.totalAmount, linesTotal),
      lines,
    };
  });

/** «فاکتور … در نوسا دیگر به پیش‌فاکتور … وصل نباشد» — the invoice stays, that line goes. */
export const UnlinkTheInvoiceInNosa = (
  number: string,
  proformaNumber: string,
): Task =>
  ChangeTheInvoiceInNosa(number, 'unlinks', (invoice) => {
    lineFor(invoice, proformaNumber);
    return {
      ...invoice,
      lines: invoice.lines.filter(
        (line) => line.proformaNumber !== proformaNumber,
      ),
    };
  });

/** «فاکتور … در نوسا حذف شده باشد» — the invoice is no longer in Nosa at all. */
export const DeleteTheInvoiceInNosa = (number: string): Task =>
  ChangeTheInvoiceInNosa(number, 'deletes', () => null);
