import {
  Activity,
  AnswersQuestions,
  d,
  Interaction,
  PerformsActivities,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import {
  and,
  Ensure,
  equals,
  isGreaterThan,
  isLessThan,
} from '@serenity-js/assertions';
import {
  GetRequest,
  LastResponse,
  PostRequest,
  PutRequest,
  Send,
} from '@serenity-js/rest';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { taskDependingOn } from '../common/task-depending-on';
import {
  SendTheDecision,
  TRIAGE,
  TriageList,
  TriageRow,
} from './receipt-decisions';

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

/** One receipt line as Nosa holds it (area 4): a credit line on the customer's receivable account. */
export interface ReceiptLineInNosa {
  voucherNumber: string;
  /** Jalali, as the Gherkin writes it. */
  date: string;
  customer: { detailCode: string; name: string };
  /** `null` for an empty «شرح». */
  description: string | null;
  amount: number;
}

/** One move of a received cheque in Nosa (area 5): where it went, and on which Jalali day. */
export interface ChequeMoveInNosa {
  to: 'passed-on' | 'collection' | 'bank' | 'bounced' | 'handed-back';
  date: string;
}

/** One received cheque as Nosa holds it (area 4), on a debit line of its voucher. */
export interface ChequeInNosa {
  voucherNumber: string;
  number: string;
  bank: string | null;
  /** Jalali, as the Gherkin writes it. */
  dueDate: string;
  detailCode: string;
  amount: number;
  /** Its moves since it was received, in order (area 5); absent = none, still in hand. */
  moves?: readonly ChequeMoveInNosa[];
}

/** One sales invoice as Nosa holds it (area 3): a line per pro-forma it was issued from. */
export interface InvoiceInNosa {
  number: string;
  /** Jalali, as the Gherkin writes it. */
  date: string;
  totalAmount: number;
  /** Absent = not stated (area 3's tables); `null` = matching no detail account (area 6). */
  customer?: { detailCode: string; name: string } | null;
  /** Empty for an invoice with no pro-forma. */
  lines: { proformaNumber: string; amount: number }[];
}

/** One sales return as Nosa holds it (area 7): a line per invoice, and pro-forma, it gives back. */
export interface ReturnInNosa {
  number: string;
  /** Jalali, as the Gherkin writes it. */
  date: string;
  customer: { detailCode: string; name: string };
  lines: {
    /** `null` for a line whose invoice isn't found. */
    invoiceNumber: string | null;
    proformaNumber: string | null;
    amount: number;
  }[];
}

/** One goods line of a pro-forma as Nosa holds it, on the pro-forma of this number. */
export interface ProformaLineInNosa {
  proformaNumber: string;
  goodsCode: string;
  goodsName: string;
  /** A decimal string, as the testing endpoint takes it. */
  quantity: string;
  unit: string;
  unitPrice: number;
  discount: number;
  tax: number;
  fare: number;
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
let receiptsInNosa: readonly ReceiptLineInNosa[] = [];
let chequesInNosa: readonly ChequeInNosa[] = [];
let returnsInNosa: readonly ReturnInNosa[] = [];
let proformaLinesInNosa: readonly ProformaLineInNosa[] = [];

/** Each customer's part of a voucher the scenario put in Nosa, and whether its receipts go to sales. */
const goesToSales = new Map<string, boolean>();

export const forgetTheSalesDocuments = (): void => {
  financeStartDate = undefined;
  proformasInNosa = [];
  invoicesInNosa = [];
  receiptsInNosa = [];
  chequesInNosa = [];
  returnsInNosa = [];
  proformaLinesInNosa = [];
  goesToSales.clear();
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
 * Exactly these pro-formas are in Nosa. The suite never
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
 * «پیش‌فاکتورهای زیر در نوسا ثبت شده باشند» — these join what the scenario put in Nosa, after them:
 * a pro-forma's reference is its place in the list, so the earlier ones keep theirs.
 */
export const AddProformasInNosa = (
  proformas: readonly ProformaInNosa[],
): Task => RecordProformasInNosa([...proformasInNosa, ...proformas]);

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
    Pick<
      ProformaInNosa,
      'finalAmount' | 'paymentMethod' | 'description' | 'customer'
    >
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
 * «پیش‌فاکتور … در نوسا حذف شده باشد» (area 7b) — only the last one seeded: dropping another would
 * hand its key (`in-memory-<n>`) to the pro-forma after it.
 */
export const DeleteTheProformaInNosa = (number: string): Task => {
  const last = proformasInNosa[proformasInNosa.length - 1];
  if (last?.series !== 20 || last.number !== number) {
    throw new Error(
      `Pro-forma ${number} is not the last one this scenario put in Nosa, so it can't be deleted ` +
        "without changing another one's reference.",
    );
  }
  return Task.where(
    d`#actor deletes pro-forma ${number} in Nosa`,
    RecordProformasInNosa(proformasInNosa.slice(0, -1)),
  );
};

/**
 * Exactly these invoices are in Nosa (area 3):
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
          // Sent only when stated: area 3's seeding stays as it was.
          ...(invoice.customer !== undefined
            ? { customer: invoice.customer }
            : {}),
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

/** «فاکتورهای فروش زیر در نوسا ثبت شده باشند» — these join what the scenario put in Nosa. */
export const AddInvoicesInNosa = (invoices: readonly InvoiceInNosa[]): Task =>
  RecordInvoicesInNosa([...invoicesInNosa, ...invoices]);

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

/** «مبلغ کل فاکتور … در نوسا … شده باشد» — its total changed, its lines kept (area 3b). */
export const ChangeTheInvoiceTotalInNosa = (
  number: string,
  totalAmount: number,
): Task =>
  ChangeTheInvoiceInNosa(number, 'changes the total of', (invoice) => ({
    ...invoice,
    totalAmount,
  }));

/** «تاریخ فاکتور … در نوسا … شده باشد» — a Jalali date (area 3b). */
export const RedateTheInvoiceInNosa = (number: string, date: string): Task =>
  ChangeTheInvoiceInNosa(number, 're-dates', (invoice) => ({
    ...invoice,
    date,
  }));

/** «فاکتور … در نوسا حذف شده باشد» — the invoice is no longer in Nosa at all. */
export const DeleteTheInvoiceInNosa = (number: string): Task =>
  ChangeTheInvoiceInNosa(number, 'deletes', () => null);

/** The pro-formas a sales invoice the scenario put in Nosa was issued from. */
export const theProformasOfTheInvoiceInNosa = (
  number: string,
): readonly string[] =>
  invoicesInNosa
    .filter((invoice) => invoice.number === number)
    .flatMap((invoice) => invoice.lines.map((line) => line.proformaNumber));

/** Every customer the scenario named in Nosa: of its receipts, pro-formas, invoices and returns. */
const theCustomersInNosa = (): { detailCode: string; name: string }[] =>
  [
    ...receiptsInNosa.map((receipt) => receipt.customer),
    ...proformasInNosa.map((proforma) => proforma.customer),
    ...invoicesInNosa.map((invoice) => invoice.customer ?? null),
    ...returnsInNosa.map((each) => each.customer),
  ].filter((customer) => customer !== null);

/**
 * The name Nosa gives a detail code, as far as this scenario has told: the customer of a receipt, a
 * pro-forma or an invoice it put in Nosa under that code. A detail account has one name in Nosa, so a pro-forma or
 * a receipt moved to another code takes that code's name (area 4).
 */
export const theCustomerNameInNosaOf = (
  detailCode: string,
): string | undefined =>
  theCustomersInNosa().find((customer) => customer.detailCode === detailCode)
    ?.name;

/**
 * The detail code Nosa holds for a customer of this name, as far as this scenario has told — the
 * account «حساب مشتری "<name>"» means. Throws when the scenario put no such customer in Nosa, or
 * put two codes under that name.
 */
export const theDetailCodeInNosaOf = (name: string): string => {
  const codes = new Set(
    theCustomersInNosa()
      .filter((customer) => customer.name.trim() === name.trim())
      .map((customer) => customer.detailCode),
  );
  if (codes.size !== 1) {
    throw new Error(
      `The scenario put ${codes.size === 0 ? 'no customer' : `${codes.size} detail codes`} ` +
        `named «${name}» in Nosa.`,
    );
  }
  return [...codes][0];
};

/** The receipt lines of this voucher the scenario put in Nosa. */
export const theReceiptLinesInNosaOf = (
  voucherNumber: string,
): readonly ReceiptLineInNosa[] =>
  receiptsInNosa.filter((receipt) => receipt.voucherNumber === voucherNumber);

/** The cheque of this number the scenario put in Nosa, if any. */
export const theChequeInNosaNumbered = (
  number: string,
): ChequeInNosa | undefined =>
  chequesInNosa.find((cheque) => cheque.number === number);

/**
 * Every receipt line and cheque Nosa holds, sent as one set: `POST testing/finance/receipts`
 * replaces what the in-memory source holds (the finance test reset clears it). A line's reference is
 * its voucher number and its place among that voucher's lines, a cheque's its voucher and number —
 * so the order of the lists is kept on every resend, and a line changed in place keeps its reference.
 */
const RecordReceiptsInNosa = (
  receipts: readonly ReceiptLineInNosa[],
  cheques: readonly ChequeInNosa[],
): Task =>
  Task.where(
    `#actor records ${receipts.length} receipt lines and ${cheques.length} cheques in Nosa`,
    Send.a(
      PostRequest.to('testing/finance/receipts').with({
        receipts: receipts.map((receipt) => ({
          voucherNumber: receipt.voucherNumber,
          date: jalaliDateToIsoDate(receipt.date),
          customer: { ...receipt.customer },
          description: receipt.description,
          amount: receipt.amount,
        })),
        cheques: cheques.map((cheque) => ({
          voucherNumber: cheque.voucherNumber,
          number: cheque.number,
          bank: cheque.bank,
          dueDate: jalaliDateToIsoDate(cheque.dueDate),
          detailCode: cheque.detailCode,
          amount: cheque.amount,
          // Sent only when stated: area 4's seeding stays as it was.
          ...(cheque.moves !== undefined
            ? {
                moves: cheque.moves.map((move) => ({
                  to: move.to,
                  date: jalaliDateToIsoDate(move.date),
                })),
              }
            : {}),
        })),
      }),
    ),
    EnsureTheTestStackAgreed(),
    Interaction.where('#actor notes the receipts in Nosa', () => {
      receiptsInNosa = receipts.map((receipt) => ({
        ...receipt,
        customer: { ...receipt.customer },
      }));
      chequesInNosa = cheques.map((cheque) => ({ ...cheque }));
    }),
  );

interface VoucherPart {
  voucherNumber: string;
  detailCode: string;
}

const keyOf = ({ voucherNumber, detailCode }: VoucherPart): string =>
  `${voucherNumber} | ${detailCode}`;

const partOf = (line: ReceiptLineInNosa): VoucherPart => ({
  voucherNumber: line.voucherNumber,
  detailCode: line.customer.detailCode,
});

const NoteWhoseTheReceiptsAre = (
  receipts: readonly ReceiptLineInNosa[],
  toSales: boolean,
): Interaction =>
  Interaction.where(
    `#actor notes that the receipts ${toSales ? 'go to sales' : 'stay undecided'}`,
    () => {
      for (const key of receipts.map(partOf).map(keyOf)) {
        if (goesToSales.get(key) === !toSales) {
          throw new Error(
            `Voucher ${key} was put in Nosa both for sales and undecided: which its cheques are ` +
              "can't be told.",
          );
        }
        goesToSales.set(key, toSales);
      }
    },
  );

/** One customer's decisions each move the version of all their rows, so it is counted up. */
const allocationsToSales = (rows: readonly TriageRow[]): Activity[] => {
  const versions = new Map<string, number>();
  return rows.flatMap((row) => {
    const version = versions.get(row.detailCode) ?? row.version;
    versions.set(row.detailCode, version + 1);
    return [
      SendTheDecision('to-sales', { ...row, version }),
      Ensure.that(LastResponse.status(), equals(204)),
    ];
  });
};

/**
 * The activities with the finance start date moved back to `earliest()` where that is before it, and
 * put back whatever happens. Without a start date noted there is none to put back, so none is moved.
 */
class ReachingBackTo extends Task {
  constructor(
    private readonly earliest: () => string | undefined,
    private readonly activities: readonly Activity[],
  ) {
    super('#actor reaches back to the earliest of the receipts');
  }

  async performAs(
    actor: PerformsActivities & UsesAbilities & AnswersQuestions,
  ): Promise<void> {
    const start = theFinanceStartDate();
    const earliest = this.earliest();
    // Jalali «YYYY/MM/DD» in Latin digits, so they compare as text.
    if (!start || !earliest || earliest >= start) {
      await actor.attemptsTo(...this.activities);
      return;
    }
    try {
      await actor.attemptsTo(
        PutTheFinanceStartDate(earliest),
        ...this.activities,
      );
    } finally {
      await actor.attemptsTo(PutTheFinanceStartDate(start));
    }
  }
}

/** Fails for a voucher seeded for sales that the triage lists nothing of. */
const ensureNoneIsMissing = (
  keys: ReadonlySet<string>,
  rows: readonly TriageRow[],
): void => {
  const listed = new Set(rows.map(keyOf));
  const missing = [...keys].filter((key) => !listed.has(key));
  if (missing.length > 0) {
    throw new Error(
      `The receipt triage lists no receipt of ${missing.join(', ')}, so what was seeded for sales ` +
        "can't be allocated to it.",
    );
  }
};

/**
 * What these vouchers hold for sales, allocated to it as the System Admin, who performs this.
 *
 * Every feature but receipt-triage speaks of receipts sales already has, so «دریافت‌های زیر …» does
 * this after seeding. «چک‌های دریافتی زیر …» does too: it turns a voucher's line into its cheques,
 * which are other receipts, undecided. They follow what their voucher's line was seeded as, noted in
 * `goesToSales`, in whichever order the two steps come. The decision on a line that later became
 * cheques stays on a reference nobody sees.
 *
 * Only the vouchers of the step's own table are looked at, and only what is pending there: a decision
 * the scenario made meanwhile stands. Each voucher must be listed, though, by its line or by the
 * cheques that replaced it. The triage neither lists nor decides a receipt before the start date, so
 * the date is moved back meanwhile: left pending, such a receipt would be hidden from sales for that
 * reason, and not for its date.
 */
const AllocateToSalesWhatIsTheirsIn = (parts: readonly VoucherPart[]): Task => {
  const ofTheTable = new Set(parts.map(keyOf));
  const isTheirs = (part: VoucherPart): boolean =>
    ofTheTable.has(keyOf(part)) && goesToSales.get(keyOf(part)) === true;
  const theirLines = () =>
    receiptsInNosa.filter((line) => isTheirs(partOf(line)));
  return Task.where(
    '#actor allocates the receipts seeded for sales to it',
    new ReachingBackTo(
      () =>
        theirLines()
          .map((line) => line.date)
          .sort()[0],
      [
        Send.a(GetRequest.to(`${TRIAGE}?state=all`)),
        Ensure.that(LastResponse.status(), equals(200)),
        taskDependingOn(
          '#actor allocates each of them',
          LastResponse.body<TriageList>(),
          ({ rows }) => {
            ensureNoneIsMissing(
              new Set(theirLines().map(partOf).map(keyOf)),
              rows,
            );
            return allocationsToSales(
              rows.filter((row) => row.state === 'pending' && isTheirs(row)),
            );
          },
        ),
      ],
    ),
  );
};

/**
 * «دریافت‌های زیر در نوسا ثبت شده باشند» — these lines join what the scenario put in Nosa (the
 * background's 520 and 530, then a scenario's own): the whole set is sent again with them added. They
 * are then allocated to sales.
 */
export const AddReceiptLinesInNosa = (
  receipts: readonly ReceiptLineInNosa[],
): Task =>
  Task.where(
    `#actor adds ${receipts.length} receipts of sales in Nosa`,
    NoteWhoseTheReceiptsAre(receipts, true),
    RecordReceiptsInNosa([...receiptsInNosa, ...receipts], chequesInNosa),
    AllocateToSalesWhatIsTheirsIn(receipts.map(partOf)),
  );

/** «دریافت‌های زیر در نوسا ثبت شده باشند و هنوز تعیین تکلیف نشده باشند» — likewise, left pending. */
export const AddUndecidedReceiptLinesInNosa = (
  receipts: readonly ReceiptLineInNosa[],
): Task =>
  Task.where(
    `#actor adds ${receipts.length} undecided receipts in Nosa`,
    NoteWhoseTheReceiptsAre(receipts, false),
    RecordReceiptsInNosa([...receiptsInNosa, ...receipts], chequesInNosa),
  );

/** «چک‌های دریافتی زیر در نوسا ثبت شده باشند» — likewise, each going where its voucher's line does. */
export const AddChequesInNosa = (cheques: readonly ChequeInNosa[]): Task =>
  Task.where(
    `#actor adds ${cheques.length} cheques in Nosa`,
    RecordReceiptsInNosa(receiptsInNosa, [...chequesInNosa, ...cheques]),
    AllocateToSalesWhatIsTheirsIn(cheques),
  );

/**
 * One voucher's receipt line changed in Nosa (area 4's «مغایرت دریافت»): the same lists sent again,
 * only that line changed — or left out, when `change` answers `null` — so every other reference,
 * and that line's own, stays what it was.
 */
export const ChangeTheReceiptLineInNosa = (
  voucherNumber: string,
  description: string,
  change: (line: ReceiptLineInNosa) => ReceiptLineInNosa | null,
): Task => {
  const lines = theReceiptLinesInNosaOf(voucherNumber);
  if (lines.length !== 1) {
    throw new Error(
      `The scenario put ${lines.length} receipt lines of voucher ${voucherNumber} in Nosa; ` +
        'exactly one can be changed by its voucher number.',
    );
  }
  return Task.where(
    d`#actor ${description} the receipt of voucher ${voucherNumber} in Nosa`,
    RecordReceiptsInNosa(
      receiptsInNosa.flatMap((line) => {
        if (line.voucherNumber !== voucherNumber) {
          return [line];
        }
        const changed = change(line);
        return changed === null ? [] : [changed];
      }),
      chequesInNosa,
    ),
  );
};

/**
 * A cheque's moves in Nosa (area 5): the same lists sent again in the same order, only that cheque's
 * moves set by `change` from the ones it had — so its reference, and every other, stays what it was.
 */
export const ChangeTheChequeMovesInNosa = (
  number: string,
  change: (moves: readonly ChequeMoveInNosa[]) => readonly ChequeMoveInNosa[],
): Task => {
  const matching = chequesInNosa.filter((cheque) => cheque.number === number);
  if (matching.length !== 1) {
    throw new Error(
      `The scenario put ${matching.length} cheques numbered ${number} in Nosa; ` +
        'exactly one can be moved by its number.',
    );
  }
  return Task.where(
    d`#actor moves cheque ${number} in Nosa`,
    RecordReceiptsInNosa(
      receiptsInNosa,
      chequesInNosa.map((cheque) =>
        cheque.number === number
          ? { ...cheque, moves: change(cheque.moves ?? []) }
          : cheque,
      ),
    ),
  );
};

/**
 * Every return Nosa holds, sent as one set: `POST testing/finance/returns` replaces what the
 * in-memory source holds (the finance test reset clears it). A part's reference comes from its
 * numbers, so it survives a resend.
 */
const RecordReturnsInNosa = (returns: readonly ReturnInNosa[]): Task =>
  Task.where(
    `#actor records ${returns.length} sales returns in Nosa`,
    Send.a(
      PostRequest.to('testing/finance/returns').with({
        returns: returns.map((each) => ({
          number: each.number,
          date: jalaliDateToIsoDate(each.date),
          customer: { ...each.customer },
          lines: each.lines.map((line) => ({ ...line })),
        })),
      }),
    ),
    EnsureTheTestStackAgreed(),
    Interaction.where('#actor notes the returns in Nosa', () => {
      returnsInNosa = [...returns];
    }),
  );

/** «مرجوعی‌های زیر در نوسا ثبت شده باشند» — these join what the scenario put in Nosa. */
export const AddReturnsInNosa = (returns: readonly ReturnInNosa[]): Task =>
  RecordReturnsInNosa([...returnsInNosa, ...returns]);

/** The return of this number the scenario put in Nosa, while it is there. */
export const theReturnInNosaNumbered = (
  number: string,
): ReturnInNosa | undefined =>
  returnsInNosa.find((each) => each.number === number);

/** One return changed in Nosa, or gone from it when `change` answers `null`. */
export const ChangeTheReturnInNosa = (
  number: string,
  description: string,
  change: (before: ReturnInNosa) => ReturnInNosa | null,
): Task => {
  if (!theReturnInNosaNumbered(number)) {
    throw new Error(`The scenario put no return ${number} in Nosa.`);
  }
  return Task.where(
    d`#actor ${description} return ${number} in Nosa`,
    RecordReturnsInNosa(
      returnsInNosa.flatMap((each) => {
        if (each.number !== number) {
          return [each];
        }
        const changed = change(each);
        return changed === null ? [] : [changed];
      }),
    ),
  );
};

/**
 * «اقلام زیر برای پیش‌فاکتورها در نوسا ثبت شده باشند» — these lines join what the scenario put in
 * Nosa: `POST testing/finance/proforma-lines` replaces every in-memory line.
 */
export const AddProformaLinesInNosa = (
  lines: readonly ProformaLineInNosa[],
): Task => {
  const all = [...proformaLinesInNosa, ...lines];
  return Task.where(
    `#actor records ${lines.length} pro-forma lines in Nosa`,
    Send.a(
      PostRequest.to('testing/finance/proforma-lines').with({
        lines: all.map((line) => ({ ...line })),
      }),
    ),
    EnsureTheTestStackAgreed(),
    Interaction.where('#actor notes the pro-forma lines in Nosa', () => {
      proformaLinesInNosa = all;
    }),
  );
};

/**
 * «اقلام پیش‌فاکتورها از نوسا خوانده نشود» — only the read of the lines fails from here on; the
 * between-scenario truncate makes it answer again.
 */
export const LetProformaLinesBeUnreadable = (): Task =>
  Task.where(
    '#actor lets the pro-forma lines be unreadable in Nosa',
    Send.a(
      PutRequest.to('testing/finance/proforma-lines-availability').with({
        available: false,
      }),
    ),
    EnsureTheTestStackAgreed(),
  );
