import {
  Activity,
  Actor,
  actorCalled,
  Answerable,
  AnswersQuestions,
  Check,
  d,
  Interaction,
  notes,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  isGreaterThan,
  isPresent,
  isTrue,
  not,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import {
  Clear,
  Click,
  Enter,
  isVisible,
  PageElement,
  Text,
  Value,
} from '@serenity-js/web';
import {
  isoDateToJalaliDate,
  jalaliDateToIsoDate,
} from '../common/jalali-datetime';
import {
  behindTheScenesAsTheSystemAdmin,
  performAsAnObserverOtherThanTheActor,
  readAsTheSystemAdmin,
} from '../common/observer';
import { withLatinDigits } from '../common/persian-digits';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
} from '../common/personas';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { WaitUntil } from '../common/polling';
import { keepingTheSpotlight } from '../common/spotlight';
import { theLastVersionedWriteWasOn } from '../common/stale-write-context';
import { taskDependingOn } from '../common/task-depending-on';
import { ProformaInvoices, ProformaSettlement } from '../ui/proforma-page';
import {
  noteTheObligationsBeforeTheAttempt,
  theObligationsNotedFor,
} from './obligation-baseline';
import { asTheGherkinWritesIt } from './proforma-list';
import {
  detailPath,
  OpenTheProforma,
  referenceOfTheProforma,
  rememberThatProforma,
} from './proforma-status';
import {
  EnsureTheDialogClosed,
  ObligationView,
  obligationAsWritten,
  onTheColumns,
  rials,
  TheTableRows,
  WaitForTheDialogToBeAnswered,
} from './settlement-terms';

/**
 * Domain layer for invoice-conversion.feature (finance area 3, issue #174; design
 * `docs/superpowers/specs/2026-12-21-finance-invoice-conversion-design.md` §5, HTTP and markup
 * contract pinned in `docs/superpowers/plans/2026-12-21-finance-invoice-conversion.md`).
 *
 * Doors: preconditions over HTTP (the proposal read, then `POST …/conversion` with its rows,
 * `expectedVersion` and `expectedInvoiceAmount`, 204 required; `POST …/conversion-undo`), «تلاش …»
 * attempts over HTTP as the actor (a 4xx required; «پیغام خطای …» judges which), facts about the
 * record over HTTP read by an observer other than the actor, and the plain «… تبدیل می کند /
 * برمی گرداند / پیشنهاد … را مشاهده می کند» through the pro-forma page's «فاکتورها» section and its
 * two dialogs, whose read-backs read the page.
 */

// ---------------------------------------------------------------------------------------------
// What the system answers

interface ProformaInvoiceView {
  reference: string;
  number: string | null;
  date: string | null;
  amountForProforma: number | null;
  totalAmount: number | null;
  linked: boolean;
  status: 'converted' | 'not-converted';
  canConvert: boolean;
  canUndo: boolean;
}

interface InvoiceDetail {
  version: number;
  invoices: ProformaInvoiceView[];
  obligations: ObligationView[];
}

interface FirmProposal {
  termPosition: number;
  termTitle: string;
  amount: number;
  dueDate: string;
  methods: string[];
}

interface ShrinkProposal {
  obligationId: string;
  termTitle: string;
  currentAmount: number;
  shrink: number;
  remainingAmount: number;
  remainderDueDate: string;
}

interface ConversionProposal {
  invoice: {
    reference: string;
    number: string;
    date: string;
    amountForProforma: number;
    totalAmount: number;
  };
  prepaymentShare: number;
  prepaymentShareLeft: number;
  convertible: number;
  firm: FirmProposal[];
  shrinks: ShrinkProposal[];
  shrinkTotal: number;
  surplus: number;
  version: number;
}

interface ConversionBody {
  expectedVersion: number;
  expectedInvoiceAmount: number;
  reason?: string;
  firm: { termPosition: number; amount: number; dueDate: string }[];
  shrinks: { obligationId: string; shrink: number; remainderDueDate: string }[];
}

// ---------------------------------------------------------------------------------------------
// Values — the Gherkin's wording

const STATUS_LABELS: Record<ProformaInvoiceView['status'], string> = {
  converted: 'تبدیل‌شده',
  'not-converted': 'تبدیل‌نشده',
};

const read = (text: string): string =>
  asTheGherkinWritesIt(withLatinDigits(text));

/** A whole-Rial amount as a person types or the page renders it, to a number. */
const amountIn = (text: string): number =>
  Number(withLatinDigits(text).replace(/[^\d]/g, ''));

/** A firm row the user changes — «عنوان», «مبلغ», «سررسید». */
export interface FirmChange {
  title: string;
  amount: number;
  /** Jalali. */
  dueDate: string;
}

/** A forecast row the user changes — «عنوان», «کاهش», «تاریخ مانده». */
export interface ShrinkChange {
  title: string;
  shrink: number;
  /** Jalali. */
  remainderDate: string;
}

export const firmChangeFromGherkin = (
  row: Record<string, string>,
): FirmChange => ({
  title: row['عنوان'].trim(),
  amount: amountIn(row['مبلغ']),
  dueDate: read(row['سررسید']),
});

export const shrinkChangeFromGherkin = (
  row: Record<string, string>,
): ShrinkChange => ({
  title: row['عنوان'].trim(),
  shrink: amountIn(row['کاهش']),
  remainderDate: read(row['تاریخ مانده']),
});

/** What the user changes in the proposal; nothing for «طبق پیشنهاد». */
export interface ConversionChanges {
  firm?: readonly FirmChange[];
  shrinks?: readonly ShrinkChange[];
  /** An empty reason is no reason: it is not sent. */
  reason?: string;
}

/** The Invoice and pro-forma «آن» names in «{persona} آن را … تبدیل کرده باشد». */
let thatInvoice: { invoiceNumber: string; proformaNumber: string } | undefined;

export const forgetThatInvoice = (): void => {
  thatInvoice = undefined;
};

const rememberThatInvoice = (
  invoiceNumber: string,
  proformaNumber: string,
): void => {
  thatInvoice = { invoiceNumber, proformaNumber };
  rememberThatProforma(proformaNumber);
};

export const theInvoiceThatWasNamed = (): {
  invoiceNumber: string;
  proformaNumber: string;
} => {
  if (!thatInvoice) {
    throw new Error(
      '«آن» names no invoice: no earlier step of this scenario named one.',
    );
  }
  return thatInvoice;
};

// ---------------------------------------------------------------------------------------------
// Paths, references, bodies

const invoicePath = (proformaReference: string, invoiceReference: string) =>
  `${detailPath(proformaReference)}/invoices/${encodeURIComponent(invoiceReference)}`;

const proposalPath = (proformaReference: string, invoiceReference: string) =>
  `${invoicePath(proformaReference, invoiceReference)}/conversion-proposal`;

const conversionPath = (proformaReference: string, invoiceReference: string) =>
  `${invoicePath(proformaReference, invoiceReference)}/conversion`;

const undoPath = (proformaReference: string, invoiceReference: string) =>
  `${invoicePath(proformaReference, invoiceReference)}/conversion-undo`;

interface InvoiceInCablan {
  proformaReference: string;
  invoiceReference: string;
  detail: InvoiceDetail;
  invoice: ProformaInvoiceView;
}

/**
 * The pro-forma's and the invoice's references (opaque — looked up, never built): the invoice is the
 * one of that number in the pro-forma's «فاکتورها», read behind the scenes.
 */
const theInvoiceInCablan = async (
  invoiceNumber: string,
  proformaNumber: string,
): Promise<InvoiceInCablan> => {
  const proformaReference = await referenceOfTheProforma(proformaNumber);
  const detail = await readAsTheSystemAdmin<InvoiceDetail>(
    detailPath(proformaReference),
  );
  const invoice = detail.invoices.find(
    (candidate) => candidate.number === invoiceNumber,
  );
  if (!invoice) {
    throw new Error(
      `Pro-forma ${proformaNumber} lists no invoice ${invoiceNumber} ` +
        `(it lists: ${detail.invoices.map((item) => item.number).join(', ') || 'none'}).`,
    );
  }
  return {
    proformaReference,
    invoiceReference: invoice.reference,
    detail,
    invoice,
  };
};

const sameTitle = (a: string, b: string) => read(a) === read(b);

const reasonPart = (reason?: string): { reason?: string } =>
  reason === undefined || reason.trim() === '' ? {} : { reason };

/** The proposal's rows, with what the user changed; the proposal's version and invoice amount. */
const bodyFromTheProposal = (
  proposal: ConversionProposal,
  changes: ConversionChanges = {},
): ConversionBody => {
  for (const change of changes.firm ?? []) {
    if (!proposal.firm.some((row) => sameTitle(row.termTitle, change.title))) {
      throw new Error(`The proposal has no firm row «${change.title}».`);
    }
  }
  for (const change of changes.shrinks ?? []) {
    if (
      !proposal.shrinks.some((row) => sameTitle(row.termTitle, change.title))
    ) {
      throw new Error(`The proposal has no forecast row «${change.title}».`);
    }
  }
  return {
    expectedVersion: proposal.version,
    expectedInvoiceAmount: proposal.invoice.amountForProforma,
    ...reasonPart(changes.reason),
    firm: proposal.firm.map((row) => {
      const change = changes.firm?.find((candidate) =>
        sameTitle(row.termTitle, candidate.title),
      );
      return {
        termPosition: row.termPosition,
        amount: change ? change.amount : row.amount,
        dueDate: change ? jalaliDateToIsoDate(change.dueDate) : row.dueDate,
      };
    }),
    shrinks: proposal.shrinks.map((row) => {
      const change = changes.shrinks?.find((candidate) =>
        sameTitle(row.termTitle, candidate.title),
      );
      return {
        obligationId: row.obligationId,
        shrink: change ? change.shrink : row.shrink,
        remainderDueDate: change
          ? jalaliDateToIsoDate(change.remainderDate)
          : row.remainderDueDate,
      };
    }),
  };
};

/**
 * A body for an attempt whose proposal is itself refused (not approved, terms incomplete, amounts
 * mismatched, already converted): the record's version and the invoice's amount now, no rows. The
 * contract's checks 4–8 come before body validation, so they still answer.
 */
const bodyWithoutAProposal = (
  found: InvoiceInCablan,
  changes: ConversionChanges,
): ConversionBody => {
  if (changes.firm?.length || changes.shrinks?.length) {
    throw new Error(
      `The proposal for invoice ${found.invoice.number} is refused, so there are no rows to change.`,
    );
  }
  return {
    expectedVersion: found.detail.version,
    expectedInvoiceAmount: found.invoice.amountForProforma ?? 0,
    ...reasonPart(changes.reason),
    firm: [],
    shrinks: [],
  };
};

/** The proposal as the system offers it now, read behind the scenes; `undefined` when refused. */
const theProposalIfOffered = (
  proformaReference: string,
  invoiceReference: string,
): Promise<ConversionProposal | undefined> =>
  behindTheScenesAsTheSystemAdmin(async (admin) => {
    await admin.attemptsTo(
      Send.a(GetRequest.to(proposalPath(proformaReference, invoiceReference))),
    );
    if ((await admin.answer(LastResponse.status())) !== 200) {
      return undefined;
    }
    return admin.answer(LastResponse.body<ConversionProposal>());
  });

// ---------------------------------------------------------------------------------------------
// What a persona saw (the concurrency rules' «… پیشنهاد … را دیده باشند»)

interface SeenProposalNotes {
  seenProposal: {
    proformaReference: string;
    invoiceReference: string;
    proposal: ConversionProposal;
  };
}

const theProposalTheActorSaw = async (
  actor: Actor,
  proformaReference: string,
  invoiceReference: string,
): Promise<ConversionProposal | undefined> => {
  if (!(await actor.answer(notes<SeenProposalNotes>().has('seenProposal')))) {
    return undefined;
  }
  const seen = await actor.answer(
    notes<SeenProposalNotes>().get('seenProposal'),
  );
  return seen.proformaReference === proformaReference &&
    seen.invoiceReference === invoiceReference
    ? seen.proposal
    : undefined;
};

/** A noted proposal is spent once a conversion that used it has been sent. */
const ForgetTheProposalSeen = (): Interaction =>
  Interaction.where('#actor forgets the proposal they saw', async (actor) => {
    if (await actor.answer(notes<SeenProposalNotes>().has('seenProposal'))) {
      await actor.answer(notes<SeenProposalNotes>().delete('seenProposal'));
    }
  });

const SendTheConversion = (
  found: Pick<InvoiceInCablan, 'proformaReference' | 'invoiceReference'>,
  body: ConversionBody,
): Activity =>
  Send.a(
    PostRequest.to(
      conversionPath(found.proformaReference, found.invoiceReference),
    ).with(body),
  );

/**
 * «{persona} و {persona} هر دو / {persona} پیشنهاد تبدیل فاکتور … پیش‌فاکتور … را دیده باشند / باشد»
 * — each reads the proposal as themselves (200) and notes it: its rows, `version` and invoice amount
 * go into their next conversion.
 */
export const seeTheProposalAsAPrecondition = async (
  personaNames: readonly string[],
  invoiceNumber: string,
  proformaNumber: string,
): Promise<void> => {
  rememberThatInvoice(invoiceNumber, proformaNumber);
  const found = await theInvoiceInCablan(invoiceNumber, proformaNumber);
  for (const personaName of personaNames) {
    await keepingTheSpotlight(() =>
      actorCalled(personaName).attemptsTo(
        LogInAsPersona(personaName),
        Send.a(
          GetRequest.to(
            proposalPath(found.proformaReference, found.invoiceReference),
          ),
        ),
        Ensure.that(LastResponse.status(), equals(200)),
        notes<SeenProposalNotes>().set(
          'seenProposal',
          Question.about('the conversion proposal seen', async (actor) => ({
            proformaReference: found.proformaReference,
            invoiceReference: found.invoiceReference,
            proposal: await actor.answer(
              LastResponse.body<ConversionProposal>(),
            ),
          })),
        ),
      ),
    );
  }
};

// ---------------------------------------------------------------------------------------------
// Preconditions — over the API

/**
 * «فاکتور … پیش‌فاکتور … طبق پیشنهاد به تعهد قطعی تبدیل شده باشد», «{persona} … تبدیل کرده باشد»,
 * «{persona} آن را … تبدیل کرده باشد» — as the persona (یاشار where the Gherkin names nobody),
 * logged in afresh: the proposal they noted seeing, else the one read now (200), sent back as it is
 * with its `version` and invoice amount; 204 required.
 */
export const convertAsAPrecondition = async (
  personaName: string,
  invoiceNumber: string,
  proformaNumber: string,
): Promise<void> => {
  rememberThatInvoice(invoiceNumber, proformaNumber);
  const found = await theInvoiceInCablan(invoiceNumber, proformaNumber);
  await keepingTheSpotlight(async () => {
    const persona = actorCalled(personaName);
    const seen = await theProposalTheActorSaw(
      persona,
      found.proformaReference,
      found.invoiceReference,
    );
    await persona.attemptsTo(
      LogInAsPersona(personaName),
      ...(seen
        ? [SendTheConversion(found, bodyFromTheProposal(seen))]
        : [
            Send.a(
              GetRequest.to(
                proposalPath(found.proformaReference, found.invoiceReference),
              ),
            ),
            Ensure.that(LastResponse.status(), equals(200)),
            taskDependingOn(
              `#actor converts invoice ${invoiceNumber} of pro-forma ${proformaNumber} as proposed`,
              LastResponse.body<ConversionProposal>(),
              (proposal) => [
                SendTheConversion(found, bodyFromTheProposal(proposal)),
              ],
            ),
          ]),
      ForgetTheProposalSeen(),
      Ensure.that(LastResponse.status(), equals(204)),
    );
  });
};

/** «{persona} تبدیل فاکتور … پیش‌فاکتور … را با دلیل … برگردانده باشد» — 204 required. */
export const undoAsAPrecondition = async (
  personaName: string,
  invoiceNumber: string,
  proformaNumber: string,
  reason: string,
): Promise<void> => {
  rememberThatInvoice(invoiceNumber, proformaNumber);
  const found = await theInvoiceInCablan(invoiceNumber, proformaNumber);
  await keepingTheSpotlight(() =>
    actorCalled(personaName).attemptsTo(
      LogInAsPersona(personaName),
      Send.a(GetRequest.to(detailPath(found.proformaReference))),
      Ensure.that(LastResponse.status(), equals(200)),
      taskDependingOn(
        `#actor undoes the conversion of invoice ${invoiceNumber}`,
        LastResponse.body<InvoiceDetail>().version,
        (version) => [
          Send.a(
            PostRequest.to(
              undoPath(found.proformaReference, found.invoiceReference),
            ).with({ expectedVersion: version, reason }),
          ),
          Ensure.that(LastResponse.status(), equals(204)),
        ],
      ),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// «تلاش …» — over the API as the actor

/**
 * «{actor} تلاش می کند فاکتور … پیش‌فاکتور … را طبق پیشنهاد / با دلیل … و … زیر تبدیل کند» — the
 * conversion sent as the actor, logged in afresh, built from the proposal they noted seeing (spent
 * once sent), else the one offered now (read behind the scenes, since a role without access may not
 * read it) with the Gherkin's changes, else — the proposal itself refused — the record's version and
 * the invoice's amount with no rows. The pro-forma's obligations are noted first. A refusal is
 * required; which one, the following «پیغام خطای …» judges.
 */
export const attemptToConvert = async (
  actor: Actor,
  invoiceNumber: string,
  proformaNumber: string,
  changes: ConversionChanges = {},
): Promise<void> => {
  const found = await theInvoiceInCablan(invoiceNumber, proformaNumber);
  await noteTheObligationsBeforeTheAttempt(found.proformaReference);
  theLastVersionedWriteWasOn('proforma');
  const seen = await theProposalTheActorSaw(
    actor,
    found.proformaReference,
    found.invoiceReference,
  );
  const proposal =
    seen ??
    (await theProposalIfOffered(
      found.proformaReference,
      found.invoiceReference,
    ));
  const body = proposal
    ? bodyFromTheProposal(proposal, changes)
    : bodyWithoutAProposal(found, changes);
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    SendTheConversion(found, body),
    ForgetTheProposalSeen(),
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );
  actorCalled(actor.name);
};

/**
 * «{actor} تلاش می کند تبدیل فاکتور … پیش‌فاکتور … را با دلیل … برگرداند» — the undo sent as the
 * actor with the record's current version; an empty reason is not sent. A refusal is required.
 */
export const attemptToUndo = async (
  actor: Actor,
  invoiceNumber: string,
  proformaNumber: string,
  reason: string,
): Promise<void> => {
  const found = await theInvoiceInCablan(invoiceNumber, proformaNumber);
  await noteTheObligationsBeforeTheAttempt(found.proformaReference);
  theLastVersionedWriteWasOn('proforma');
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    Send.a(
      PostRequest.to(
        undoPath(found.proformaReference, found.invoiceReference),
      ).with({ expectedVersion: found.detail.version, ...reasonPart(reason) }),
    ),
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );
  actorCalled(actor.name);
};

// ---------------------------------------------------------------------------------------------
// Facts — over HTTP, read by an observer other than the actor

const TheDetailRead = (): QuestionAdapter<InvoiceDetail> =>
  LastResponse.body<InvoiceDetail>();

const aboutTheDetail = <T>(
  description: string,
  answer: (detail: InvoiceDetail) => T,
): QuestionAdapter<T> =>
  Question.about(description, async (actor) =>
    answer(await actor.answer(TheDetailRead())),
  );

const readTheFact = async (
  proformaNumber: string,
  ...checks: Activity[]
): Promise<void> => {
  const reference = await referenceOfTheProforma(proformaNumber);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    ...checks,
  );
};

/** One invoice of the pro-forma as the Gherkin (and the page) writes it. */
const invoiceAsWritten = (
  invoice: ProformaInvoiceView,
): Record<string, string> => ({
  شماره: invoice.number ?? `${invoice.reference} (در نوسا یافت نشد)`,
  تاریخ: invoice.date === null ? '-' : isoDateToJalaliDate(invoice.date),
  'مبلغ برای این پیش‌فاکتور':
    invoice.amountForProforma === null ? '-' : rials(invoice.amountForProforma),
  'مبلغ کل فاکتور':
    invoice.totalAmount === null ? '-' : rials(invoice.totalAmount),
  وضعیت: STATUS_LABELS[invoice.status] ?? invoice.status,
});

const statusOfTheInvoice = (invoiceNumber: string) =>
  aboutTheDetail(d`the status of invoice ${invoiceNumber}`, (detail) => {
    const invoice = detail.invoices.find(
      (candidate) => candidate.number === invoiceNumber,
    );
    return invoice ? read(STATUS_LABELS[invoice.status]) : '(فاکتور نیست)';
  });

/**
 * «فاکتور … در پیش‌فاکتور … (همچنان) "تبدیل‌شده" / "تبدیل‌نشده" باشد», and the precondition
 * «فاکتور … در پیش‌فاکتور … تبدیل نشده باشد» — checked, not arranged.
 */
export const ensureTheInvoiceStatusIs = (
  invoiceNumber: string,
  proformaNumber: string,
  statusLabel: string,
): Promise<void> =>
  readTheFact(
    proformaNumber,
    Ensure.that(statusOfTheInvoice(invoiceNumber), equals(read(statusLabel))),
  );

/** «فاکتورهای پیش‌فاکتور … به صورت زیر باشد» — exactly these invoices, in the system's order. */
export const ensureTheInvoicesAre = (
  proformaNumber: string,
  expected: readonly Record<string, string>[],
): Promise<void> => {
  const columns = Object.keys(expected[0] ?? {});
  return readTheFact(
    proformaNumber,
    Ensure.that(
      aboutTheDetail("the pro-forma's invoices", (detail) =>
        onTheColumns(detail.invoices.map(invoiceAsWritten), columns),
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

const firmFromTheInvoice = (
  detail: InvoiceDetail,
  invoiceNumber: string,
): ObligationView[] =>
  detail.obligations.filter(
    (obligation) =>
      obligation.kind === 'firm' &&
      obligation.invoice?.number === invoiceNumber,
  );

/**
 * «تعهدات قطعی فاکتور … در پیش‌فاکتور … به صورت زیر باشد» — exactly the active firm obligations
 * that invoice gave the pro-forma, in the system's order, on the columns named.
 */
export const ensureTheFirmObligationsOfTheInvoiceAre = (
  invoiceNumber: string,
  proformaNumber: string,
  expected: readonly Record<string, string>[],
): Promise<void> => {
  const columns = Object.keys(expected[0] ?? {});
  return readTheFact(
    proformaNumber,
    Ensure.that(
      aboutTheDetail(
        d`the active firm obligations of invoice ${invoiceNumber}`,
        (detail) =>
          onTheColumns(
            firmFromTheInvoice(detail, invoiceNumber)
              .filter((obligation) => obligation.state === 'active')
              .map(obligationAsWritten),
            columns,
          ),
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/**
 * «تعهدات قطعی فاکتور … "خارج از محاسبه — برگشت تبدیل" باشند» — the pro-forma «آن» (the last one
 * named) has firm obligations from that invoice, and every one of them reads so.
 */
export const ensureEveryFirmObligationOfTheInvoiceReads = (
  invoiceNumber: string,
  proformaNumber: string,
  stateLabel: string,
): Promise<void> =>
  readTheFact(
    proformaNumber,
    Ensure.that(
      aboutTheDetail(
        d`the state of invoice ${invoiceNumber}'s firm obligations`,
        (detail) => {
          const states = firmFromTheInvoice(detail, invoiceNumber).map(
            (obligation) => read(obligationAsWritten(obligation)['وضعیت']),
          );
          return states.length === 0
            ? '(تعهد قطعی ای از این فاکتور نیست)'
            : [...new Set(states)].join(' | ');
        },
      ),
      equals(read(stateLabel)),
    ),
  );

/** «پیش‌فاکتور … فقط N تعهد قطعی از فاکتور … داشته باشد» — every state counted. */
export const ensureTheNumberOfFirmObligationsOfTheInvoiceIs = (
  proformaNumber: string,
  count: number,
  invoiceNumber: string,
): Promise<void> =>
  readTheFact(
    proformaNumber,
    Ensure.that(
      aboutTheDetail(
        d`how many firm obligations invoice ${invoiceNumber} gave`,
        (detail) => firmFromTheInvoice(detail, invoiceNumber).length,
      ),
      equals(count),
    ),
  );

/** «تعهدات پیش‌فاکتور … تغییری نکرده باشد» — exactly what the «تلاش …» noted before it was made. */
export const ensureTheObligationsHaveNotChanged = async (
  proformaNumber: string,
): Promise<void> => {
  const reference = await referenceOfTheProforma(proformaNumber);
  const before = theObligationsNotedFor(reference);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      aboutTheDetail(
        "the pro-forma's obligations",
        (detail) => detail.obligations,
      ),
      equals(before as ObligationView[]),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// The browser door

const INVOICES = ProformaInvoices.sectionName;

/** The status the page's «فاکتورها» table shows for the invoice. */
const TheInvoiceStatusShown = (invoiceNumber: string) =>
  Question.about(
    d`the status shown for invoice ${invoiceNumber}`,
    async (actor) =>
      (await actor.answer(TheTableRows(INVOICES, ['شماره', 'وضعیت'])))
        .filter((row) => row['شماره'] === invoiceNumber)
        .map((row) => row['وضعیت']),
  );

const WaitForThePageToShowTheInvoiceAs = (
  invoiceNumber: string,
  status: ProformaInvoiceView['status'],
): Activity =>
  WaitUntil(
    TheInvoiceStatusShown(invoiceNumber),
    equals([read(STATUS_LABELS[status])]),
  );

/** One fact of the conversion dialog's `<dl>`; `undefined` when it isn't shown. */
const TheConversionFact = (
  invoiceNumber: string,
  term: string,
): QuestionAdapter<string | undefined> =>
  Question.about(d`the conversion dialog's «${term}»`, async (actor) => {
    const terms = (
      await actor.answer(
        Text.ofAll(ProformaInvoices.conversionFactTerms(invoiceNumber)),
      )
    ).map(asTheGherkinWritesIt);
    const values = (
      await actor.answer(
        Text.ofAll(ProformaInvoices.conversionFactValues(invoiceNumber)),
      )
    ).map(asTheGherkinWritesIt);
    const index = terms.indexOf(read(term));
    return index < 0 ? undefined : values[index];
  });

const CONVERTIBLE = 'مبلغ قابل تبدیل (ریال)';
const PREPAYMENT_SHARE = 'سهم پیش‌پرداخت (ریال)';
const PREPAYMENT_SHARE_LEFT = 'مانده سهم پیش‌پرداخت پیش از این فاکتور (ریال)';

/** The dialog holds its proposal once it states the convertible amount and a firm row is drawn. */
const TheProposalIsShown = (invoiceNumber: string) =>
  Question.about(
    d`whether the proposal for ${invoiceNumber} is shown`,
    async (actor) => {
      const convertible = await actor.answer(
        TheConversionFact(invoiceNumber, CONVERTIBLE),
      );
      return convertible !== undefined && convertible !== '';
    },
  );

/**
 * The «تبدیل فاکتور <number> به تعهد قطعی» dialog, opened from the invoice's row on the pro-forma's
 * page, waited for until it holds the proposal.
 */
const OpenTheConversionDialog = (
  invoiceNumber: string,
  proformaNumber: string,
): Activity[] => [
  OpenTheProforma(proformaNumber),
  WaitUntil(ProformaInvoices.convertButton(invoiceNumber), isPresent()),
  Click.on(ProformaInvoices.convertButton(invoiceNumber)),
  WaitUntil(ProformaInvoices.conversionDialog(invoiceNumber), isVisible()),
  WaitUntil(TheProposalIsShown(invoiceNumber), isTrue()),
];

const ReplaceTheValue = (
  field: Answerable<PageElement>,
  value: string,
): Activity[] => [Clear.theValueOf(field), Enter.theValue(value).into(field)];

/** A Jalali date field set to the date unless it already shows it. */
const SetTheDate = (
  field: ReturnType<typeof ProformaInvoices.firmDueDateField>,
  jalaliDate: string,
): Activity =>
  Check.whether(
    Value.of(field.dateInput()).as(asTheGherkinWritesIt),
    not(equals(jalaliDate)),
  ).andIfSo(PickJalaliDateTime.dateOf(jalaliDate).in(field));

const ChangeTheFirmRow = (
  invoiceNumber: string,
  change: FirmChange,
): Activity[] => {
  const row = ProformaInvoices.firmRow(invoiceNumber, change.title);
  return [
    WaitUntil(row, isPresent()),
    ...ReplaceTheValue(
      ProformaInvoices.firmAmountField(row),
      String(change.amount),
    ),
    SetTheDate(ProformaInvoices.firmDueDateField(row), change.dueDate),
  ];
};

const ChangeTheShrinkRow = (
  invoiceNumber: string,
  change: ShrinkChange,
): Activity[] => {
  const row = ProformaInvoices.shrinkRow(invoiceNumber, change.title);
  return [
    WaitUntil(row, isPresent()),
    ...ReplaceTheValue(
      ProformaInvoices.shrinkField(row),
      String(change.shrink),
    ),
    SetTheDate(ProformaInvoices.remainderDateField(row), change.remainderDate),
  ];
};

/**
 * «{actor} فاکتور … پیش‌فاکتور … را طبق پیشنهاد / با دلیل … و … زیر تبدیل می کند» — the conversion
 * dialog, the rows the Gherkin names changed, the reason written, «تبدیل»; the dialog must close and
 * the page's «فاکتورها» show the invoice «تبدیل‌شده».
 */
export const convertOnThePage = async (
  actor: Actor,
  invoiceNumber: string,
  proformaNumber: string,
  changes: ConversionChanges = {},
): Promise<void> => {
  const dialog = () => ProformaInvoices.conversionDialog(invoiceNumber);
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    Task.where(
      d`#actor converts invoice ${invoiceNumber} of pro-forma ${proformaNumber} on its page`,
      ...OpenTheConversionDialog(invoiceNumber, proformaNumber),
      ...(changes.firm ?? []).flatMap((change) =>
        ChangeTheFirmRow(invoiceNumber, change),
      ),
      ...(changes.shrinks ?? []).flatMap((change) =>
        ChangeTheShrinkRow(invoiceNumber, change),
      ),
      ...(changes.reason === undefined || changes.reason.trim() === ''
        ? []
        : [
            Enter.theValue(changes.reason).into(
              ProformaSettlement.reasonFieldOf(dialog()),
            ),
          ]),
      Click.on(ProformaInvoices.convertSubmitButton(invoiceNumber)),
      WaitForTheDialogToBeAnswered(dialog, 'conversion dialog'),
      EnsureTheDialogClosed(dialog, 'conversion dialog'),
      WaitForThePageToShowTheInvoiceAs(invoiceNumber, 'converted'),
    ),
  );
  actorCalled(actor.name);
};

/**
 * «{actor} پیشنهاد تبدیل فاکتور … پیش‌فاکتور … را مشاهده می کند» — the conversion dialog, opened and
 * left open for the `Then`s to read.
 */
export const viewTheProposalOnThePage = async (
  actor: Actor,
  invoiceNumber: string,
  proformaNumber: string,
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    Task.where(
      d`#actor views the conversion proposal of invoice ${invoiceNumber}`,
      ...OpenTheConversionDialog(invoiceNumber, proformaNumber),
    ),
  );
  actorCalled(actor.name);
  rememberThatInvoice(invoiceNumber, proformaNumber);
};

/**
 * «{actor} تبدیل فاکتور … پیش‌فاکتور … را با دلیل … برمی گرداند» — the row's «برگشت تبدیل فاکتور
 * <number>», the reason, «ثبت»; the dialog must close and the page show the invoice «تبدیل‌نشده».
 */
export const undoOnThePage = async (
  actor: Actor,
  invoiceNumber: string,
  proformaNumber: string,
  reason: string,
): Promise<void> => {
  const dialog = () => ProformaInvoices.undoDialog(invoiceNumber);
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    Task.where(
      d`#actor undoes the conversion of invoice ${invoiceNumber} on pro-forma ${proformaNumber}'s page`,
      OpenTheProforma(proformaNumber),
      WaitUntil(ProformaInvoices.undoButton(invoiceNumber), isPresent()),
      Click.on(ProformaInvoices.undoButton(invoiceNumber)),
      WaitUntil(dialog(), isVisible()),
      Enter.theValue(reason).into(ProformaSettlement.reasonFieldOf(dialog())),
      Click.on(ProformaInvoices.undoSubmitButton(invoiceNumber)),
      WaitForTheDialogToBeAnswered(dialog, 'undo dialog'),
      EnsureTheDialogClosed(dialog, 'undo dialog'),
      WaitForThePageToShowTheInvoiceAs(invoiceNumber, 'not-converted'),
    ),
  );
  actorCalled(actor.name);
};

/** «فاکتورهای آن به صورت زیر باشد» — the page's «فاکتورها» table, exactly, on the columns named. */
export const EnsureTheInvoicesShownAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} invoices`,
    WaitUntil(ProformaSettlement.table(INVOICES), isPresent()),
    Ensure.that(
      TheTableRows(INVOICES, columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/**
 * «سهم پیش‌پرداخت آن "S" (با مانده سهم پیش‌پرداخت "L") باشد» — the open conversion dialog's
 * «سهم پیش‌پرداخت (ریال)» and «مانده سهم پیش‌پرداخت پیش از این فاکتور (ریال)».
 */
export const EnsureThePrepaymentShareShownIs = (
  share: string,
  shareLeft?: string,
): Task => {
  const { invoiceNumber } = theInvoiceThatWasNamed();
  return Task.where(
    d`#actor ensures the proposal's prepayment share is ${share}`,
    Ensure.that(
      TheConversionFact(invoiceNumber, PREPAYMENT_SHARE),
      equals<string | undefined>(read(share)),
    ),
    ...(shareLeft === undefined
      ? []
      : [
          Ensure.that(
            TheConversionFact(invoiceNumber, PREPAYMENT_SHARE_LEFT),
            equals<string | undefined>(read(shareLeft)),
          ),
        ]),
  );
};

/** The methods a firm row shows as text, by label, in the contract's order. */
const METHOD_LABELS = ['نقد/واریز', 'چک', 'اعتبار حساب مشتری', 'تسویه کالایی'];

/** A row's title: its `<legend>` without the row kind before it. */
const titleOf = async (
  actor: AnswersQuestions,
  row: PageElement,
  kind: string,
): Promise<string> =>
  read(await actor.answer(Text.of(ProformaInvoices.rowLegend().of(row))))
    .replace(new RegExp(`^${read(kind)}\\s*`), '')
    .trim();

/**
 * The firm rows of the open conversion dialog as the Gherkin writes them: «عنوان» from the row's
 * name, «مبلغ» and «سررسید» from its fields, «روش پرداخت» the method labels its text holds.
 */
const TheFirmRowsShown = (invoiceNumber: string) =>
  Question.about('the firm rows the conversion dialog shows', async (actor) => {
    const shown: Record<string, string>[] = [];
    for (const row of await actor.answer(
      ProformaInvoices.firmRows(invoiceNumber),
    )) {
      const text = read(await actor.answer(Text.of(row)));
      shown.push({
        عنوان: await titleOf(actor, row, 'تعهد قطعی'),
        مبلغ: rials(
          amountIn(
            await actor.answer(Value.of(ProformaInvoices.firmAmountField(row))),
          ),
        ),
        سررسید: read(
          await actor.answer(
            Value.of(ProformaInvoices.firmDueDateField(row).dateInput()),
          ),
        ),
        'روش پرداخت': METHOD_LABELS.filter((label) =>
          text.includes(read(label)),
        ).join('، '),
      });
    }
    return shown;
  });

/** «… "مبلغ فعلی" 28,000,000 …» — the amount written after a label in a row's text. */
const amountAfter = (text: string, label: string): string => {
  const found = new RegExp(`${read(label)}\\s*:?\\s*([\\d,]+)`).exec(text);
  return found ? rials(amountIn(found[1])) : '(نیست)';
};

/**
 * The forecast rows of the open conversion dialog as the Gherkin writes them: «عنوان» from the
 * row's name, «مبلغ فعلی» and «مبلغ پس از کاهش» from its text, «تاریخ» from «تاریخ مانده».
 */
const TheShrinkRowsShown = (invoiceNumber: string) =>
  Question.about(
    'the forecast rows the conversion dialog shows',
    async (actor) => {
      const shown: Record<string, string>[] = [];
      for (const row of await actor.answer(
        ProformaInvoices.shrinkRows(invoiceNumber),
      )) {
        const text = read(await actor.answer(Text.of(row)));
        shown.push({
          عنوان: await titleOf(actor, row, 'کاهش پیش‌بینی'),
          'مبلغ فعلی': amountAfter(text, 'مبلغ فعلی'),
          'مبلغ پس از کاهش': amountAfter(text, 'مبلغ پس از کاهش'),
          تاریخ: read(
            await actor.answer(
              Value.of(ProformaInvoices.remainderDateField(row).dateInput()),
            ),
          ),
        });
      }
      return shown;
    },
  );

/** «تعهدات قطعی پیشنهادی به صورت زیر باشد» — the dialog's firm rows, exactly, in order. */
export const EnsureTheProposedFirmObligationsAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const { invoiceNumber } = theInvoiceThatWasNamed();
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the proposal holds ${expected.length} firm obligations`,
    Ensure.that(
      Question.about('the proposed firm obligations', async (actor) =>
        onTheColumns(
          await actor.answer(TheFirmRowsShown(invoiceNumber)),
          columns,
        ),
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «کاهش پیش‌بینی پیشنهادی به صورت زیر باشد» — the dialog's forecast rows, exactly, in order. */
export const EnsureTheProposedShrinksAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const { invoiceNumber } = theInvoiceThatWasNamed();
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the proposal shrinks ${expected.length} forecasts`,
    Ensure.that(
      Question.about('the proposed forecast shrinks', async (actor) =>
        onTheColumns(
          await actor.answer(TheShrinkRowsShown(invoiceNumber)),
          columns,
        ),
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};
