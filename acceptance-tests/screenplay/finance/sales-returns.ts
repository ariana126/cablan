import {
  Activity,
  Actor,
  actorInTheSpotlight,
  Answerable,
  d,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  isPresent,
  isTrue,
  not,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import {
  Click,
  Enter,
  isSelected,
  isVisible,
  PageElement,
  Text,
  Value,
} from '@serenity-js/web';
import {
  FinancePage,
  theFinancePageOpened,
} from '../common/finance-page-context';
import { isGone } from '../common/is-gone';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { performAsAnObserverOtherThanTheActor } from '../common/observer';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { WaitUntil } from '../common/polling';
import {
  EnsureProblemDetail,
  ProblemDetailBody,
} from '../common/problem-detail';
import { escapedForARegExp } from '../common/text-patterns';
import { TextsAtOnce } from '../common/texts-at-once';
import { CustomerAccountPage } from '../ui/customer-account-page';
import { InvoicesPage } from '../ui/invoices-page';
import { ProformaInvoices, ProformaSettlement } from '../ui/proforma-page';
import {
  everyDecideButton,
  returnLink,
  ReturnDecisionDialog,
} from '../ui/sales-returns';
import {
  detailPath,
  OpenTheProforma,
  referenceOfTheProforma,
} from './proforma-status';
import {
  aboutTheAccount,
  actAsTheActor,
  attemptTheWrite,
  CustomerAccountView,
  EnsureTheSettlementsShownAre,
  nameOf,
  obligationNamed,
  OpenTheAccountList,
  OpenTheCustomerAccount,
  OpenTheDialog,
  read,
  readTheAccount,
  readTheAccountFact,
  ReturnPartView,
  sameTitle,
  SubmitTheDialog,
  TheAccountsShownAtOnce,
  TheAccountTableRows,
  TheRowsOf,
  writeAsAPrecondition,
  WriteContent,
} from './receipts-and-credit';
import {
  AddReturnsInNosa,
  ChangeTheReturnInNosa,
  ReturnInNosa,
  theCustomerNameInNosaOf,
  theDetailCodeInNosaOf,
  theProformasOfTheInvoiceInNosa,
  theReturnInNosaNumbered,
} from './sales-documents';
import {
  ObligationView,
  onTheColumns,
  ReplaceTheValue,
  rials,
} from './settlement-terms';

/**
 * Domain layer for sales-returns.feature (finance area 7, issue #186; design
 * `docs/superpowers/specs/2026-12-22-finance-sales-returns-design.md`, contract pinned in the plan of
 * the same date). A return is decided on area 4's customer account, so writing on that account and
 * reading its page are `receipts-and-credit.ts`'s.
 *
 * Doors: Nosa's returns through `POST testing/finance/returns`; decisions already made and «تلاش …»
 * over HTTP; deciding, undoing and what the pages show through the browser; a return's status and
 * the obligations it changed over HTTP, read by an observer other than the actor.
 *
 * A part («مرجوعی "7811" فاکتور "10347"») is found by its numbers in the account's `returns` and its
 * reference noted, since Nosa may lose it afterwards; the reference is never built.
 */

type Row = Record<string, string>;

const RETURNS = 'مرجوعی‌ها';
const NUMBER = 'شماره';
const INVOICE = 'فاکتور';
const STATE = 'وضعیت';
const REDUCTION = 'کسر از تعهد';
const CREDIT = 'به اعتبار';
/**
 * ASSUMPTION: «مرجوعی‌ها» has a column «هشدار», «-» when unflagged, like «دریافت‌ها». The scenarios
 * read one; the pinned contract lists the table's columns without it.
 */
const WARNING = 'هشدار';

const STATUS_LABELS: Record<ReturnPartView['status'], string> = {
  undecided: 'تعیین‌تکلیف‌نشده',
  decided: 'تعیین‌شده',
  'before-start': 'مرجوعی فاکتور پیش از شروع',
};

// ---------------------------------------------------------------------------------------------
// Naming and finding a part

/** A part as a step names it; the invoice is left out where the return has one part. */
export interface PartName {
  number: string;
  invoice?: string;
}

/** Goods sold again: this much back to forecast, on this Jalali day. */
export interface BackToForecast {
  amount: number;
  date: string;
}

const labelOf = ({ number, invoice }: PartName): string =>
  invoice === undefined
    ? `مرجوعی ${number}`
    : `مرجوعی ${number} فاکتور ${invoice}`;

interface NotedPart {
  number: string;
  invoice: string | null;
  detailCode: string;
  reference: string;
}

/** Each part the scenario found; reset before every scenario. */
let noted: NotedPart[] = [];

/** The part whose decision dialog the actor left open. */
let partBeingDecided: PartName | undefined;

export const forgetTheReturnsNoted = (): void => {
  noted = [];
  partBeingDecided = undefined;
};

const theNotedPart = ({ number, invoice }: PartName): NotedPart | undefined => {
  const matching = noted.filter(
    (part) =>
      part.number === number &&
      (invoice === undefined || part.invoice === invoice),
  );
  return matching.length === 1 ? matching[0] : undefined;
};

/** Where the scenario found the part before, else the return's customer in Nosa. */
const theAccountHolding = (name: PartName): string => {
  const detailCode =
    theNotedPart(name)?.detailCode ??
    theReturnInNosaNumbered(name.number)?.customer.detailCode;
  if (detailCode === undefined) {
    throw new Error(`The scenario put no «${labelOf(name)}» in Nosa.`);
  }
  return detailCode;
};

const findThePart = (
  account: CustomerAccountView,
  name: PartName,
): ReturnPartView => {
  const candidates = account.returns.filter(
    (part) =>
      part.number === name.number &&
      (name.invoice === undefined || part.invoice?.number === name.invoice),
  );
  if (candidates.length > 1) {
    throw new Error(`«${labelOf(name)}» names ${candidates.length} parts.`);
  }
  const known = theNotedPart(name)?.reference;
  const found =
    candidates[0] ?? account.returns.find((part) => part.reference === known);
  if (!found) {
    throw new Error(
      `The account of ${account.detailCode} holds no «${labelOf(name)}» (it holds: ` +
        `${account.returns.map((part) => part.reference).join(', ') || 'none'}).`,
    );
  }
  if (!noted.some((part) => part.reference === found.reference)) {
    noted.push({
      number: name.number,
      invoice: found.invoice?.number ?? null,
      detailCode: account.detailCode,
      reference: found.reference,
    });
  }
  return found;
};

const thePartNow = async (name: PartName) => {
  const account = await readTheAccount(theAccountHolding(name));
  return { account, part: findThePart(account, name) };
};

// ---------------------------------------------------------------------------------------------
// Nosa's side

const orNull = (cell: string): string | null =>
  read(cell) === '-' ? null : read(cell);

/** «مرجوعی‌های زیر در نوسا …»: the rows of one number are one return's lines. */
export const AddTheReturnsOf = (rows: readonly Row[]): Task => {
  const returns = new Map<string, ReturnInNosa>();
  for (const row of rows) {
    const number = read(row[NUMBER]);
    const line = {
      invoiceNumber: orNull(row[INVOICE]),
      proformaNumber: orNull(row['پیش‌فاکتور']),
      amount: Number(read(row['مبلغ'])),
    };
    const before = returns.get(number);
    returns.set(number, {
      number,
      date: read(row['تاریخ']),
      customer: {
        detailCode: read(row['کد تفصیلی']),
        name: row['مشتری'].trim(),
      },
      lines: [...(before?.lines ?? []), line],
    });
  }
  return AddReturnsInNosa([...returns.values()]);
};

export const ChangeTheReturnAmountInNosa = (
  number: string,
  amount: number,
): Task =>
  ChangeTheReturnInNosa(number, 'changes the amount of', (before) => {
    if (before.lines.length !== 1) {
      throw new Error(`Return ${number} has several lines; which one changes?`);
    }
    return { ...before, lines: [{ ...before.lines[0], amount }] };
  });

export const DeleteTheReturnInNosa = (number: string): Task =>
  ChangeTheReturnInNosa(number, 'deletes', () => null);

/** Another code is another customer, so it never keeps the name of the one it left. */
export const MoveTheReturnInNosa = (number: string, detailCode: string): Task =>
  ChangeTheReturnInNosa(number, 'moves', (before) => ({
    ...before,
    customer: {
      detailCode,
      name: theCustomerNameInNosaOf(detailCode) ?? `مشتری ${detailCode}`,
    },
  }));

// ---------------------------------------------------------------------------------------------
// The two writes, over HTTP

interface RowsToSend {
  obligationId: string;
  amount: number;
}

const decisionBody = (
  part: ReturnPartView,
  rows: readonly RowsToSend[],
  forecast?: BackToForecast,
) => ({
  partReference: part.reference,
  expectedAmount: part.amount ?? 0,
  // A row of 0 is refused, and the proposal holds one for each obligation it leaves alone.
  rows: rows
    .filter(({ amount }) => amount > 0)
    .map(({ obligationId, amount }) => ({ obligationId, amount })),
  ...(forecast === undefined
    ? {}
    : {
        forecast: {
          amount: forecast.amount,
          date: jalaliDateToIsoDate(forecast.date),
          expectedProformaVersion: part.proposal?.proformaVersion ?? 0,
        },
      }),
});

/** A part that can't be decided has no proposal, so an attempt on it sends no row. */
const asProposed =
  (name: PartName, forecast?: BackToForecast): WriteContent =>
  (account) => {
    const part = findThePart(account, name);
    return decisionBody(part, part.proposal?.rows ?? [], forecast);
  };

const undoing =
  (name: PartName, reason?: string): WriteContent =>
  (account) => {
    const { decision } = findThePart(account, name);
    if (!decision) {
      throw new Error(`«${labelOf(name)}» has no decision in force.`);
    }
    return {
      decisionId: decision.id,
      ...(decision.forecast === null
        ? {}
        : { expectedProformaVersion: decision.proformaVersion }),
      ...(reason === undefined ? {} : { reason }),
    };
  };

export const decideAsAPrecondition = (
  personaName: string,
  name: PartName,
  forecast?: BackToForecast,
): Promise<void> =>
  writeAsAPrecondition(
    personaName,
    theAccountHolding(name),
    'return-decisions',
    asProposed(name, forecast),
  );

export const undoAsAPrecondition = (
  personaName: string,
  name: PartName,
  reason: string,
): Promise<void> =>
  writeAsAPrecondition(
    personaName,
    theAccountHolding(name),
    'return-decision-undo',
    undoing(name, reason),
  );

export const attemptToDecide = (
  actor: Actor,
  name: PartName,
  forecast?: BackToForecast,
): Promise<void> =>
  attemptTheWrite(
    actor,
    theAccountHolding(name),
    'return-decisions',
    asProposed(name, forecast),
  );

/** «… با کسر N ریال از <تعهد> …»: that one row, whatever is proposed. */
export const attemptToDecideWith = (
  actor: Actor,
  name: PartName,
  amount: number,
  obligation: string,
): Promise<void> =>
  attemptTheWrite(
    actor,
    theAccountHolding(name),
    'return-decisions',
    (account) => {
      const part = findThePart(account, name);
      const { title } = obligationNamed(obligation);
      const row = part.proposal?.rows.find((each) =>
        sameTitle(each.title, title),
      );
      if (!row) {
        throw new Error(`«${labelOf(name)}» proposes no row for «${title}».`);
      }
      return decisionBody(part, [{ obligationId: row.obligationId, amount }]);
    },
  );

export const attemptToUndo = (
  actor: Actor,
  name: PartName,
  reason?: string,
): Promise<void> =>
  attemptTheWrite(
    actor,
    theAccountHolding(name),
    'return-decision-undo',
    undoing(name, reason),
  );

// ---------------------------------------------------------------------------------------------
// The account page: a part's row

/**
 * ASSUMPTION: a part Nosa lost is named by its reference wherever its number would stand, in its row
 * and in its buttons.
 */
const nameOnThePage = (part: ReturnPartView): string =>
  `مرجوعی ${part.number ?? part.reference} فاکتور ${
    part.invoice === null
      ? '-'
      : (part.invoice.number ?? part.invoice.reference)
  }`;

const decideName = (part: ReturnPartView) =>
  `تعیین تکلیف ${nameOnThePage(part)}`;
const undoName = (part: ReturnPartView) => `برگشت تصمیم ${nameOnThePage(part)}`;

const isTheRowOf =
  (part: ReturnPartView) =>
  (row: Row): boolean =>
    (part.number === null
      ? row[NUMBER].startsWith(read(part.reference))
      : row[NUMBER] === part.number) &&
    (part.invoice?.number == null || row[INVOICE] === part.invoice.number);

/** The columns named of the part's row: one entry per row it has. */
const ThePartShown = (
  part: ReturnPartView,
  columns: readonly string[],
): QuestionAdapter<Row[]> =>
  Question.about(d`the row of ${nameOnThePage(part)}`, async (actor) =>
    onTheColumns(
      (
        await actor.answer(
          TheAccountTableRows(RETURNS, [NUMBER, INVOICE, ...columns]),
        )
      ).filter(isTheRowOf(part)),
      columns,
    ),
  );

/** Everything the part's row says, its last cell included, which no header names. */
const TheWholeRowOf = (part: ReturnPartView): QuestionAdapter<string[]> =>
  Question.about(d`all of the row of ${nameOnThePage(part)}`, async (actor) => {
    const rows = await actor.answer(
      TheAccountTableRows(RETURNS, [NUMBER, INVOICE]),
    );
    const texts = await actor.answer(
      Text.ofAll(CustomerAccountPage.rows(RETURNS)),
    );
    return texts
      .map(read)
      .filter((_text, index) => isTheRowOf(part)(rows[index]));
  });

const EnsureThePartHasNoDecideButton = (part: ReturnPartView): Activity =>
  Ensure.that(
    Question.about(
      d`the decide buttons of ${nameOnThePage(part)}`,
      async (actor) =>
        (await actor.answer(TextsAtOnce(everyDecideButton())))
          .map(read)
          .filter((label) =>
            `${label} `.includes(
              ` ${read(`مرجوعی ${part.number ?? part.reference}`)} `,
            ),
          ),
    ),
    equals<string[]>([]),
  );

/** «مرجوعی‌های آن به صورت زیر باشد» — exactly these rows, in order. */
export const EnsureTheReturnsShownAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} returns`,
    Ensure.that(
      TheAccountTableRows(RETURNS, columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

const onTheAccountPageOpen = async (
  name: PartName,
  checks: (part: ReturnPartView) => Activity[],
): Promise<void> => {
  const { part } = await thePartNow(name);
  await actorInTheSpotlight().attemptsTo(...checks(part));
};

export const ensureTheWarningShownIs = (
  name: PartName,
  warning: string,
): Promise<void> =>
  onTheAccountPageOpen(name, (part) => [
    Ensure.that(
      ThePartShown(part, [WARNING]),
      equals([{ [WARNING]: read(warning) }]),
    ),
  ]);

/** «… به جای دکمه تعیین تکلیف "…" را نشان دهد». */
export const ensureTheReasonIsShownInsteadOfTheButton = (
  name: PartName,
  reason: string,
): Promise<void> =>
  onTheAccountPageOpen(name, (part) => [
    Ensure.that(
      TheWholeRowOf(part).as((texts) =>
        texts.map((text) => text.includes(read(reason))),
      ),
      equals([true]),
    ),
    EnsureThePartHasNoDecideButton(part),
  ]);

export const ensureTheStatusShownIsWithNoButton = (
  name: PartName,
  status: string,
): Promise<void> =>
  onTheAccountPageOpen(name, (part) => [
    Ensure.that(
      ThePartShown(part, [STATE]),
      equals([{ [STATE]: read(status) }]),
    ),
    EnsureThePartHasNoDecideButton(part),
  ]);

const TheFlagsOfTheAccountListed = (
  detailCode: string,
): QuestionAdapter<string[]> =>
  Question.about(d`the warnings of account ${detailCode}`, async (actor) => {
    const rows = (
      await actor.answer(TheAccountsShownAtOnce(['کد تفصیلی', WARNING]))
    ).filter((row) => row['کد تفصیلی'] === read(detailCode));
    if (rows.length !== 1) {
      throw new Error(`The list has ${rows.length} rows of ${detailCode}.`);
    }
    return rows[0][WARNING].split('،').map((label) => label.trim());
  });

/** On the account list: exactly these flags, or this one `among` others. */
export const ensureTheAccountFlagsAre = (
  customerName: string,
  labels: string,
  { among }: { among: boolean },
): Promise<void> => {
  const detailCode = theDetailCodeInNosaOf(customerName);
  const wanted = labels.split('،').map(read);
  return actAsTheActor(
    actorInTheSpotlight(),
    d`#actor ensures the account of ${customerName} is flagged ${labels}`,
    OpenTheAccountList(),
    Ensure.that(
      TheFlagsOfTheAccountListed(detailCode).as((shown) =>
        among ? shown.filter((label) => wanted.includes(label)) : shown,
      ),
      equals(wanted),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// Deciding and undoing, on the account page

const theProposalOf = (part: ReturnPartView) => {
  if (!part.proposal) {
    throw new Error(`${nameOnThePage(part)} can't be decided now.`);
  }
  return part.proposal;
};

const BeginToDecide = (
  account: CustomerAccountView,
  part: ReturnPartView,
): Activity[] => {
  const dialog = CustomerAccountPage.dialog(decideName(part));
  return [
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(decideName(part)),
    ...theProposalOf(part).rows.map(({ title }) =>
      WaitUntil(
        ReturnDecisionDialog.reductionField(dialog, title),
        isPresent(),
      ),
    ),
  ];
};

const SendTheGoodsBackToForecast = (
  dialog: Answerable<PageElement>,
  { amount, date }: BackToForecast,
): Activity[] => [
  Click.on(ReturnDecisionDialog.forecastCheckbox(dialog)),
  WaitUntil(ReturnDecisionDialog.forecastAmountField(dialog), isPresent()),
  ...ReplaceTheValue(
    ReturnDecisionDialog.forecastAmountField(dialog),
    String(amount),
  ),
  PickJalaliDateTime.dateOf(date).in(
    ReturnDecisionDialog.forecastDateField(dialog),
  ),
];

/** The dialog must close, and the part's row then show the proposal as decided. */
const SubmitTheDecision = (part: ReturnPartView): Activity[] => {
  const { reduction, credit } = theProposalOf(part);
  return [
    ...SubmitTheDialog(decideName(part)),
    WaitUntil(
      ThePartShown(part, [REDUCTION, CREDIT, STATE]),
      equals([
        {
          [REDUCTION]: rials(reduction),
          [CREDIT]: rials(credit),
          [STATE]: read(STATUS_LABELS.decided),
        },
      ]),
    ),
  ];
};

/** `forecast`: `null` is said not to go back, so it must have been offered and left unticked. */
export const decideOnThePage = async (
  actor: Actor,
  name: PartName,
  forecast?: BackToForecast | null,
): Promise<void> => {
  const { account, part } = await thePartNow(name);
  const dialog = CustomerAccountPage.dialog(decideName(part));
  await actAsTheActor(
    actor,
    d`#actor decides on ${labelOf(name)} as proposed`,
    ...BeginToDecide(account, part),
    ...(forecast === null
      ? [
          Ensure.that(
            ReturnDecisionDialog.forecastCheckbox(dialog),
            isPresent(),
          ),
          Ensure.that(
            ReturnDecisionDialog.forecastCheckbox(dialog),
            not(isSelected()),
          ),
        ]
      : []),
    ...(forecast ? SendTheGoodsBackToForecast(dialog, forecast) : []),
    ...SubmitTheDecision(part),
  );
};

/** «{actor} تعیین تکلیف مرجوعی … را آغاز می کند» — the dialog is left open. */
export const beginToDecideOnThePage = async (
  actor: Actor,
  name: PartName,
): Promise<void> => {
  const { account, part } = await thePartNow(name);
  await actAsTheActor(
    actor,
    d`#actor begins to decide on ${labelOf(name)}`,
    ...BeginToDecide(account, part),
  );
  partBeingDecided = name;
};

/** «{actor} بتواند مرجوعی … را طبق پیشنهاد تعیین تکلیف کند», in the dialog left open. */
export const decideInTheOpenDialog = async (
  actor: Actor,
  name: PartName,
): Promise<void> => {
  const { part } = await thePartNow(name);
  await actAsTheActor(
    actor,
    d`#actor decides on ${labelOf(name)} in the open dialog`,
    ...SubmitTheDecision(part),
  );
};

/**
 * The dialog must close, the part's undo button go, and the account hold no decision on it: one Nosa
 * lost or moved leaves the page altogether, any other is there undecided.
 */
export const undoOnThePage = async (
  actor: Actor,
  name: PartName,
  reason: string,
): Promise<void> => {
  const { account, part } = await thePartNow(name);
  const undo = undoName(part);
  await actAsTheActor(
    actor,
    d`#actor undoes the decision on ${labelOf(name)}`,
    OpenTheCustomerAccount(nameOf(account), account.detailCode),
    ...OpenTheDialog(undo),
    Enter.theValue(reason).into(
      CustomerAccountPage.reasonField(CustomerAccountPage.dialog(undo)),
    ),
    ...SubmitTheDialog(undo),
    WaitUntil(CustomerAccountPage.button(undo), isGone()),
  );
  await readTheAccountFact(
    account.detailCode,
    Ensure.that(
      aboutTheAccount('the decisions in force on the part', ({ returns }) =>
        returns
          .filter((each) => each.reference === part.reference)
          .filter((each) => each.decision !== null)
          .map((each) => each.reference),
      ),
      equals<string[]>([]),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// The decision dialog left open

const inTheDecisionDialog = async (
  checks: (dialog: Answerable<PageElement>, part: ReturnPartView) => Activity[],
): Promise<void> => {
  if (!partBeingDecided) {
    throw new Error('Nobody began to decide on a return in this scenario.');
  }
  const { part } = await thePartNow(partBeingDecided);
  const dialog = CustomerAccountPage.dialog(decideName(part));
  await actorInTheSpotlight().attemptsTo(
    Ensure.that(dialog, isVisible()),
    ...checks(dialog, part),
  );
};

/** «کسر پیشنهادی به صورت زیر باشد» — in order; «کسر» is what each row's input holds. */
export const ensureTheProposedReductionIs = (
  expected: readonly Row[],
): Promise<void> => {
  const shownColumns = ['تعهد', 'سررسید', 'باقی‌مانده'];
  return inTheDecisionDialog((dialog) => [
    Ensure.that(
      TheRowsOf(
        'the proposed reduction',
        ReturnDecisionDialog.headers(dialog),
        ReturnDecisionDialog.rows(dialog),
        CustomerAccountPage.cells,
        shownColumns,
      ),
      equals(onTheColumns(expected, shownColumns)),
    ),
    ...expected.map((row) =>
      Ensure.that(
        Value.of(ReturnDecisionDialog.reductionField(dialog, row['تعهد'])).as(
          (value) => read(value).replace(/,/g, ''),
        ),
        equals(read(row['کسر']).replace(/,/g, '')),
      ),
    ),
  ]);
};

/** ASSUMPTION: the dialog writes the amount right after the words «به اعتبار مشتری». */
export const ensureTheCreditProposedIs = (amount: string): Promise<void> =>
  inTheDecisionDialog((dialog) => [
    Ensure.that(
      Text.of(dialog).as(
        (text) =>
          /به اعتبار مشتری(?: \(ریال\))? ?:? ?([\d,]+)/.exec(read(text))?.[1] ??
          '(not shown)',
      ),
      equals(read(amount)),
    ),
  ]);

export const ensureBackToForecastIsNotOffered = (): Promise<void> =>
  inTheDecisionDialog((dialog) => [
    Ensure.that(ReturnDecisionDialog.forecastCheckbox(dialog), isGone()),
    Ensure.that(ReturnDecisionDialog.forecastAmountField(dialog), isGone()),
  ]);

// ---------------------------------------------------------------------------------------------
// The pro-forma's and the invoice's pages

/** Where each page writes a return: beside its invoice, or anywhere on the invoice's own page. */
const PLACES: Partial<Record<FinancePage, () => Answerable<PageElement>>> = {
  proforma: () => ProformaSettlement.section(ProformaInvoices.sectionName),
  invoice: () => InvoicesPage.content(),
};

/** The invoice's number, then the sentence, then the status with nothing but separators between. */
export const EnsureTheReturnIsShownUnder = (
  invoice: string,
  sentence: string,
  status: string,
): Task => {
  const place = PLACES[theFinancePageOpened()];
  if (!place) {
    throw new Error('No page that shows a return under its invoice is open.');
  }
  const [number, said, state] = [invoice, sentence, status].map((text) =>
    escapedForARegExp(read(text)),
  );
  return Task.where(
    d`#actor ensures «${sentence}» is shown under invoice ${invoice}`,
    WaitUntil(
      Text.of(place()).as((text) =>
        new RegExp(`${number}.*${said}[\\s—–·:،()-]*${state}`).test(read(text)),
      ),
      isTrue(),
    ),
  );
};

/** «آن مرجوعی به حساب مشتری "…" برود», once its link is followed. */
export const EnsureTheReturnLeadsToTheAccountOf = (
  customerName: string,
): Task =>
  Task.where(
    d`#actor follows the return to the account of ${customerName}`,
    WaitUntil(returnLink(), isPresent()),
    Click.on(returnLink()),
    WaitUntil(
      CustomerAccountPage.heading(
        customerName,
        theDetailCodeInNosaOf(customerName),
      ),
      isVisible(),
    ),
  );

const theProformaOfTheInvoice = (invoice: string): string => {
  const proformas = theProformasOfTheInvoiceInNosa(invoice);
  if (proformas.length !== 1) {
    throw new Error(
      `Invoice ${invoice} was issued from ${proformas.length} pro-formas, not one.`,
    );
  }
  return proformas[0];
};

/** «تسویه‌های قسط 1 فاکتور "…" به صورت زیر باشد» — on its pro-forma's page, opened here. */
export const ensureTheSettlementsAre = (
  obligation: string,
  rows: readonly Row[],
): Promise<void> => {
  const { invoiceNumber } = obligationNamed(obligation);
  if (invoiceNumber === undefined) {
    throw new Error(`«${obligation}» names no invoice.`);
  }
  return actAsTheActor(
    actorInTheSpotlight(),
    d`#actor looks up what settled «${obligation}»`,
    OpenTheProforma(theProformaOfTheInvoice(invoiceNumber)),
    EnsureTheSettlementsShownAre(obligation, rows),
  );
};

// ---------------------------------------------------------------------------------------------
// Facts, over HTTP

const ensureOfThePart = (
  name: PartName,
  answer: (part: ReturnPartView) => Row,
  expected: Row,
): Promise<void> =>
  readTheAccountFact(
    theAccountHolding(name),
    Ensure.that(
      aboutTheAccount(d`what is recorded of ${labelOf(name)}`, (account) =>
        answer(findThePart(account, name)),
      ),
      equals(expected),
    ),
  );

export const ensureTheStatusIs = (
  name: PartName,
  status: string,
): Promise<void> =>
  ensureOfThePart(name, (part) => ({ status: STATUS_LABELS[part.status] }), {
    status,
  });

export const ensureThePartIs = (
  name: PartName,
  amount: string,
  status: string,
): Promise<void> =>
  ensureOfThePart(
    name,
    (part) => ({
      amount: rials(part.amount ?? 0),
      status: STATUS_LABELS[part.status],
    }),
    { amount: read(amount), status },
  );

export const ensureTheDecisionIs = (
  name: PartName,
  reduction: string,
  credit: string,
  status: string,
): Promise<void> =>
  ensureOfThePart(
    name,
    ({ decision, ...part }) => ({
      reduction: decision ? rials(decision.reduction) : 'undecided',
      credit: decision ? rials(decision.credit) : 'undecided',
      status: STATUS_LABELS[part.status],
    }),
    { reduction: read(reduction), credit: read(credit), status },
  );

type SettledObligation = ObligationView & { stillOwed: number | null };

const ensureOfTheObligations = async (
  proforma: string,
  description: string,
  answer: (active: readonly SettledObligation[]) => string,
  expected: string,
): Promise<void> => {
  const reference = await referenceOfTheProforma(proforma);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about(description, async (actor) =>
        answer(
          (
            await actor.answer(
              LastResponse.body<{ obligations: SettledObligation[] }>(),
            )
          ).obligations.filter(({ state }) => state === 'active'),
        ),
      ),
      equals(read(expected)),
    ),
  );
};

const sumOf = (amounts: readonly number[]): string =>
  rials(amounts.reduce((sum, amount) => sum + amount, 0));

/** «باقی‌مانده تعهدات فاکتور "…" "…" باشد» — of the firm ones its conversion made. */
export const ensureTheInvoiceStillOwes = (
  invoice: string,
  amount: string,
): Promise<void> =>
  ensureOfTheObligations(
    theProformaOfTheInvoice(invoice),
    `what the obligations of invoice ${invoice} still owe`,
    (active) => {
      const own = active.filter((each) => each.invoice?.number === invoice);
      // Obligations gone missing must not read as "owes nothing".
      return own.length === 0
        ? '(no obligation)'
        : sumOf(own.map(({ stillOwed }) => stillOwed ?? NaN));
    },
    amount,
  );

export const ensureTheActiveForecastsAddUpTo = (
  proforma: string,
  amount: string,
): Promise<void> =>
  ensureOfTheObligations(
    proforma,
    `the active forecasts of pro-forma ${proforma}`,
    (active) =>
      sumOf(
        active
          .filter(({ kind }) => kind === 'forecast')
          .map((forecast) => forecast.amount),
      ),
    amount,
  );

// ---------------------------------------------------------------------------------------------
// Refusals, in the words the scenarios quote

const REFUSALS: Record<string, { status: number; type: string }> = {
  'جمع کسر از تعهدات باید 14,000,000 ریال باشد.': {
    status: 400,
    type: 'return-reduction-mismatch',
  },
  'مبلغ پیش‌بینی باید بین 1 و مبلغ مرجوعی باشد.': {
    status: 400,
    type: 'return-forecast-amount-invalid',
  },
  'تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.': {
    status: 400,
    type: 'return-forecast-before-return',
  },
  'این اعتبار خرج شده است؛ ابتدا مصرف آن را برگردانید.': {
    status: 400,
    type: 'credit-already-spent',
  },
  'پیش‌بینی این مرجوعی در تبدیل فاکتور مصرف شده است؛ ابتدا آن تبدیل را برگردانید.':
    { status: 409, type: 'returned-forecast-converted' },
  'فاکتور این مرجوعی پیش از تاریخ شروع است و هنوز قابل تعیین تکلیف نیست.': {
    status: 400,
    type: 'return-before-start',
  },
};

export const RETURN_REFUSAL_SENTENCES = Object.keys(REFUSALS);

/** «پیغام خطای "…" نشان داده شود»: that problem, in those words. */
export const EnsureTheReturnRefusalSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the refusal says «${sentence}»`,
    EnsureProblemDetail(REFUSALS[sentence].status, REFUSALS[sentence].type),
    Ensure.that(
      LastResponse.body<ProblemDetailBody>().as((body) =>
        read(body.detail ?? ''),
      ),
      equals(read(sentence)),
    ),
  );
