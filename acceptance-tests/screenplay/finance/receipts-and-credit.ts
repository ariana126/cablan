import {
  Activity,
  Actor,
  actorCalled,
  Answerable,
  d,
  Interaction,
  notes,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  and,
  Ensure,
  equals,
  isGreaterThan,
  isLessThan,
  isPresent,
  isTrue,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import {
  Clear,
  Click,
  Enter,
  isVisible,
  PageElement,
  PageElements,
  Text,
} from '@serenity-js/web';
import { theFinancePageOpenedIs } from '../common/finance-page-context';
import {
  behindTheScenesAsTheSystemAdmin,
  performAsAnObserverOtherThanTheActor,
} from '../common/observer';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { withLatinDigits } from '../common/persian-digits';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
  realNameFor,
} from '../common/personas';
import { WaitUntil } from '../common/polling';
import { keepingTheSpotlight } from '../common/spotlight';
import { theLastVersionedWriteWasOn } from '../common/stale-write-context';
import { taskDependingOn } from '../common/task-depending-on';
import { TextsAtOnce } from '../common/texts-at-once';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { CustomerAccountPage } from '../ui/customer-account-page';
import { CustomerAccountsPage } from '../ui/customer-accounts-page';
import { ProformaSettlements } from '../ui/proforma-page';
import { invoicePath, referenceOfTheInvoice } from './invoice-references';
import { asTheGherkinWritesIt } from './proforma-list';
import { detailPath, referenceOfTheProforma } from './proforma-status';
import { theReceiptInTriage } from './receipt-decisions';
import {
  ChangeTheProformaInNosa,
  ChangeTheReceiptLineInNosa,
  ChequeInNosa,
  ReceiptLineInNosa,
  theChequeInNosaNumbered,
  theCustomerNameInNosaOf,
  theDetailCodeInNosaOf,
  theProformaInNosaNumbered,
  theReceiptLinesInNosaOf,
} from './sales-documents';
import {
  EnsureTheDialogClosed,
  ObligationView,
  onTheColumns,
  rials,
  TheTableRows,
  WaitForTheDialogToBeAnswered,
} from './settlement-terms';

/**
 * Domain layer for receipts-and-credit.feature (finance area 4, issue #175; design
 * `docs/superpowers/specs/2026-12-21-finance-receipts-credit-design.md`, HTTP and markup contract
 * pinned in `docs/superpowers/plans/2026-12-21-finance-receipts-credit.md`).
 *
 * Doors: Nosa's receipts and cheques through the test stack's `POST testing/finance/receipts`;
 * preconditions over HTTP as the persona named (`POST finance/customer-account/<write>`, the
 * account's `version` just read — or the one the persona noted seeing — as `expectedVersion`, 204
 * required); «تلاش …» attempts over HTTP as the actor, logged in afresh, a 4xx required («پیغام خطای
 * …» judges which); facts about receipts, credit and obligations over HTTP read by an observer other
 * than the actor; and the plain actions and views through the account list, the account page and its
 * dialogs, and the pro-forma page — whose read-backs read the page.
 *
 * References are opaque: a receipt is found by its label in the account's `receipts` (voucher
 * number for a ledger line, cheque number for a split cheque), an obligation by its title in the
 * pro-forma's (or, area 3b, its invoice's) `obligations`, a settlement in the account's `settlements` — never built.
 */

// ---------------------------------------------------------------------------------------------
// What the system answers

type ReceiptFlag =
  | 'cheque-mismatch'
  | 'receipt-mismatch'
  | 'bounced-cheque'
  | 'bounced-cheque-awaiting';

interface ReceiptView {
  reference: string;
  /** `null` once Nosa no longer holds the receipt. */
  kind: 'cheque' | 'cash' | null;
  inNosa: boolean;
  date: string | null;
  voucherNumber: string | null;
  description: string | null;
  cheque: { number: string; bank: string | null; dueDate: string } | null;
  amount: number | null;
  allocated: number;
  toCredit: number;
  unallocated: number;
  flags: ReceiptFlag[];
}

/**
 * Whose obligation it is: a pro-forma's, also when a conversion made it, or a sales invoice's own
 * (area 3b). The other pair is `null`, and so is a number Nosa no longer holds.
 */
interface ObligationOwnerView {
  proformaReference: string | null;
  proformaNumber: string | null;
  invoiceReference: string | null;
  invoiceNumber: string | null;
}

/**
 * What an obligation is named by. `opening` marks the customer's own pre-start debt («تعهد اولیه»),
 * which has neither pair.
 */
interface ObligationRefView extends ObligationOwnerView {
  obligationId: string;
  title: string;
  opening: boolean;
}

interface AccountObligationView extends ObligationOwnerView {
  obligationId: string;
  title: string;
  amount: number;
  dueDate: string;
  methods: string[];
  settled: number;
  stillOwed: number;
}

/** (Area 8) one row of the statement — unlike `obligations`, forecasts and paid ones too. */
interface StatementRowView extends ObligationRefView {
  dueDate: string;
  kind: 'firm' | 'forecast';
  stillOwed: number;
}

interface SettlementView {
  id: string;
  kind: 'allocation' | 'credit-move' | 'credit-spend';
  amount: number;
  receipt: { reference: string } | null;
  obligation: ObligationRefView | null;
}

/** A document a return is about; its number is `null` once Nosa no longer holds it. */
interface ReturnedDocumentView {
  reference: string;
  number: string | null;
}

/** One part of a sales return: what it gives back of one invoice (area 7, sales-returns.ts). */
export interface ReturnPartView {
  reference: string;
  inNosa: boolean;
  number: string | null;
  amount: number | null;
  invoice: ReturnedDocumentView | null;
  proforma: ReturnedDocumentView | null;
  status: 'undecided' | 'decided' | 'before-start';
  /** `null` when it can't be decided now. */
  proposal: {
    reduction: number;
    credit: number;
    mayForecast: boolean;
    proformaVersion: number | null;
    rows: { obligationId: string; title: string; amount: number }[];
  } | null;
  /** The decision in force. */
  decision: {
    id: string;
    reduction: number;
    credit: number;
    forecast: { amount: number; date: string } | null;
    proformaVersion: number | null;
  } | null;
}

export interface CustomerAccountView {
  detailCode: string;
  name: string | null;
  version: number;
  openingCredit: number;
  creditBalance: number;
  unallocated: number;
  receipts: ReceiptView[];
  obligations: AccountObligationView[];
  statement: { rows: StatementRowView[] };
  settlements: SettlementView[];
  returns: ReturnPartView[];
}

/** Area 4's part of a pro-forma's obligation (`GET finance/proformas/:reference`). */
interface SettledObligationView extends ObligationView {
  settled: number | null;
  /** The unused part a closed pro-forma no longer asks for (area 7b); neither settled nor owed. */
  released: number | null;
  stillOwed: number | null;
}

interface ProformaRead {
  obligations: SettledObligationView[];
  flags: string[];
}

// ---------------------------------------------------------------------------------------------
// Values — the Gherkin's wording

export const read = (text: string): string =>
  asTheGherkinWritesIt(withLatinDigits(text));

const amountFrom = (text: string): number =>
  Number(read(text).replace(/,/g, ''));

const RECEIPTS = 'دریافت‌ها';
const ACTIVE_SETTLEMENTS = 'تسویه‌های فعال';
export const HISTORY = 'سابقه';
const CREDIT_BALANCE = 'اعتبار حساب (ریال)';
const OPENING_CREDIT = 'اعتبار اولیه (ریال)';
const UNALLOCATED = 'دریافت تخصیص‌نیافته (ریال)';
const SPEND_CREDIT = 'تسویه از اعتبار';
const SET_OPENING_CREDIT = 'ثبت اعتبار اولیه';
const AMOUNT = 'مبلغ (ریال)';
const STATEMENT = 'صورت‌حساب تعهدات';
const RECORD_OPENING_OBLIGATION = 'ثبت تعهد اولیه';
const UNDO_OPENING_OBLIGATION = 'برگشت تعهد اولیه';
/** What an opening obligation's row reads under «پیش‌فاکتور» and «تعهد». */
const PREVIOUS_ACCOUNT = 'حساب قبلی';
const OPENING_OBLIGATION = 'تعهد اولیه';

/** The pro-forma flags the contracts of areas 1–5 name, by the label the Gherkin writes. */
const PROFORMA_FLAGS: Record<string, string> = {
  'نزدیک به پایان اعتبار': 'expires-soon',
  منقضی: 'expired',
  'اطلاعات ناقص: تاریخ اعتبار ثبت نشده': 'no-validity-date',
  'مشتری بدون کد تفصیلی': 'no-detail-code',
  'شرایط تسویه ناقص': 'incomplete-terms',
  'مغایرت مبلغ با تعهدات': 'obligations-mismatch',
  'مغایرت مشتری': 'customer-mismatch',
  // Area 5's (its pinned contract).
  'چک برگشتی': 'bounced-cheque',
  'چک برگشتی در انتظار وصول': 'bounced-cheque-awaiting',
};

/** A receipt as the Gherkin names it — and as the page labels it (the pinned receipt label). */
export interface ReceiptName {
  kind: 'line' | 'cheque';
  id: string;
  label: string;
}

/** «دریافت سند "520"» — a ledger line by its voucher; «چک "594227"» — a split cheque by its number. */
export const receiptNamed = (text: string): ReceiptName => {
  const line = /^دریافت سند "([^"]*)"$/.exec(text.trim());
  if (line) {
    return { kind: 'line', id: line[1], label: `دریافت سند ${line[1]}` };
  }
  const cheque = /^چک "([^"]*)"$/.exec(text.trim());
  if (cheque) {
    return { kind: 'cheque', id: cheque[1], label: `چک ${cheque[1]}` };
  }
  throw new Error(
    `"${text}" names no receipt (expected «دریافت سند "N"» or «چک "N"»).`,
  );
};

/** An obligation as the Gherkin names it, and its title as the system writes it. */
export interface ObligationName {
  /** «پیش‌پرداخت», «قسط 1 فاکتور 10347» — the pinned obligation title. */
  title: string;
  forecast: boolean;
  termTitle: string;
  invoiceNumber?: string;
}

/** «پیش‌پرداخت» / «قسط N فاکتور M» (quoted or not) / «پیش‌بینی قسط N». */
export const obligationNamed = (text: string): ObligationName => {
  const written = withLatinDigits(text).replace(/"/g, '').trim();
  const forecast = /^پیش‌بینی (قسط \d+)$/.exec(written);
  if (forecast) {
    return { title: forecast[1], forecast: true, termTitle: forecast[1] };
  }
  const fromAnInvoice = /^(قسط \d+) فاکتور (\d+)$/.exec(written);
  if (fromAnInvoice) {
    return {
      title: written,
      forecast: false,
      termTitle: fromAnInvoice[1],
      invoiceNumber: fromAnInvoice[2],
    };
  }
  if (written === 'پیش‌پرداخت') {
    return { title: written, forecast: false, termTitle: written };
  }
  throw new Error(
    `"${text}" names no obligation (expected «پیش‌پرداخت», «قسط N فاکتور M» or «پیش‌بینی قسط N»).`,
  );
};

/**
 * A row the Gherkin allocates or spends: an obligation and an amount. With no pro-forma, the
 * obligation is the own one of the invoice its name states («قسط 1 فاکتور 10800», area 3b).
 */
export interface SettlementRow {
  proformaNumber?: string;
  obligation: string;
  amount: number;
}

/** A row of the Gherkin's «پیش‌فاکتور | تعهد | مبلغ» table; «-» is no pro-forma. */
export const settlementRowFromGherkin = (
  row: Record<string, string>,
): SettlementRow => ({
  proformaNumber:
    read(row['پیش‌فاکتور']) === '-' ? undefined : read(row['پیش‌فاکتور']),
  obligation: row['تعهد'],
  amount: amountFrom(row['مبلغ']),
});

// ---------------------------------------------------------------------------------------------
// What this scenario noted — reset before every scenario

/** Each receipt the scenario found, by label: the account it was found in and its reference. */
const noted = new Map<string, { detailCode: string; reference: string }>();

/** What each receipt held just before an attempt, by reference — «… تغییری نکرده باشد». */
const baselines = new Map<
  string,
  { allocated: number; toCredit: number; unallocated: number }
>();

/** The receipt «آن» refers to: the one whose allocate dialog the actor opened. */
let thatReceipt: ReceiptName | undefined;

export const forgetTheReceiptsNoted = (): void => {
  noted.clear();
  baselines.clear();
  thatReceipt = undefined;
};

// ---------------------------------------------------------------------------------------------
// Nosa's side

const customerOf = (row: Record<string, string>) => ({
  detailCode: read(row['کد تفصیلی']),
  name: row['مشتری'].trim(),
});

/** A row of «دریافت‌های زیر در نوسا ثبت شده باشند». */
export const receiptLineFromGherkin = (
  row: Record<string, string>,
): ReceiptLineInNosa => {
  const description = row['شرح'].trim();
  return {
    voucherNumber: read(row['سند']),
    date: read(row['تاریخ']),
    customer: customerOf(row),
    description: description === '' || description === '-' ? null : description,
    amount: amountFrom(row['مبلغ']),
  };
};

/** A row of «چک‌های دریافتی زیر در نوسا ثبت شده باشند». */
export const chequeFromGherkin = (
  row: Record<string, string>,
): ChequeInNosa => {
  const bank = row['بانک'].trim();
  return {
    voucherNumber: read(row['سند']),
    number: read(row['شماره چک']),
    bank: bank === '' || bank === '-' ? null : bank,
    dueDate: read(row['سررسید']),
    detailCode: read(row['کد تفصیلی']),
    amount: amountFrom(row['مبلغ']),
  };
};

const aLineOf = (receiptText: string): string => {
  const receipt = receiptNamed(receiptText);
  if (receipt.kind !== 'line') {
    throw new Error(
      `Only a ledger line changes in Nosa here, not «${receiptText}».`,
    );
  }
  return receipt.id;
};

/** «مبلغ دریافت سند … در نوسا … شده باشد». */
export const ChangeTheReceiptAmountInNosa = (
  receiptText: string,
  amount: number,
): Task =>
  ChangeTheReceiptLineInNosa(
    aLineOf(receiptText),
    'changes the amount of',
    (line) => ({
      ...line,
      amount,
    }),
  );

/** «دریافت سند … در نوسا حذف شده باشد». */
export const DeleteTheReceiptInNosa = (receiptText: string): Task =>
  ChangeTheReceiptLineInNosa(aLineOf(receiptText), 'deletes', () => null);

/**
 * «دریافت سند … در نوسا به کد تفصیلی … منتقل شده باشد» — the line booked to another customer; it
 * takes the name Nosa gives that code, as far as the scenario has told.
 */
export const MoveTheReceiptInNosa = (
  receiptText: string,
  detailCode: string,
): Task =>
  ChangeTheReceiptLineInNosa(aLineOf(receiptText), 'moves', (line) => ({
    ...line,
    customer: {
      detailCode,
      name: theCustomerNameInNosaOf(detailCode) ?? line.customer.name,
    },
  }));

/** «تاریخ دریافت سند … در نوسا … شده باشد». */
export const RedateTheReceiptInNosa = (
  receiptText: string,
  jalaliDate: string,
): Task =>
  ChangeTheReceiptLineInNosa(aLineOf(receiptText), 're-dates', (line) => ({
    ...line,
    date: read(jalaliDate),
  }));

/**
 * «کد تفصیلی مشتری پیش‌فاکتور … در نوسا … شده باشد» — the pro-forma's customer changed in Nosa: the
 * pro-formas re-seeded in the same order, that one under the new code and the name Nosa gives it.
 */
export const ChangeTheProformaCustomerInNosa = (
  number: string,
  detailCode: string,
): Task => {
  const proforma = theProformaInNosaNumbered(number);
  return ChangeTheProformaInNosa(number, {
    customer: {
      detailCode,
      name:
        theCustomerNameInNosaOf(detailCode) ??
        proforma?.customer?.name ??
        detailCode,
    },
  });
};

// ---------------------------------------------------------------------------------------------
// Finding accounts, receipts, obligations and settlements

const accountPath = (detailCode: string): string =>
  `finance/customer-account?detailCode=${encodeURIComponent(detailCode)}`;

/** The account a receipt sits in: where the scenario found it before, else its customer in Nosa. */
export const theAccountHolding = (receipt: ReceiptName): string => {
  const known = noted.get(receipt.label);
  if (known) {
    return known.detailCode;
  }
  if (receipt.kind === 'cheque') {
    const cheque = theChequeInNosaNumbered(receipt.id);
    if (!cheque) {
      throw new Error(`The scenario put no cheque ${receipt.id} in Nosa.`);
    }
    return cheque.detailCode;
  }
  const codes = new Set(
    theReceiptLinesInNosaOf(receipt.id).map((line) => line.customer.detailCode),
  );
  if (codes.size !== 1) {
    throw new Error(
      `The scenario put ${codes.size === 0 ? 'no' : 'several customers’'} receipt lines of voucher ` +
        `${receipt.id} in Nosa.`,
    );
  }
  return [...codes][0];
};

/**
 * The receipt in an account's `receipts`: a split cheque by its number, a ledger line by its voucher
 * (with no cheque) — or, when Nosa no longer holds it so (deleted, its voucher's lines changed), by
 * the reference the scenario noted when it found it before. Noted for the next look.
 */
const findTheReceipt = (
  account: CustomerAccountView,
  receipt: ReceiptName,
): ReceiptView => {
  const candidates = account.receipts.filter((view) =>
    receipt.kind === 'cheque'
      ? view.cheque?.number === receipt.id
      : view.cheque === null && view.voucherNumber === receipt.id,
  );
  if (candidates.length > 1) {
    throw new Error(
      `The account of ${account.detailCode} holds ${candidates.length} receipts labelled «${receipt.label}».`,
    );
  }
  const found =
    candidates[0] ??
    account.receipts.find(
      (view) => view.reference === noted.get(receipt.label)?.reference,
    );
  if (!found) {
    throw new Error(
      `The account of ${account.detailCode} holds no receipt «${receipt.label}» (it holds: ` +
        `${account.receipts.map((view) => view.cheque?.number ?? view.voucherNumber ?? view.reference).join(', ') || 'none'}).`,
    );
  }
  noted.set(receipt.label, {
    detailCode: account.detailCode,
    reference: found.reference,
  });
  return found;
};

export const sameTitle = (a: string, b: string): boolean => read(a) === read(b);

const matchesTheName = (
  obligation: ObligationView,
  name: ObligationName,
): boolean =>
  name.forecast
    ? obligation.kind === 'forecast' &&
      sameTitle(obligation.termTitle, name.termTitle)
    : obligation.kind === 'firm' &&
      sameTitle(obligation.termTitle, name.termTitle) &&
      (name.invoiceNumber === undefined
        ? !obligation.invoice
        : obligation.invoice?.number === name.invoiceNumber);

/**
 * The obligation a name means on a pro-forma read: the active one of that title, else — taken out
 * since (a closed pro-forma) — the latest that was.
 */
const findTheObligation = <T extends ObligationView>(
  obligations: readonly T[],
  name: ObligationName,
  proformaNumber: string,
): T => {
  const matching = obligations.filter((obligation) =>
    matchesTheName(obligation, name),
  );
  const found =
    matching.find((obligation) => obligation.state === 'active') ?? matching[0];
  if (!found) {
    throw new Error(
      `Pro-forma ${proformaNumber} has no obligation «${name.title}»${name.forecast ? ' (forecast)' : ''} ` +
        `(it has: ${obligations.map((obligation) => `${obligation.kind} ${obligation.termTitle}`).join(', ') || 'none'}).`,
    );
  }
  return found;
};

/** Reads `path` as the System Admin behind the scenes (200 required). */
const getAsTheAdmin = async <T>(admin: Actor, path: string): Promise<T> => {
  await admin.attemptsTo(
    Send.a(GetRequest.to(path)),
    Ensure.that(LastResponse.status(), equals(200)),
  );
  return admin.answer(LastResponse.body<T>());
};

export const readTheAccount = (
  detailCode: string,
): Promise<CustomerAccountView> =>
  behindTheScenesAsTheSystemAdmin((admin) =>
    getAsTheAdmin<CustomerAccountView>(admin, accountPath(detailCode)),
  );

/** What a settlement row names its obligation through: exactly one of the three. */
type SettledDocument =
  | { proformaReference: string }
  | { invoiceReference: string }
  | { opening: true };

interface ResolvedRow {
  document: SettledDocument;
  obligationId: string;
  amount: number;
}

/** The active own obligation of an invoice that a name means (area 3b). */
const resolveTheInvoiceRow = async (
  row: SettlementRow,
): Promise<ResolvedRow> => {
  const { invoiceNumber, termTitle } = obligationNamed(row.obligation);
  if (invoiceNumber === undefined) {
    throw new Error(
      `«${row.obligation}» names no invoice, and the step names no pro-forma for it.`,
    );
  }
  const invoiceReference = await referenceOfTheInvoice(invoiceNumber);
  const { obligations } = await behindTheScenesAsTheSystemAdmin((admin) =>
    getAsTheAdmin<{
      obligations: { id: string; title: string; state: string }[];
    }>(admin, invoicePath(invoiceReference)),
  );
  const found = obligations.find(
    ({ state, title }) => state === 'active' && sameTitle(title, termTitle),
  );
  if (!found) {
    throw new Error(
      `Invoice ${invoiceNumber} has no active obligation «${termTitle}».`,
    );
  }
  return {
    document: { invoiceReference },
    obligationId: found.id,
    amount: row.amount,
  };
};

/** Each row's document reference and obligation id, read behind the scenes. */
const resolveTheRows = async (
  rows: readonly SettlementRow[],
): Promise<ResolvedRow[]> => {
  const resolved: ResolvedRow[] = [];
  for (const row of rows) {
    if (row.proformaNumber === undefined) {
      resolved.push(await resolveTheInvoiceRow(row));
      continue;
    }
    const proformaReference = await referenceOfTheProforma(row.proformaNumber);
    const detail = await behindTheScenesAsTheSystemAdmin((admin) =>
      getAsTheAdmin<ProformaRead>(admin, detailPath(proformaReference)),
    );
    const obligation = findTheObligation(
      detail.obligations,
      obligationNamed(row.obligation),
      row.proformaNumber,
    );
    if (!obligation.id) {
      throw new Error(
        `Pro-forma ${row.proformaNumber}'s obligation «${row.obligation}» came back with no id.`,
      );
    }
    resolved.push({
      document: { proformaReference },
      obligationId: obligation.id,
      amount: row.amount,
    });
  }
  return resolved;
};

/** The one active settlement of a kind that `matches`; throws on none. */
const findTheSettlement = (
  account: CustomerAccountView,
  kind: SettlementView['kind'],
  matches: (settlement: SettlementView) => boolean,
  description: string,
): SettlementView => {
  const found = account.settlements.find(
    (settlement) => settlement.kind === kind && matches(settlement),
  );
  if (!found) {
    throw new Error(
      `The account of ${account.detailCode} has no active ${description}.`,
    );
  }
  return found;
};

const isOfTheDocument = (
  obligation: ObligationRefView,
  document: SettledDocument,
): boolean => {
  if ('proformaReference' in document) {
    return obligation.proformaReference === document.proformaReference;
  }
  if ('invoiceReference' in document) {
    return obligation.invoiceReference === document.invoiceReference;
  }
  return obligation.opening;
};

const aboutTheObligation =
  (row: ResolvedRow) =>
  ({ obligation }: SettlementView): boolean =>
    obligation !== null &&
    obligation.obligationId === row.obligationId &&
    isOfTheDocument(obligation, row.document);

// ---------------------------------------------------------------------------------------------
// The writes

type AccountWrite =
  | 'allocations'
  | 'credit-moves'
  | 'credit-spends'
  | 'allocation-undo'
  | 'credit-spend-undo'
  | 'credit-move-undo'
  | 'opening-credit'
  | 'opening-obligations'
  | 'opening-obligation-undo'
  // Area 5 (cheques.ts).
  | 'cheque-returns'
  | 'cheque-waits'
  // Area 7 (sales-returns.ts).
  | 'return-decisions'
  | 'return-decision-undo';

export type WriteContent = (
  account: CustomerAccountView,
) => Record<string, unknown>;

const SendTheWrite = (
  write: AccountWrite,
  detailCode: string,
  expectedVersion: number,
  content: Record<string, unknown>,
): Activity =>
  Send.a(
    PostRequest.to(`finance/customer-account/${write}`).with({
      detailCode,
      expectedVersion,
      ...content,
    }),
  );

const rowsBody = (rows: readonly ResolvedRow[]) =>
  rows.map((row) => ({
    ...row.document,
    obligationId: row.obligationId,
    amount: row.amount,
  }));

const reasonPart = (reason?: string): { reason?: string } =>
  reason === undefined ? {} : { reason };

/** What each write sends besides the account and its version. */
export const AccountWrites = {
  allocate:
    (
      receipt: ReceiptName,
      rows: readonly ResolvedRow[],
      unseenReference?: string,
    ): WriteContent =>
    (account) => ({
      receiptReference:
        unseenReference ?? findTheReceipt(account, receipt).reference,
      rows: rowsBody(rows),
    }),

  moveToCredit:
    (receipt: ReceiptName, amount: number): WriteContent =>
    (account) => ({
      receiptReference: findTheReceipt(account, receipt).reference,
      amount,
    }),

  spendCredit:
    (rows: readonly ResolvedRow[]): WriteContent =>
    () => ({ rows: rowsBody(rows) }),

  undoTheAllocation:
    (receipt: ReceiptName, row: ResolvedRow, reason?: string): WriteContent =>
    (account) => {
      const reference = findTheReceipt(account, receipt).reference;
      return {
        allocationId: findTheSettlement(
          account,
          'allocation',
          (settlement) =>
            settlement.receipt?.reference === reference &&
            aboutTheObligation(row)(settlement),
          `allocation of «${receipt.label}»`,
        ).id,
        ...reasonPart(reason),
      };
    },

  undoTheCreditSpend:
    (row: ResolvedRow, reason?: string): WriteContent =>
    (account) => ({
      creditSpendId: findTheSettlement(
        account,
        'credit-spend',
        aboutTheObligation(row),
        'credit spend on that obligation',
      ).id,
      ...reasonPart(reason),
    }),

  undoTheCreditMove:
    (receipt: ReceiptName, reason?: string): WriteContent =>
    (account) => {
      const reference = findTheReceipt(account, receipt).reference;
      return {
        creditMoveId: findTheSettlement(
          account,
          'credit-move',
          (settlement) => settlement.receipt?.reference === reference,
          `move to credit of «${receipt.label}»`,
        ).id,
        ...reasonPart(reason),
      };
    },

  /** Either decision on a bounced cheque (area 5): the receipt and a reason. */
  aboutTheReceipt:
    (receipt: ReceiptName, reason?: string): WriteContent =>
    (account) => ({
      receiptReference: findTheReceipt(account, receipt).reference,
      ...reasonPart(reason),
    }),

  openingCredit:
    (amount: number, reason?: string): WriteContent =>
    () => ({ amount, ...reasonPart(reason) }),

  recordOpeningObligations:
    (
      rows: readonly { amount: number; dueDate: string }[],
      reason?: string,
    ): WriteContent =>
    () => ({ rows, ...reasonPart(reason) }),

  undoTheOpeningObligation:
    (dueDate: string, reason: string): WriteContent =>
    (account) => ({
      openingObligationId: theOpeningObligationDue(account, dueDate)
        .obligationId,
      reason,
    }),
};

/** What a persona noted they saw of an account (the concurrency rule's «… هر دو … دیده باشند»). */
interface SeenAccountNotes {
  seenAccount: { detailCode: string; version: number };
}

const theVersionTheActorSaw = async (
  actor: Actor,
  detailCode: string,
): Promise<number | undefined> => {
  if (!(await actor.answer(notes<SeenAccountNotes>().has('seenAccount')))) {
    return undefined;
  }
  const seen = await actor.answer(notes<SeenAccountNotes>().get('seenAccount'));
  return seen.detailCode === detailCode ? seen.version : undefined;
};

/** A noted version is spent once a write that used it has been sent. */
const ForgetTheAccountSeen = (): Interaction =>
  Interaction.where('#actor forgets the account they saw', async (actor) => {
    if (await actor.answer(notes<SeenAccountNotes>().has('seenAccount'))) {
      await actor.answer(notes<SeenAccountNotes>().delete('seenAccount'));
    }
  });

/**
 * A write made true by the persona, logged in afresh: the account read as them (200), its `version`
 * sent as `expectedVersion` — or the version they noted seeing, spent once sent — and the write
 * required to have been taken (204).
 */
export const writeAsAPrecondition = async (
  personaName: string,
  detailCode: string,
  write: AccountWrite,
  content: WriteContent,
): Promise<void> => {
  await keepingTheSpotlight(async () => {
    const persona = actorCalled(personaName);
    const seen = await theVersionTheActorSaw(persona, detailCode);
    await persona.attemptsTo(
      LogInAsPersona(personaName),
      Send.a(GetRequest.to(accountPath(detailCode))),
      Ensure.that(LastResponse.status(), equals(200)),
      taskDependingOn(
        `#actor makes the "${write}" write on the account of ${detailCode}`,
        LastResponse.body<CustomerAccountView>(),
        (account) => [
          SendTheWrite(
            write,
            detailCode,
            seen ?? account.version,
            content(account),
          ),
        ],
      ),
      ForgetTheAccountSeen(),
      Ensure.that(LastResponse.status(), equals(204)),
    );
  });
};

/**
 * A «تلاش …» — the write sent as the actor, logged in afresh, carrying the version the actor noted
 * seeing (spent once sent) or else the account's version now, read behind the scenes with
 * everything the body needs (a role without access may not read it). What every receipt of the
 * account held is noted first, for «… تغییری نکرده باشد». A 4xx is required; which refusal, the
 * following «پیغام خطای …» judges from the actor's last response.
 */
export const attemptTheWrite = async (
  actor: Actor,
  detailCode: string,
  write: AccountWrite,
  content: WriteContent,
): Promise<void> => {
  theLastVersionedWriteWasOn('customer-account');
  const account = await readTheAccount(detailCode);
  for (const receipt of account.receipts) {
    baselines.set(receipt.reference, {
      allocated: receipt.allocated,
      toCredit: receipt.toCredit,
      unallocated: receipt.unallocated,
    });
  }
  const body = content(account);
  const seen = await theVersionTheActorSaw(actor, detailCode);
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    SendTheWrite(write, detailCode, seen ?? account.version, body),
    ForgetTheAccountSeen(),
    Ensure.that(
      LastResponse.status(),
      and(isGreaterThan(399), isLessThan(500)),
    ),
  );
  actorCalled(actor.name);
};

// ---------------------------------------------------------------------------------------------
// Preconditions — over the API, as the persona

/** «{persona} N ریال از … را به … پیش‌فاکتور … تخصیص داده باشد». */
export const allocateAsAPrecondition = async (
  personaName: string,
  receiptText: string,
  rows: readonly SettlementRow[],
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const resolved = await resolveTheRows(rows);
  await writeAsAPrecondition(
    personaName,
    theAccountHolding(receipt),
    'allocations',
    AccountWrites.allocate(receipt, resolved),
  );
};

/** «{persona} N ریال از … را به اعتبار حساب مشتری منتقل کرده باشد». */
export const moveToCreditAsAPrecondition = (
  personaName: string,
  receiptText: string,
  amount: number,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return writeAsAPrecondition(
    personaName,
    theAccountHolding(receipt),
    'credit-moves',
    AccountWrites.moveToCredit(receipt, amount),
  );
};

/** «{persona} N ریال از اعتبار حساب مشتری "…" را خرج … پیش‌فاکتور … کرده باشد». */
export const spendCreditAsAPrecondition = async (
  personaName: string,
  customerName: string,
  rows: readonly SettlementRow[],
): Promise<void> => {
  const resolved = await resolveTheRows(rows);
  await writeAsAPrecondition(
    personaName,
    theDetailCodeInNosaOf(customerName),
    'credit-spends',
    AccountWrites.spendCredit(resolved),
  );
};

/** The account a pro-forma's customer has in Nosa now. */
const theAccountOfTheProforma = (proformaNumber: string): string => {
  const code = theProformaInNosaNumbered(proformaNumber)?.customer?.detailCode;
  if (!code) {
    throw new Error(
      `The scenario put no pro-forma ${proformaNumber} with a customer in Nosa.`,
    );
  }
  return code;
};

/** «{persona} تخصیص … به … پیش‌فاکتور … را با دلیل … برگردانده باشد». */
export const undoTheAllocationAsAPrecondition = async (
  personaName: string,
  receiptText: string,
  row: Omit<SettlementRow, 'amount'>,
  reason: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const [resolved] = await resolveTheRows([{ ...row, amount: 0 }]);
  await writeAsAPrecondition(
    personaName,
    theAccountHolding(receipt),
    'allocation-undo',
    AccountWrites.undoTheAllocation(receipt, resolved, reason),
  );
};

/** «{persona} خرج اعتبار برای … پیش‌فاکتور … را با دلیل … برگردانده باشد». */
export const undoTheCreditSpendAsAPrecondition = async (
  personaName: string,
  row: { proformaNumber: string; obligation: string },
  reason: string,
): Promise<void> => {
  const [resolved] = await resolveTheRows([{ ...row, amount: 0 }]);
  await writeAsAPrecondition(
    personaName,
    theAccountOfTheProforma(row.proformaNumber),
    'credit-spend-undo',
    AccountWrites.undoTheCreditSpend(resolved, reason),
  );
};

/** «{persona} اعتبار اولیه حساب مشتری "…" را با دلیل "…" "N" ریال ثبت کرده باشد». */
export const setTheOpeningCreditAsAPrecondition = (
  personaName: string,
  customerName: string,
  amount: number,
  reason: string,
): Promise<void> =>
  writeAsAPrecondition(
    personaName,
    theDetailCodeInNosaOf(customerName),
    'opening-credit',
    AccountWrites.openingCredit(amount, reason),
  );

/**
 * «{persona} و {persona} هر دو حساب مشتری "…" را دیده باشند» — each reads the account as themselves
 * (200) and notes its version; their next write sends it.
 */
export const seeTheAccountAsAPrecondition = async (
  personaNames: readonly string[],
  customerName: string,
): Promise<void> => {
  const detailCode = theDetailCodeInNosaOf(customerName);
  for (const personaName of personaNames) {
    await keepingTheSpotlight(() =>
      actorCalled(personaName).attemptsTo(
        LogInAsPersona(personaName),
        Send.a(GetRequest.to(accountPath(detailCode))),
        Ensure.that(LastResponse.status(), equals(200)),
        notes<SeenAccountNotes>().set(
          'seenAccount',
          Question.about('the account seen', async (actor) => ({
            detailCode,
            version: (
              await actor.answer(LastResponse.body<CustomerAccountView>())
            ).version,
          })),
        ),
      ),
    );
  }
};

// ---------------------------------------------------------------------------------------------
// «تلاش …» — over the API as the actor

/**
 * A receipt not allocated to sales isn't on the account, so its reference comes from the triage. One
 * that is there is still looked up on the account, since that look notes the reference
 * «مانده … تغییری نکرده باشد» compares by.
 */
export const attemptToAllocate = async (
  actor: Actor,
  receiptText: string,
  rows: readonly SettlementRow[],
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const resolved = await resolveTheRows(rows);
  const { state, receipt: reference } = await theReceiptInTriage(receipt);
  await attemptTheWrite(
    actor,
    theAccountHolding(receipt),
    'allocations',
    AccountWrites.allocate(
      receipt,
      resolved,
      state === 'to-sales' ? undefined : reference,
    ),
  );
};

export const attemptToMoveToCredit = (
  actor: Actor,
  receiptText: string,
  amount: number,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return attemptTheWrite(
    actor,
    theAccountHolding(receipt),
    'credit-moves',
    AccountWrites.moveToCredit(receipt, amount),
  );
};

export const attemptToSpendCredit = async (
  actor: Actor,
  customerName: string,
  rows: readonly SettlementRow[],
): Promise<void> => {
  const resolved = await resolveTheRows(rows);
  await attemptTheWrite(
    actor,
    theDetailCodeInNosaOf(customerName),
    'credit-spends',
    AccountWrites.spendCredit(resolved),
  );
};

/** «… تخصیص … به … پیش‌فاکتور … را بدون دلیل برگرداند» — no reason sent. */
export const attemptToUndoTheAllocation = async (
  actor: Actor,
  receiptText: string,
  row: Omit<SettlementRow, 'amount'>,
  reason?: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const [resolved] = await resolveTheRows([{ ...row, amount: 0 }]);
  await attemptTheWrite(
    actor,
    theAccountHolding(receipt),
    'allocation-undo',
    AccountWrites.undoTheAllocation(receipt, resolved, reason),
  );
};

export const attemptToUndoTheCreditMove = (
  actor: Actor,
  receiptText: string,
  reason?: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return attemptTheWrite(
    actor,
    theAccountHolding(receipt),
    'credit-move-undo',
    AccountWrites.undoTheCreditMove(receipt, reason),
  );
};

export const attemptToSetTheOpeningCredit = (
  actor: Actor,
  customerName: string,
  amount: number,
  reason: string,
): Promise<void> =>
  attemptTheWrite(
    actor,
    theDetailCodeInNosaOf(customerName),
    'opening-credit',
    AccountWrites.openingCredit(amount, reason),
  );

/**
 * «{actor} تلاش می کند لیست حساب‌های مشتریان را مشاهده کند» — asked for directly as the actor,
 * logged in afresh, so a role the menu never offers it to is refused by the system itself.
 */
export const attemptToViewTheAccountList = async (
  actor: Actor,
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    Send.a(GetRequest.to('finance/customer-accounts')),
    Ensure.that(
      LastResponse.status(),
      and(isGreaterThan(399), isLessThan(500)),
    ),
  );
  actorCalled(actor.name);
};

/** «لیست حساب‌های مشتریان نمایش داده نشود» — refused, and no list came back. */
export const EnsureTheAccountListWasWithheld = (): Task =>
  Task.where(
    '#actor ensures the customer account list was withheld',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
    Ensure.that(
      Question.about('whether an account list came back', async (actor) => {
        const body = await actor.answer(
          LastResponse.body<{ items?: unknown } | undefined>(),
        );
        return Array.isArray(body?.items) ? 'a list' : 'no list';
      }),
      equals('no list'),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Opening obligations («تعهد اولیه») — the customer's own debt from before the start date, named by
// its due date (design `docs/superpowers/specs/2026-12-28-finance-opening-obligations-design.md`)

const openingsOf = (account: CustomerAccountView): StatementRowView[] =>
  account.statement.rows.filter((row) => row.opening);

/** The one opening obligation due on a Jalali date — paid ones stay in the statement. */
const theOpeningObligationDue = (
  account: CustomerAccountView,
  dueDate: string,
): StatementRowView => {
  const iso = jalaliDateToIsoDate(read(dueDate));
  const found = openingsOf(account).filter((row) => row.dueDate === iso);
  if (found.length !== 1) {
    throw new Error(
      `The account of ${account.detailCode} has ${found.length} opening obligations due ${dueDate}.`,
    );
  }
  return found[0];
};

const openingObligationRows = (amount: number, dueDate: string) => [
  { amount, dueDate: jalaliDateToIsoDate(read(dueDate)) },
];

/** «اینکه {persona} تعهد اولیه حساب مشتری "…" را با دلیل "…" "N" ریال با سررسید "D" ثبت کرده باشد». */
export const recordAnOpeningObligationAsAPrecondition = (
  personaName: string,
  customerName: string,
  amount: number,
  dueDate: string,
  reason: string,
): Promise<void> =>
  writeAsAPrecondition(
    personaName,
    theDetailCodeInNosaOf(customerName),
    'opening-obligations',
    AccountWrites.recordOpeningObligations(
      openingObligationRows(amount, dueDate),
      reason,
    ),
  );

/** «… تلاش می کند تعهد اولیه … ثبت کند» — with no `reason`, none is sent. */
export const attemptToRecordAnOpeningObligation = (
  actor: Actor,
  customerName: string,
  amount: number,
  dueDate: string,
  reason?: string,
): Promise<void> =>
  attemptTheWrite(
    actor,
    theDetailCodeInNosaOf(customerName),
    'opening-obligations',
    AccountWrites.recordOpeningObligations(
      openingObligationRows(amount, dueDate),
      reason,
    ),
  );

export const attemptToUndoTheOpeningObligation = (
  actor: Actor,
  customerName: string,
  dueDate: string,
  reason: string,
): Promise<void> =>
  attemptTheWrite(
    actor,
    theDetailCodeInNosaOf(customerName),
    'opening-obligation-undo',
    AccountWrites.undoTheOpeningObligation(dueDate, reason),
  );

const theOpeningRow = async (
  customerName: string,
  dueDate: string,
  amount: number,
): Promise<ResolvedRow> => ({
  document: { opening: true },
  obligationId: theOpeningObligationDue(
    await readTheAccount(theDetailCodeInNosaOf(customerName)),
    dueDate,
  ).obligationId,
  amount,
});

/** «{persona} N ریال از … را به تعهد اولیه سررسید "D" حساب مشتری "…" تخصیص داده باشد». */
export const allocateToTheOpeningObligationAsAPrecondition = async (
  personaName: string,
  receiptText: string,
  amount: number,
  dueDate: string,
  customerName: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const row = await theOpeningRow(customerName, dueDate, amount);
  await writeAsAPrecondition(
    personaName,
    theAccountHolding(receipt),
    'allocations',
    AccountWrites.allocate(receipt, [row]),
  );
};

const isTheOpeningRowDue =
  (dueDate: string) =>
  (row: Record<string, string>): boolean =>
    row['پیش‌فاکتور'] === read(PREVIOUS_ACCOUNT) &&
    row['تعهد'] === read(OPENING_OBLIGATION) &&
    row['سررسید'] === read(dueDate);

/** Where the opening obligation due on `dueDate` stands among a table's rows; -1 while it isn't there. */
const thePositionOfTheOpeningRow = (
  rows: Answerable<Record<string, string>[]>,
  dueDate: string,
): QuestionAdapter<number> =>
  Question.about(
    d`the row of the opening obligation due ${dueDate}`,
    async (actor) =>
      (await actor.answer(rows)).findIndex(isTheOpeningRowDue(dueDate)),
  );

const OPENING_ROW_COLUMNS = ['پیش‌فاکتور', 'تعهد', 'سررسید'];

const TheStatementRowsShown = () =>
  RowsAtOnce(
    CustomerAccountPage.everyHeader(STATEMENT),
    CustomerAccountPage.everyCell(STATEMENT),
    OPENING_ROW_COLUMNS,
  );

const TheOpeningRowsShown = () =>
  Question.about('the opening obligations the statement shows', async (actor) =>
    (await actor.answer(TheStatementRowsShown())).filter(
      (row) => row['پیش‌فاکتور'] === read(PREVIOUS_ACCOUNT),
    ),
  );

/** No table reads as no rows, so a row is gone only from a statement that still shows others. */
const TheStatementHasAnsweredWithout = (dueDate: string) =>
  Question.about(
    d`whether the statement shows no opening obligation due ${dueDate}`,
    async (actor) => {
      const rows = await actor.answer(TheStatementRowsShown());
      return rows.length > 0 && !rows.some(isTheOpeningRowDue(dueDate));
    },
  );

/**
 * «{actor} تعهد اولیه حساب مشتری "…" را با دلیل "…" به صورت زیر ثبت می کند» — «ثبت تعهد اولیه», one
 * row of the dialog per row of the table, the reason, «ثبت»; the statement must then show as many
 * more opening obligations.
 */
export const recordOpeningObligationsOnThePage = async (
  actor: Actor,
  customerName: string,
  rows: readonly Record<string, string>[],
  reason: string,
): Promise<void> => {
  const account = await readTheAccount(theDetailCodeInNosaOf(customerName));
  const dialog = () => CustomerAccountPage.dialog(RECORD_OPENING_OBLIGATION);
  await actAsTheActor(
    actor,
    d`#actor records the opening obligations of ${customerName} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(RECORD_OPENING_OBLIGATION),
    ...rows.flatMap((row, index) => [
      ...(index === 0
        ? []
        : [Click.on(CustomerAccountPage.addRowButton(dialog()))]),
      ...ReplaceTheValue(
        CustomerAccountPage.openingAmountField(dialog(), index + 1),
        String(amountFrom(row['مبلغ'])),
      ),
      PickJalaliDateTime.dateOf(read(row['سررسید'])).in(
        CustomerAccountPage.openingDueDateField(dialog(), index + 1),
      ),
    ]),
    Enter.theValue(reason).into(CustomerAccountPage.reasonField(dialog())),
    ...SubmitTheDialog(RECORD_OPENING_OBLIGATION),
    WaitUntil(
      TheOpeningRowsShown().as((shown) => shown.length),
      equals(openingsOf(account).length + rows.length),
    ),
  );
};

/**
 * «{actor} N ریال از … را به تعهد اولیه سررسید "D" حساب مشتری "…" تخصیص می دهد» — the allocate
 * dialog's row «حساب قبلی · تعهد اولیه» of that date, «ثبت».
 */
export const allocateToTheOpeningObligationOnThePage = async (
  actor: Actor,
  receiptText: string,
  amount: number,
  dueDate: string,
  customerName: string,
): Promise<void> => {
  const { receipt, account, view } = await theReceiptNow(receiptText);
  if (account.detailCode !== theDetailCodeInNosaOf(customerName)) {
    throw new Error(
      `«${receipt.label}» is not on the account of ${customerName}.`,
    );
  }
  const name = allocateDialogName(receipt);
  const dialog = () => CustomerAccountPage.dialog(name);
  const position = thePositionOfTheOpeningRow(
    TheAllocatableObligations(dialog, OPENING_ROW_COLUMNS),
    dueDate,
  );
  await actAsTheActor(
    actor,
    d`#actor allocates ${receipt.label} to the opening obligation due ${dueDate}`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(name),
    WaitUntil(position, isGreaterThan(-1)),
    taskDependingOn('#actor fills the amount of that row', position, (index) =>
      ReplaceTheValue(
        CustomerAccountPage.amountFieldOfTheRow(
          CustomerAccountPage.allocatableRows(dialog()).nth(index),
        ),
        String(amount),
      ),
    ),
    ...SubmitTheDialog(name),
    WaitUntil(
      TheReceiptShown(receipt, 'تخصیص‌یافته'),
      equals([rials(view.allocated + amount)]),
    ),
  );
};

/**
 * «{actor} تعهد اولیه سررسید "D" حساب مشتری "…" را با دلیل "…" برمی گرداند» — that statement row's
 * «برگشت تعهد اولیه», the reason, «ثبت»; the row must then be gone.
 * ASSUMPTION: the dialog is named as the button.
 */
export const undoTheOpeningObligationOnThePage = async (
  actor: Actor,
  customerName: string,
  dueDate: string,
  reason: string,
): Promise<void> => {
  const account = await readTheAccount(theDetailCodeInNosaOf(customerName));
  const dialog = () => CustomerAccountPage.dialog(UNDO_OPENING_OBLIGATION);
  const position = thePositionOfTheOpeningRow(TheStatementRowsShown(), dueDate);
  await actAsTheActor(
    actor,
    d`#actor undoes the opening obligation due ${dueDate} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    WaitUntil(position, isGreaterThan(-1)),
    taskDependingOn('#actor opens the undo of that row', position, (index) => [
      Click.on(
        CustomerAccountPage.buttonOfTheRow(
          CustomerAccountPage.rows(STATEMENT).nth(index),
          UNDO_OPENING_OBLIGATION,
        ),
      ),
    ]),
    WaitUntil(dialog(), isVisible()),
    Enter.theValue(reason).into(CustomerAccountPage.reasonField(dialog())),
    ...SubmitTheDialog(UNDO_OPENING_OBLIGATION),
    WaitUntil(TheStatementHasAnsweredWithout(dueDate), isTrue()),
  );
};

/** «باقی‌مانده تعهد اولیه سررسید "D" حساب مشتری "…" (همچنان) "…" باشد». */
export const ensureTheStillOwedOfTheOpeningObligationIs = (
  customerName: string,
  dueDate: string,
  amount: string,
): Promise<void> =>
  readTheAccountFact(
    theDetailCodeInNosaOf(customerName),
    Ensure.that(
      aboutTheAccount(
        d`what the opening obligation due ${dueDate} still owes`,
        (account) => rials(theOpeningObligationDue(account, dueDate).stillOwed),
      ),
      equals(read(amount)),
    ),
  );

/**
 * «تعهدات قطعی حساب مشتری "…" تعهد اولیه نداشته باشد» — no row of the statement is one. There must
 * be rows and each must say whether it is one, so an answer that knows nothing of opening
 * obligations doesn't pass as "none".
 */
export const ensureTheAccountHasNoOpeningObligation = (
  customerName: string,
): Promise<void> => {
  const opening = () =>
    aboutTheAccount('whether each statement row is «تعهد اولیه»', (account) =>
      account.statement.rows.map((row) => row.opening),
    );
  return readTheAccountFact(
    theDetailCodeInNosaOf(customerName),
    Ensure.that(
      opening().as((rows) => rows.length),
      isGreaterThan(0),
    ),
    Ensure.that(
      opening().as((rows) => rows.filter((is) => is !== false)),
      equals<unknown[]>([]),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// Facts — over HTTP, read by an observer other than the actor

const TheAccountRead = (): QuestionAdapter<CustomerAccountView> =>
  LastResponse.body<CustomerAccountView>();

export const aboutTheAccount = <T>(
  description: string,
  answer: (account: CustomerAccountView) => T,
): QuestionAdapter<T> =>
  Question.about(description, async (actor) =>
    answer(await actor.answer(TheAccountRead())),
  );

export const readTheAccountFact = (
  detailCode: string,
  ...checks: Activity[]
): Promise<void> =>
  performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(accountPath(detailCode))),
    Ensure.that(LastResponse.status(), equals(200)),
    ...checks,
  );

const readTheReceiptFact = (
  receiptText: string,
  description: string,
  answer: (receipt: ReceiptView) => unknown,
  expected: unknown,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  return readTheAccountFact(
    theAccountHolding(receipt),
    Ensure.that(
      aboutTheAccount(d`${description} of ${receipt.label}`, (account) =>
        answer(findTheReceipt(account, receipt)),
      ),
      equals(expected),
    ),
  );
};

/** «مانده دریافت سند … (همچنان) "…" باشد» — the receipt's `unallocated`. */
export const ensureTheReceiptBalanceIs = (
  receiptText: string,
  amount: string,
): Promise<void> =>
  readTheReceiptFact(
    receiptText,
    'the unallocated amount',
    (receipt) => rials(receipt.unallocated),
    read(amount),
  );

/** «مانده … تغییری نکرده باشد» — what it held when the attempt noted it. */
export const ensureTheReceiptHasNotChanged = (
  receiptText: string,
): Promise<void> => {
  const receipt = receiptNamed(receiptText);
  const reference = noted.get(receipt.label)?.reference;
  const before = reference === undefined ? undefined : baselines.get(reference);
  if (!before) {
    throw new Error(
      `No «تلاش …» of this scenario noted «${receipt.label}» before it was made.`,
    );
  }
  return readTheReceiptFact(
    receiptText,
    'the amounts',
    (view) => ({
      allocated: view.allocated,
      toCredit: view.toCredit,
      unallocated: view.unallocated,
    }),
    before,
  );
};

/** «… با تخصیص‌یافته "A"، به اعتبار "C" و مانده "U" باشد». */
export const ensureTheReceiptAmountsAre = (
  receiptText: string,
  allocated: string,
  toCredit: string,
  unallocated: string,
): Promise<void> =>
  readTheReceiptFact(
    receiptText,
    'the amounts',
    (receipt) => ({
      تخصیص‌یافته: rials(receipt.allocated),
      'به اعتبار': rials(receipt.toCredit),
      مانده: rials(receipt.unallocated),
    }),
    {
      تخصیص‌یافته: read(allocated),
      'به اعتبار': read(toCredit),
      مانده: read(unallocated),
    },
  );

/** «اینکه دریافت سند … تخصیصی نداشته باشد» — checked, never arranged. */
export const ensureTheReceiptHasNoAllocation = (
  receiptText: string,
): Promise<void> =>
  readTheReceiptFact(
    receiptText,
    'the allocated amount',
    (receipt) => receipt.allocated,
    0,
  );

/** «دریافت تخصیص‌نیافته حساب مشتری "…" "…" باشد» — the account's `unallocated`. */
export const ensureTheUnallocatedOfTheAccountIs = (
  customerName: string,
  amount: string,
): Promise<void> =>
  readTheAccountFact(
    theDetailCodeInNosaOf(customerName),
    Ensure.that(
      aboutTheAccount('the unallocated receipts of the account', (account) =>
        rials(account.unallocated),
      ),
      equals(read(amount)),
    ),
  );

/** «اعتبار حساب مشتری "…" (همچنان) "…" (با اعتبار اولیه "…") باشد». */
export const ensureTheCreditIs = (
  customerName: string,
  balance: string,
  openingCredit?: string,
): Promise<void> =>
  readTheAccountFact(
    theDetailCodeInNosaOf(customerName),
    Ensure.that(
      aboutTheAccount('the credit balance of the account', (account) =>
        rials(account.creditBalance),
      ),
      equals(read(balance)),
    ),
    ...(openingCredit === undefined
      ? []
      : [
          Ensure.that(
            aboutTheAccount('the opening credit of the account', (account) =>
              rials(account.openingCredit),
            ),
            equals(read(openingCredit)),
          ),
        ]),
  );

/** A pro-forma's obligation, read over the API by an observer other than the actor. */
const readTheObligationFact = async (
  proformaNumber: string,
  obligationText: string,
  description: string,
  answer: (obligation: SettledObligationView) => unknown,
  expected: unknown,
): Promise<void> => {
  const reference = await referenceOfTheProforma(proformaNumber);
  const name = obligationNamed(obligationText);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about(d`${description} of «${name.title}»`, async (actor) =>
        answer(
          findTheObligation(
            (await actor.answer(LastResponse.body<ProformaRead>())).obligations,
            name,
            proformaNumber,
          ),
        ),
      ),
      equals(expected),
    ),
  );
};

const rialsOrNull = (amount: number | null): string =>
  amount === null ? '(null)' : rials(amount);

/** «باقی‌مانده … پیش‌فاکتور … "…" باشد» — the obligation's `stillOwed`. */
export const ensureTheStillOwedIs = (
  proformaNumber: string,
  obligationText: string,
  amount: string,
): Promise<void> =>
  readTheObligationFact(
    proformaNumber,
    obligationText,
    'what is still owed',
    (obligation) => rialsOrNull(obligation.stillOwed),
    read(amount),
  );

/** «تسویه‌شده … پیش‌فاکتور … (همچنان) "…" (و باقی‌مانده آن "…") باشد». */
export const ensureTheSettledIs = (
  proformaNumber: string,
  obligationText: string,
  settled: string,
  stillOwed?: string,
): Promise<void> =>
  readTheObligationFact(
    proformaNumber,
    obligationText,
    stillOwed === undefined ? 'what is settled' : 'what is settled and owed',
    (obligation) =>
      stillOwed === undefined
        ? rialsOrNull(obligation.settled)
        : [rialsOrNull(obligation.settled), rialsOrNull(obligation.stillOwed)],
    stillOwed === undefined ? read(settled) : [read(settled), read(stillOwed)],
  );

/** «آزادشده … پیش‌فاکتور … "…"، تسویه‌شده آن "…" و باقی‌مانده آن "…" باشد» (area 7b). */
export const ensureTheReleasedIs = (
  proformaNumber: string,
  obligationText: string,
  released: string,
  settled: string,
  stillOwed: string,
): Promise<void> =>
  readTheObligationFact(
    proformaNumber,
    obligationText,
    'what is released, settled and owed',
    (obligation) =>
      [obligation.released, obligation.settled, obligation.stillOwed].map(
        rialsOrNull,
      ),
    [released, settled, stillOwed].map(read),
  );

/** The flags a pro-forma carries now, sorted, judged by an observer other than the actor. */
export const ensureOfTheProformaFlags = async (
  proformaNumber: string,
  description: string,
  answer: (flags: readonly string[]) => string[],
  expected: readonly string[],
): Promise<void> => {
  const reference = await referenceOfTheProforma(proformaNumber);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about(description, async (actor) =>
        answer(
          (await actor.answer(LastResponse.body<ProformaRead>())).flags,
        ).sort(),
      ),
      equals([...expected].sort()),
    ),
  );
};

/**
 * «هشدارهای پیش‌فاکتور "…" "…" باشد» — exactly the flags named, as area 1's «هشدارهای آن …»
 * compares (an approved pro-forma carries no validity flag). Compared sorted: the order of the
 * `flags` array is not pinned.
 */
export const ensureTheProformaFlagsAre = (
  proformaNumber: string,
  labels: readonly string[],
): Promise<void> =>
  ensureOfTheProformaFlags(
    proformaNumber,
    "the pro-forma's flags",
    (flags) => [...flags],
    labels.map((label) => {
      const code = PROFORMA_FLAGS[label.trim()];
      if (!code) {
        throw new Error(`"${label}" names no pro-forma flag this suite knows.`);
      }
      return code;
    }),
  );

// ---------------------------------------------------------------------------------------------
// The browser door — reading tables and facts

const withoutTheCurrency = (header: string): string =>
  header.replace(/\s*\(ریال\)$/, '');

/** A table's rows, each keyed by the columns named (matched by header). */
export const TheRowsOf = (
  description: string,
  headers: PageElements,
  rows: PageElements,
  cells: () => PageElements,
  columns: readonly string[],
): QuestionAdapter<Record<string, string>[]> =>
  Question.about(description, async (actor) => {
    const heads = (await actor.answer(Text.ofAll(headers)))
      .map(read)
      .map(withoutTheCurrency);
    const found: Record<string, string>[] = [];
    for (const row of await actor.answer(rows)) {
      const values = (await actor.answer(Text.ofAll(cells().of(row)))).map(
        asTheGherkinWritesIt,
      );
      found.push(
        Object.fromEntries(
          columns.map((column) => {
            const index = heads.indexOf(withoutTheCurrency(read(column)));
            return [column, index < 0 ? '(ستون نیست)' : (values[index] ?? '')];
          }),
        ),
      );
    }
    return found;
  });

export const TheAccountTableRows = (
  table: string,
  columns: readonly string[],
) =>
  TheRowsOf(
    `the «${table}» table of the account page`,
    CustomerAccountPage.headers(table),
    CustomerAccountPage.rows(table),
    CustomerAccountPage.cells,
    columns,
  );

/** One fact of the account page's `<dl>`; `undefined` when it isn't shown. */
const TheAccountFact = (term: string): QuestionAdapter<string | undefined> =>
  Question.about(d`the account's «${term}»`, async (actor) => {
    const terms = (
      await actor.answer(Text.ofAll(CustomerAccountPage.factTerms()))
    ).map(read);
    const values = (
      await actor.answer(Text.ofAll(CustomerAccountPage.factValues()))
    ).map(read);
    const index = terms.indexOf(read(term));
    return index < 0 ? undefined : values[index];
  });

/** The «دریافت‌ها» row of a receipt, on the columns asked for (plus what finds it). */
const isTheRowOf = (receipt: ReceiptName) => (row: Record<string, string>) => {
  if (receipt.kind === 'cheque') {
    return row['شماره چک'] === receipt.id;
  }
  if (row['سند'] === receipt.id && row['شماره چک'] === '-') {
    return true;
  }
  const reference = noted.get(receipt.label)?.reference;
  return reference !== undefined && row['شرح'].startsWith(reference);
};

/** What the page's «دریافت‌ها» table shows of a receipt in one column — one value per row of it. */
export const TheReceiptShown = (receipt: ReceiptName, column: string) =>
  Question.about(d`the «${column}» shown for ${receipt.label}`, async (actor) =>
    (
      await actor.answer(
        TheAccountTableRows(RECEIPTS, ['سند', 'شماره چک', 'شرح', column]),
      )
    )
      .filter(isTheRowOf(receipt))
      .map((row) => row[column]),
  );

// ---------------------------------------------------------------------------------------------
// The browser door — the list and the page

const TheAccountListHasLoaded = () =>
  Question.about(
    'whether the customer account list has loaded',
    async (actor) => {
      if (
        await (
          await actor.answer(CustomerAccountsPage.loadingIndicator())
        ).isPresent()
      ) {
        return false;
      }
      if ((await actor.answer(CustomerAccountsPage.rows().count())) > 0) {
        return true;
      }
      if (
        await (
          await actor.answer(CustomerAccountsPage.noAccountsMessage())
        ).isPresent()
      ) {
        return true;
      }
      return (await actor.answer(CustomerAccountsPage.alert())).isPresent();
    },
  );

export const TheAccountPageHasLoaded = () =>
  Question.about('whether the account page has loaded', async (actor) => {
    if (
      await (
        await actor.answer(CustomerAccountPage.loadingIndicator())
      ).isPresent()
    ) {
      return false;
    }
    const balance = await actor.answer(TheAccountFact(CREDIT_BALANCE));
    return balance !== undefined && balance !== '';
  });

/** «مالی › حساب‌های مشتریان», waited for until the list has answered. */
export const OpenTheAccountList = (): Task =>
  Task.where(
    '#actor opens the customer account list from the main menu',
    OpenFromTheMainMenu.thePage('حساب‌های مشتریان'),
    WaitUntil(CustomerAccountsPage.heading(), isVisible()),
    WaitUntil(TheAccountListHasLoaded(), isTrue()),
  );

/**
 * A customer's account page, reached the way a person reaches it — the list from the main menu, then
 * the customer's link — waited for until it names the customer and states the credit balance.
 */
export const OpenTheCustomerAccount = (
  name: string,
  detailCode: string,
): Task =>
  Task.where(
    d`#actor opens the account of ${name}`,
    OpenTheAccountList(),
    WaitUntil(CustomerAccountsPage.accountLink(name), isPresent()),
    Click.on(CustomerAccountsPage.accountLink(name)),
    WaitUntil(CustomerAccountPage.heading(name, detailCode), isVisible()),
    WaitUntil(TheAccountPageHasLoaded(), isTrue()),
    Interaction.where('#actor notes the account page is open', () =>
      theFinancePageOpenedIs('customer-account'),
    ),
  );

const ReplaceTheValue = (
  field: Answerable<PageElement>,
  value: string,
): Activity[] => [Clear.theValueOf(field), Enter.theValue(value).into(field)];

/** Clicks the page's button of that name and waits for the dialog of the same name. */
export const OpenTheDialog = (name: string): Activity[] => [
  WaitUntil(CustomerAccountPage.button(name), isPresent()),
  Click.on(CustomerAccountPage.button(name)),
  WaitUntil(CustomerAccountPage.dialog(name), isVisible()),
];

/** «ثبت», then the dialog must close (the write taken) — or the failure says what it said. */
export const SubmitTheDialog = (name: string): Activity[] => {
  const dialog = () => CustomerAccountPage.dialog(name);
  return [
    Click.on(CustomerAccountPage.submitButton(dialog())),
    WaitForTheDialogToBeAnswered(dialog, `«${name}» dialog`),
    EnsureTheDialogClosed(dialog, `«${name}» dialog`),
  ];
};

/** «<title> پیش‌فاکتور <n>», or the title alone for an invoice's own obligation (area 3b). */
const obligationOnThePage = (row: Omit<SettlementRow, 'amount'>): string => {
  const { title } = obligationNamed(row.obligation);
  return row.proformaNumber === undefined
    ? title
    : `${title} پیش‌فاکتور ${row.proformaNumber}`;
};

const amountFieldLabel = (row: SettlementRow): string =>
  `مبلغ ${obligationOnThePage(row)}`;

const FillTheRows = (dialogName: string, rows: readonly SettlementRow[]) =>
  rows.flatMap((row) => {
    const field = CustomerAccountPage.amountField(
      CustomerAccountPage.dialog(dialogName),
      amountFieldLabel(row),
    );
    return [
      WaitUntil(field, isPresent()),
      ...ReplaceTheValue(field, String(row.amount)),
    ];
  });

const total = (rows: readonly SettlementRow[]): number =>
  rows.reduce((sum, row) => sum + row.amount, 0);

/** The receipt and its account, as they stand now (behind the scenes). */
export const theReceiptNow = async (receiptText: string) => {
  const receipt = receiptNamed(receiptText);
  const account = await readTheAccount(theAccountHolding(receipt));
  return { receipt, account, view: findTheReceipt(account, receipt) };
};

export const nameOf = (account: CustomerAccountView): string =>
  account.name ?? account.detailCode;

export const actAsTheActor = async (
  actor: Actor,
  description: string,
  ...activities: Activity[]
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    Task.where(description, ...activities),
  );
  actorCalled(actor.name);
};

const allocateDialogName = (receipt: ReceiptName) => `تخصیص ${receipt.label}`;

/**
 * «{actor} N ریال از … را به … پیش‌فاکتور … تخصیص می دهد», «{actor} … را به صورت زیر تخصیص می دهد»
 * — the account page, the receipt's «تخصیص <label>», each row's «مبلغ <title> پیش‌فاکتور <n>» («مبلغ
 * <title>» for an invoice's own obligation), «ثبت»;
 * the dialog must close and the receipt's «تخصیص‌یافته» grow by the total.
 */
export const allocateOnThePage = async (
  actor: Actor,
  receiptText: string,
  rows: readonly SettlementRow[],
): Promise<void> => {
  const { receipt, account, view } = await theReceiptNow(receiptText);
  const dialog = allocateDialogName(receipt);
  await actAsTheActor(
    actor,
    d`#actor allocates ${receipt.label} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(dialog),
    WaitUntil(
      CustomerAccountPage.allocatableTable(CustomerAccountPage.dialog(dialog)),
      isPresent(),
    ),
    ...FillTheRows(dialog, rows),
    ...SubmitTheDialog(dialog),
    WaitUntil(
      TheReceiptShown(receipt, 'تخصیص‌یافته'),
      equals([rials(view.allocated + total(rows))]),
    ),
  );
};

/**
 * «{actor} تخصیص … را آغاز می کند» — the allocate dialog, opened and left open for «تعهدات قابل
 * تخصیص …» and «… بتواند … از آن … تخصیص دهد».
 */
export const beginToAllocateOnThePage = async (
  actor: Actor,
  receiptText: string,
): Promise<void> => {
  const { receipt, account } = await theReceiptNow(receiptText);
  const dialog = allocateDialogName(receipt);
  await actAsTheActor(
    actor,
    d`#actor begins to allocate ${receipt.label}`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(dialog),
    WaitUntil(
      CustomerAccountPage.allocatableTable(CustomerAccountPage.dialog(dialog)),
      isPresent(),
    ),
  );
  thatReceipt = receipt;
};

const theReceiptBeingAllocated = (): ReceiptName => {
  if (!thatReceipt) {
    throw new Error(
      '«آن» names no receipt: nobody began an allocation in this scenario.',
    );
  }
  return thatReceipt;
};

/**
 * «{actor} بتواند N ریال از آن را به … تخصیص دهد» — in the allocate dialog left open: the row's
 * amount, «ثبت»; the dialog must close and the receipt's «تخصیص‌یافته» grow by it.
 */
export const allocateInTheOpenDialog = async (
  actor: Actor,
  row: SettlementRow,
): Promise<void> => {
  const receipt = theReceiptBeingAllocated();
  const account = await readTheAccount(theAccountHolding(receipt));
  const view = findTheReceipt(account, receipt);
  const dialog = allocateDialogName(receipt);
  await actAsTheActor(
    actor,
    d`#actor allocates ${receipt.label} in the open dialog`,
    ...FillTheRows(dialog, [row]),
    ...SubmitTheDialog(dialog),
    WaitUntil(
      TheReceiptShown(receipt, 'تخصیص‌یافته'),
      equals([rials(view.allocated + row.amount)]),
    ),
  );
};

const TheAllocatableObligations = (
  dialog: () => Answerable<PageElement>,
  columns: readonly string[],
) =>
  Question.about('the allocatable obligations', (actor) =>
    actor.answer(
      TheRowsOf(
        'the allocatable obligations',
        CustomerAccountPage.allocatableHeaders(dialog()),
        CustomerAccountPage.allocatableRows(dialog()),
        CustomerAccountPage.cells,
        columns,
      ),
    ),
  );

/** «تعهدات قابل تخصیص به صورت زیر باشد» — the open allocate dialog's table, exactly and in order. */
export const EnsureTheAllocatableObligationsAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const dialog = () =>
    CustomerAccountPage.dialog(allocateDialogName(theReceiptBeingAllocated()));
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the dialog offers ${expected.length} obligations`,
    Ensure.that(
      TheAllocatableObligations(dialog, columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/**
 * «{actor} N ریال از … را به اعتبار حساب مشتری منتقل می کند» — the receipt's «انتقال <label> به
 * اعتبار», «مبلغ (ریال)» set, «ثبت»; the receipt's «به اعتبار» must grow by it.
 */
export const moveToCreditOnThePage = async (
  actor: Actor,
  receiptText: string,
  amount: number,
): Promise<void> => {
  const { receipt, account, view } = await theReceiptNow(receiptText);
  const dialog = `انتقال ${receipt.label} به اعتبار`;
  await actAsTheActor(
    actor,
    d`#actor moves ${receipt.label} to credit on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(dialog),
    ...ReplaceTheValue(
      CustomerAccountPage.amountField(
        CustomerAccountPage.dialog(dialog),
        AMOUNT,
      ),
      String(amount),
    ),
    ...SubmitTheDialog(dialog),
    WaitUntil(
      TheReceiptShown(receipt, 'به اعتبار'),
      equals([rials(view.toCredit + amount)]),
    ),
  );
};

/**
 * «{actor} N ریال از اعتبار حساب مشتری "…" را خرج … پیش‌فاکتور … می کند» — «تسویه از اعتبار», the
 * row's amount, «ثبت»; the page's «اعتبار حساب (ریال)» must drop by it.
 */
export const spendCreditOnThePage = async (
  actor: Actor,
  customerName: string,
  rows: readonly SettlementRow[],
): Promise<void> => {
  const account = await readTheAccount(theDetailCodeInNosaOf(customerName));
  await actAsTheActor(
    actor,
    d`#actor spends the credit of ${customerName} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(SPEND_CREDIT),
    ...FillTheRows(SPEND_CREDIT, rows),
    ...SubmitTheDialog(SPEND_CREDIT),
    WaitUntil(
      TheAccountFact(CREDIT_BALANCE),
      equals<string | undefined>(rials(account.creditBalance - total(rows))),
    ),
  );
};

/**
 * «یاشار اعتبار اولیه حساب مشتری "…" را با دلیل "…" "N" ریال ثبت می کند» — «ثبت اعتبار اولیه»,
 * «اعتبار اولیه (ریال)» set, the reason, «ثبت»; the page's «اعتبار اولیه (ریال)» must read it.
 */
export const setTheOpeningCreditOnThePage = async (
  actor: Actor,
  customerName: string,
  amount: number,
  reason: string,
): Promise<void> => {
  const account = await readTheAccount(theDetailCodeInNosaOf(customerName));
  const dialog = () => CustomerAccountPage.dialog(SET_OPENING_CREDIT);
  await actAsTheActor(
    actor,
    d`#actor sets the opening credit of ${customerName} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(SET_OPENING_CREDIT),
    ...ReplaceTheValue(
      CustomerAccountPage.amountField(dialog(), OPENING_CREDIT),
      String(amount),
    ),
    Enter.theValue(reason).into(CustomerAccountPage.reasonField(dialog())),
    ...SubmitTheDialog(SET_OPENING_CREDIT),
    WaitUntil(
      TheAccountFact(OPENING_CREDIT),
      equals<string | undefined>(rials(amount)),
    ),
  );
};

/**
 * An active settlement undone from the «تسویه‌های فعال» table: its «برگشت <settlement>», the reason,
 * «ثبت»; that button must then be one fewer on the page (the settlement gone from the active ones).
 */
const UndoOnThePage = (settlementText: string, reason: string): Activity[] => {
  const name = `برگشت ${settlementText}`;
  const dialog = () => CustomerAccountPage.dialog(name);
  return [
    WaitUntil(CustomerAccountPage.table(ACTIVE_SETTLEMENTS), isPresent()),
    taskDependingOn(
      d`#actor undoes «${settlementText}»`,
      CustomerAccountPage.buttons(name).count(),
      (before) => [
        ...OpenTheDialog(name),
        Enter.theValue(reason).into(CustomerAccountPage.reasonField(dialog())),
        ...SubmitTheDialog(name),
        WaitUntil(
          CustomerAccountPage.buttons(name).count(),
          equals(before - 1),
        ),
      ],
    ),
  ];
};

/** «{actor} تخصیص … به … پیش‌فاکتور … را با دلیل … برمی گرداند». */
export const undoTheAllocationOnThePage = async (
  actor: Actor,
  receiptText: string,
  row: Omit<SettlementRow, 'amount'>,
  reason: string,
): Promise<void> => {
  const { receipt, account } = await theReceiptNow(receiptText);
  await actAsTheActor(
    actor,
    d`#actor undoes the allocation of ${receipt.label} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...UndoOnThePage(
      `تخصیص ${receipt.label} به ${obligationOnThePage(row)}`,
      reason,
    ),
  );
};

/** «{actor} خرج اعتبار برای … پیش‌فاکتور … را با دلیل … برمی گرداند». */
export const undoTheCreditSpendOnThePage = async (
  actor: Actor,
  row: { proformaNumber: string; obligation: string },
  reason: string,
): Promise<void> => {
  const account = await readTheAccount(
    theAccountOfTheProforma(row.proformaNumber),
  );
  const title = obligationNamed(row.obligation).title;
  await actAsTheActor(
    actor,
    d`#actor undoes the credit spend on ${title} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...UndoOnThePage(`خرج اعتبار برای ${obligationOnThePage(row)}`, reason),
  );
};

/** «{actor} انتقال … به اعتبار را با دلیل … برمی گرداند». */
export const undoTheCreditMoveOnThePage = async (
  actor: Actor,
  receiptText: string,
  reason: string,
): Promise<void> => {
  const { receipt, account } = await theReceiptNow(receiptText);
  await actAsTheActor(
    actor,
    d`#actor undoes the move to credit of ${receipt.label} on the account page`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...UndoOnThePage(`انتقال ${receipt.label} به اعتبار`, reason),
  );
};

/** «{actor} حساب مشتری "…" را مشاهده می کند» — the account page, open for the `Then`s to read. */
export const viewTheCustomerAccount = async (
  actor: Actor,
  customerName: string,
): Promise<void> => {
  const detailCode = theDetailCodeInNosaOf(customerName);
  const account = await readTheAccount(detailCode);
  await actAsTheActor(
    actor,
    d`#actor views the account of ${customerName}`,
    OpenTheCustomerAccount(nameOf(account), detailCode),
  );
};

/** «{actor} لیست حساب‌های مشتریان را مشاهده می کند». */
export const viewTheAccountList = (actor: Actor): Promise<void> =>
  actAsTheActor(
    actor,
    '#actor views the customer account list',
    OpenTheAccountList(),
  );

const TheAccountSearchHasAnswered = () =>
  Question.about(
    'whether the customer account search has answered',
    async (actor) => {
      if (
        await (
          await actor.answer(CustomerAccountsPage.loadingIndicator())
        ).isPresent()
      ) {
        return false;
      }
      if ((await actor.answer(CustomerAccountsPage.rows().count())) > 0) {
        return true;
      }
      return (
        await actor.answer(CustomerAccountsPage.noMatchMessage())
      ).isPresent();
    },
  );

/**
 * «{actor} در لیست حساب‌های مشتریان "…" را جستجو می کند» — opens the list and types into its search
 * box, which filters as it is typed.
 *
 * The closing wait can't tell the filtered rows from the ones shown before typing, so it proves
 * only that the page still shows an answer: whatever judges the result must wait for the outcome it
 * expects, as `EnsureOnlyTheseAccountsAreShown` and `EnsureTheAccountSearchMessageIs` do.
 */
export const searchTheAccountList = async (
  actor: Actor,
  text: string,
): Promise<void> => {
  await viewTheAccountList(actor);
  await actor.attemptsTo(
    Task.where(
      d`#actor searches the customer account list for ${text}`,
      WaitUntil(CustomerAccountsPage.search(), isPresent()),
      ...ReplaceTheValue(CustomerAccountsPage.search(), text),
      WaitUntil(TheAccountSearchHasAnswered(), isTrue()),
    ),
  );
};

/** «{actor} جستجو را پاک کند» — the empty state's «پاک کردن جستجو», which brings the list back. */
export const ClearTheAccountSearch = (): Task =>
  Task.where(
    '#actor clears the customer account search',
    WaitUntil(CustomerAccountsPage.clearSearchButton(), isPresent()),
    Click.on(CustomerAccountsPage.clearSearchButton()),
    WaitUntil(CustomerAccountsPage.table(), isPresent()),
  );

// ---------------------------------------------------------------------------------------------
// What the page shows

/** «دریافت‌های آن به صورت زیر باشد» — the page's «دریافت‌ها», exactly and in order. */
export const EnsureTheReceiptsShownAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} receipts`,
    Ensure.that(
      TheAccountTableRows(RECEIPTS, columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «دریافت تخصیص‌نیافته آن "…" و اعتبار حساب آن "…" باشد» — the page's `<dl>`. */
export const EnsureTheAccountFactsShownAre = (
  unallocated: string,
  creditBalance: string,
): Task =>
  Task.where(
    d`#actor ensures the page shows ${unallocated} unallocated and ${creditBalance} credit`,
    Ensure.that(
      TheAccountFact(UNALLOCATED),
      equals<string | undefined>(read(unallocated)),
    ),
    Ensure.that(
      TheAccountFact(CREDIT_BALANCE),
      equals<string | undefined>(read(creditBalance)),
    ),
  );

/** «دریافت‌های آن خالی باشد» — the page's «دریافت‌ها» section is there, with no row in it. */
export const EnsureNoReceiptIsShown = (): Task =>
  Task.where(
    '#actor ensures the page shows no receipt',
    Ensure.that(CustomerAccountPage.section(RECEIPTS), isPresent()),
    Ensure.that(CustomerAccountPage.rows(RECEIPTS).count(), equals(0)),
  );

/** The «دریافت‌ها» rows the page shows that `matches`, on the columns named. */
export const TheReceiptRowsWhere = (
  description: string,
  columns: readonly string[],
  matches: (row: Record<string, string>) => boolean,
  shown: readonly string[],
) =>
  Question.about(description, async (actor) =>
    (await actor.answer(TheAccountTableRows(RECEIPTS, columns)))
      .filter(matches)
      .map((row) =>
        Object.fromEntries(shown.map((column) => [column, row[column]])),
      ),
  );

/** «چک "…" با سررسید "…" در دریافت‌های آن باشد» — one row of that cheque, due on that day. */
export const EnsureTheChequeIsShown = (number: string, dueDate: string): Task =>
  Task.where(
    d`#actor ensures cheque ${number} is shown`,
    Ensure.that(
      TheReceiptRowsWhere(
        d`the rows of cheque ${number}`,
        ['شماره چک', 'سررسید چک'],
        (row) => row['شماره چک'] === read(number),
        ['سررسید چک'],
      ),
      equals([{ 'سررسید چک': read(dueDate) }]),
    ),
  );

/** «دریافت سند "…" در دریافت‌های آن نباشد» — no row of that voucher. */
export const EnsureNoReceiptOfTheVoucherIsShown = (voucher: string): Task =>
  Task.where(
    d`#actor ensures no receipt of voucher ${voucher} is shown`,
    Ensure.that(
      TheReceiptRowsWhere(
        d`the rows of voucher ${voucher}`,
        ['سند'],
        (row) => row['سند'] === read(voucher),
        ['سند'],
      ),
      equals([]),
    ),
  );

/** «چک "…" جداگانه در دریافت‌های آن نباشد» — no row of that cheque. */
export const EnsureTheChequeIsNotShownApart = (number: string): Task =>
  Task.where(
    d`#actor ensures cheque ${number} is not shown on its own`,
    Ensure.that(
      TheReceiptRowsWhere(
        d`the rows of cheque ${number}`,
        ['شماره چک'],
        (row) => row['شماره چک'] === read(number),
        ['شماره چک'],
      ),
      equals([]),
    ),
  );

/**
 * «دریافت سند "…" با نوع "…"، مبلغ "…" و هشدار "…" در دریافت‌های آن باشد» — the voucher's one line
 * (no cheque number), on those three columns.
 */
export const EnsureTheVoucherLineIsShown = (
  voucher: string,
  kind: string,
  amount: string,
  warning: string,
): Task =>
  Task.where(
    d`#actor ensures the line of voucher ${voucher} is shown`,
    Ensure.that(
      TheReceiptRowsWhere(
        d`the line of voucher ${voucher}`,
        ['سند', 'شماره چک', 'نوع', 'مبلغ', 'هشدار'],
        (row) => row['سند'] === read(voucher) && row['شماره چک'] === '-',
        ['نوع', 'مبلغ', 'هشدار'],
      ),
      equals([{ نوع: read(kind), مبلغ: read(amount), هشدار: read(warning) }]),
    ),
  );

/** «هشدار دریافت سند "…" "…" باشد» — that receipt's «هشدار» on the page viewed. */
export const EnsureTheReceiptWarningShownIs = (
  receiptText: string,
  warning: string,
): Task => {
  const receipt = receiptNamed(receiptText);
  return Task.where(
    d`#actor ensures ${receipt.label} is flagged ${warning}`,
    Ensure.that(TheReceiptShown(receipt, 'هشدار'), equals([read(warning)])),
  );
};

/**
 * «حساب‌های مشتریان به صورت زیر باشد» — the list's table, exactly and in order (by detail code), on
 * the columns the Gherkin names.
 */
export const EnsureTheAccountListIs = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the list shows ${expected.length} customer accounts`,
    Ensure.that(
      TheRowsOf(
        'the customer account list',
        CustomerAccountsPage.columnHeaders(),
        CustomerAccountsPage.rows(),
        CustomerAccountsPage.rowCells,
        columns,
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/**
 * A table's rows on the columns named (matched by header), read in two browser calls — one for every
 * header, one for every cell: a filter taking effect between two reads can't leave the reader
 * waiting for a row that has gone. No table is no rows.
 */
export const RowsAtOnce = (
  everyHeader: Answerable<PageElement>,
  everyCell: Answerable<PageElement>,
  columns: readonly string[],
): QuestionAdapter<Record<string, string>[]> =>
  Question.about('the rows shown', async (actor) => {
    const headers = (await actor.answer(TextsAtOnce(everyHeader)))
      .map(read)
      .map(withoutTheCurrency);
    const cells = (await actor.answer(TextsAtOnce(everyCell))).map(read);
    const rows: Record<string, string>[] = [];
    for (
      let start = 0;
      headers.length > 0 && start < cells.length;
      start += headers.length
    ) {
      rows.push(
        Object.fromEntries(
          columns.map((column) => {
            const index = headers.indexOf(read(column));
            return [
              column,
              index < 0 ? '(ستون نیست)' : (cells[start + index] ?? ''),
            ];
          }),
        ),
      );
    }
    return rows;
  });

/** The account list's rows on the columns named, read at once. */
export const TheAccountsShownAtOnce = (columns: readonly string[]) =>
  RowsAtOnce(
    CustomerAccountsPage.everyColumnHeader(),
    CustomerAccountsPage.everyCell(),
    columns,
  );

/**
 * «فقط حساب‌های مشتریان زیر دیده شوند» — the list narrows (or, once the search is cleared, returns)
 * to exactly these accounts, in order. It waits for them rather than reading once, since the rows
 * shown before the search took effect look like an answer too.
 */
export const EnsureOnlyTheseAccountsAreShown = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = ['کد تفصیلی', 'مشتری'];
  return Task.where(
    d`#actor ensures only ${expected.length} customer accounts are shown`,
    WaitUntil(
      TheAccountsShownAtOnce(columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «پیغام "…" نشان داده شود», said of a search no customer account matches. */
export const EnsureTheAccountSearchMessageIs = (message: string): Task =>
  Task.where(
    d`#actor ensures the customer account search says ${message}`,
    WaitUntil(CustomerAccountsPage.noMatchMessage(), isVisible()),
    Ensure.that(
      Text.of(CustomerAccountsPage.noMatchMessage()).as(read),
      equals(read(message)),
    ),
  );

const USER = 'کاربر';

/**
 * «سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد», said of the account page — its «سابقه»
 * table, exactly and in order, on the columns named; «کاربر» is the name the system stores.
 */
export const EnsureTheAccountHistoryIs = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the account history has ${expected.length} entries`,
    Ensure.that(
      TheAccountTableRows(HISTORY, columns),
      equals(
        onTheColumns(
          expected.map((row) =>
            USER in row ? { ...row, [USER]: realNameFor(row[USER]) } : row,
          ),
          columns,
        ),
      ),
    ),
  );
};

const TheActiveObligationsShown = (
  columns: readonly string[],
): QuestionAdapter<Record<string, string>[]> =>
  Question.about("the pro-forma page's active obligations", async (actor) =>
    onTheColumns(
      (
        await actor.answer(TheTableRows('تعهدات', [...columns, 'وضعیت']))
      ).filter(
        (row) => row['وضعیت'] === 'فعال' || row['وضعیت'] === '(ستون نیست)',
      ),
      columns,
    ),
  );

/**
 * «تعهدات فعال آن به صورت زیر باشد» — the pro-forma page's «تعهدات» table, its active rows (the
 * «وضعیت» «فعال») exactly and in order, on the columns named — area 4 adds «تسویه‌شده» and
 * «باقی‌مانده».
 */
export const EnsureTheActiveObligationsShownAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} active obligations`,
    Ensure.that(
      TheActiveObligationsShown(columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «تعهدات فعال آن شامل ردیف زیر باشد» — each of these rows once, among others. */
export const EnsureTheActiveObligationsShownInclude = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  const wanted = onTheColumns(expected, columns);
  return Task.where(
    d`#actor ensures ${expected.length} obligations are among the active ones`,
    Ensure.that(
      Question.about('the active obligations looked for', async (actor) =>
        (await actor.answer(TheActiveObligationsShown(columns))).filter((row) =>
          wanted.some((one) =>
            columns.every((column) => one[column] === row[column]),
          ),
        ),
      ),
      equals(wanted),
    ),
  );
};

/**
 * «تسویه‌های پیش‌پرداخت آن به صورت زیر باشد» — the pro-forma page's «تسویه‌های <title>» table,
 * oldest first, exactly; «از» is «<receipt label> (<description>)» or «اعتبار حساب مشتری».
 */
export const EnsureTheSettlementsShownAre = (
  obligationText: string,
  expected: readonly Record<string, string>[],
): Task => {
  const title = obligationNamed(obligationText).title;
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} settlements of «${title}»`,
    Ensure.that(
      TheRowsOf(
        `the settlements of «${title}»`,
        ProformaSettlements.headers(title),
        ProformaSettlements.rows(title),
        ProformaSettlements.cells,
        columns,
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};
