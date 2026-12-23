import {
  Activity,
  Actor,
  Answerable,
  actorCalled,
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
  not,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, PutRequest, Send } from '@serenity-js/rest';
import {
  Clear,
  Click,
  Enter,
  isSelected,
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
  performAsAnObserverOtherThanTheActor,
  readAsTheSystemAdmin,
} from '../common/observer';
import { withLatinDigits } from '../common/persian-digits';
import {
  LogInAsPersona,
  LogInAsPersonaUnlessLoggedIn,
} from '../common/personas';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import {
  ChooseFromMultipleSelect,
  ChooseFromSelect,
} from '../common/choose-from-select';
import { keepingTheSpotlight } from '../common/spotlight';
import { theLastVersionedWriteWasOn } from '../common/stale-write-context';
import { taskDependingOn } from '../common/task-depending-on';
import { ProformaSettlement } from '../ui/proforma-page';
import { noteTheObligationsBeforeTheAttempt } from './obligation-baseline';
import { asTheGherkinWritesIt } from './proforma-list';
import {
  detailPath,
  OpenTheProforma,
  ProformaStatus,
  referenceOfTheProforma,
  rememberThatProforma,
} from './proforma-status';

/**
 * Domain layer for settlement-terms.feature (finance area 2, issue #172; design
 * `docs/superpowers/specs/2026-12-21-finance-settlement-terms-design.md` §5, HTTP and markup contract
 * pinned in `docs/superpowers/plans/2026-12-21-finance-settlement-terms.md`).
 *
 * Doors: preconditions over HTTP (`PUT finance/proformas/:reference/settlement-terms` and
 * `/deliveries`, carrying the `version` just read as `expectedVersion`, 204 required), «تلاش …»
 * attempts over HTTP as the actor (a 4xx required; «پیغام خطای …» judges which), facts about the
 * record (terms, deliveries, obligations) over HTTP read by an observer other than the actor, and
 * the plain «… ثبت می کند / تغییر می دهد» through the pro-forma page's two dialogs, whose
 * read-backs («… به صورت زیر باشد», «کامل» / «ناقص», «نامشخص», the Nosa hint) read the page.
 */

// ---------------------------------------------------------------------------------------------
// Values — the wire's, with the Gherkin's (and the page's) wording

export type AmountKind = 'fixed' | 'percentage' | 'remainder';
export type PaymentMethod = 'cash' | 'cheque' | 'credit' | 'goods';
export type DueBasis =
  'date' | 'after-approval' | 'after-delivery' | 'after-invoice';

/** One term as `PUT …/settlement-terms` takes it (dates ISO). */
export interface TermBody {
  prepayment: boolean;
  amountKind: AmountKind;
  amount: number | null;
  methods: PaymentMethod[];
  dueBasis: DueBasis;
  dueDate: string | null;
  dueDays: number | null;
  deliveryNumber: number | null;
}

/** One delivery as `PUT …/deliveries` takes it (date ISO, `null` = «نامشخص»). */
export interface DeliveryBody {
  number: number;
  date: string | null;
  note: string | null;
}

/** In the contract's order, which is also the order the page shows them in. */
export const METHOD_LABELS: Record<PaymentMethod, string> = {
  cash: 'نقد/واریز',
  cheque: 'چک',
  credit: 'اعتبار حساب مشتری',
  goods: 'تسویه کالایی',
};
const METHOD_ORDER = Object.keys(METHOD_LABELS) as PaymentMethod[];

export const AMOUNT_KIND_OPTIONS: Record<AmountKind, string> = {
  fixed: 'مبلغ ثابت',
  percentage: 'درصد',
  remainder: 'الباقی',
};

export const DUE_BASIS_OPTIONS: Record<DueBasis, string> = {
  date: 'تاریخ ثابت',
  'after-approval': 'پس از تأیید',
  'after-delivery': 'پس از تحویل',
  'after-invoice': 'پس از فاکتور تحویل',
};

const KIND_LABELS: Record<string, string> = {
  firm: 'قطعی',
  forecast: 'پیش‌بینی',
};

const OUT_REASON_LABELS: Record<string, string> = {
  'terms-changed': 'شرایط تسویه تغییر کرد',
  'delivery-date-changed': 'تاریخ تحویل تغییر کرد',
  'stepped-back': 'برگشت به در انتظار تأیید',
  voided: 'باطل',
  closed: 'مختومه',
  // Area 3's; `converted` names its invoice, so it is written by `outReasonLabelOf`.
  'conversion-undone': 'برگشت تبدیل',
};

const PREPAYMENT = 'پیش‌پرداخت';
const INSTALMENT = 'قسط';
const UNKNOWN_DATE = 'نامشخص';

const read = (text: string): string =>
  asTheGherkinWritesIt(withLatinDigits(text));

/** Whole Rials as the Gherkin writes them: «49,776,000». */
export const rials = (amount: number): string =>
  String(amount).replace(/\B(?=(\d{3})+(?!\d))/g, ',');

export const methodsLabel = (methods: readonly string[]): string =>
  [...methods]
    .sort(
      (a, b) =>
        METHOD_ORDER.indexOf(a as PaymentMethod) -
        METHOD_ORDER.indexOf(b as PaymentMethod),
    )
    .map((method) => METHOD_LABELS[method as PaymentMethod] ?? method)
    .join('، ');

/** «N ریال» / «P درصد» / «الباقی». */
export const amountFrom = (
  text: string,
): Pick<TermBody, 'amountKind' | 'amount'> => {
  const written = read(text);
  const fixed = /^(\d+) ریال$/.exec(written);
  if (fixed) {
    return { amountKind: 'fixed', amount: Number(fixed[1]) };
  }
  const percentage = /^(\d+) درصد$/.exec(written);
  if (percentage) {
    return { amountKind: 'percentage', amount: Number(percentage[1]) };
  }
  if (written === 'الباقی') {
    return { amountKind: 'remainder', amount: null };
  }
  throw new Error(
    `"${text}" is no amount (expected «N ریال», «P درصد» or «الباقی»).`,
  );
};

/** «نقد/واریز، چک» — split on «، », each a method's label. */
export const methodsFrom = (text: string): PaymentMethod[] =>
  read(text)
    .split('،')
    .map((label) => label.trim())
    .filter((label) => label !== '')
    .map((label) => {
      const method = METHOD_ORDER.find(
        (candidate) => read(METHOD_LABELS[candidate]) === label,
      );
      if (!method) {
        throw new Error(
          `"${label}" is no payment method (expected one of: ` +
            `${Object.values(METHOD_LABELS).join('، ')}).`,
        );
      }
      return method;
    });

/** «تاریخ D» / «N روز پس از تأیید» / «N روز پس از تحویل K» / «N روز پس از فاکتور تحویل K». */
export const dueFrom = (
  text: string,
): Pick<TermBody, 'dueBasis' | 'dueDate' | 'dueDays' | 'deliveryNumber'> => {
  const written = read(text);
  const date = /^تاریخ (\d{4}\/\d{2}\/\d{2})$/.exec(written);
  if (date) {
    return {
      dueBasis: 'date',
      dueDate: jalaliDateToIsoDate(date[1]),
      dueDays: null,
      deliveryNumber: null,
    };
  }
  const afterApproval = /^(\d+) روز پس از تأیید$/.exec(written);
  if (afterApproval) {
    return {
      dueBasis: 'after-approval',
      dueDate: null,
      dueDays: Number(afterApproval[1]),
      deliveryNumber: null,
    };
  }
  const afterInvoice = /^(\d+) روز پس از فاکتور تحویل (\d+)$/.exec(written);
  if (afterInvoice) {
    return {
      dueBasis: 'after-invoice',
      dueDate: null,
      dueDays: Number(afterInvoice[1]),
      deliveryNumber: Number(afterInvoice[2]),
    };
  }
  const afterDelivery = /^(\d+) روز پس از تحویل (\d+)$/.exec(written);
  if (afterDelivery) {
    return {
      dueBasis: 'after-delivery',
      dueDate: null,
      dueDays: Number(afterDelivery[1]),
      deliveryNumber: Number(afterDelivery[2]),
    };
  }
  throw new Error(
    `"${text}" is no due basis (expected «تاریخ D», «N روز پس از تأیید», ` +
      '«N روز پس از تحویل K» or «N روز پس از فاکتور تحویل K»).',
  );
};

/** A term row of the Gherkin — «نوع», «مبلغ», «روش پرداخت», «سررسید» — to the body. */
export const termFromGherkin = (row: Record<string, string>): TermBody => {
  const type = read(row['نوع']);
  if (type !== read(PREPAYMENT) && type !== read(INSTALMENT)) {
    throw new Error(
      `"${row['نوع']}" is no term type (expected «${PREPAYMENT}» or «${INSTALMENT}»).`,
    );
  }
  return {
    prepayment: type === read(PREPAYMENT),
    ...amountFrom(row['مبلغ']),
    methods: methodsFrom(row['روش پرداخت']),
    ...dueFrom(row['سررسید']),
  };
};

/** «… فقط پیش‌پرداخت "A" "D" …» / «… با پیش‌پرداخت "A" "D" …» — one prepayment, paid in cash. */
export const aPrepaymentOnly = (amount: string, due: string): TermBody[] => [
  {
    prepayment: true,
    ...amountFrom(amount),
    methods: ['cash'],
    ...dueFrom(due),
  },
];

/** A delivery row of the Gherkin — «تحویل», «تاریخ» («نامشخص»), «توضیح». */
export const deliveryFromGherkin = (
  row: Record<string, string>,
): DeliveryBody => {
  const date = read(row['تاریخ']);
  const note = (row['توضیح'] ?? '').trim();
  return {
    number: Number(read(row['تحویل'])),
    date: date === read(UNKNOWN_DATE) ? null : jalaliDateToIsoDate(date),
    note: note === '' ? null : note,
  };
};

// ---------------------------------------------------------------------------------------------
// What the system answers (`GET finance/proformas/:reference`, area 2's part)

interface SettlementTermView extends TermBody {
  title: string;
  resolvedAmount: number;
  dueOn: string | null;
}

/** Area 3: the invoice a firm obligation came from, or the one whose conversion took it out. */
export interface InvoiceRefView {
  reference: string;
  /** `null` when Nosa no longer holds the invoice. */
  number: string | null;
}

export interface ObligationView {
  id?: string;
  termTitle: string;
  kind: string;
  amount: number;
  dueDate: string;
  methods: string[];
  state: string;
  outReason: string | null;
  invoice?: InvoiceRefView | null;
  outInvoice?: InvoiceRefView | null;
}

interface SettlementDetail {
  status: ProformaStatus;
  version: number;
  settlementTerms: {
    terms: SettlementTermView[];
    total: number;
    finalAmount: number;
    complete: boolean;
  } | null;
  deliveries: DeliveryBody[];
  obligations: ObligationView[];
}

const termBodyOf = (view: SettlementTermView): TermBody => ({
  prepayment: view.prepayment,
  amountKind: view.amountKind,
  amount: view.amount,
  methods: [...view.methods],
  dueBasis: view.dueBasis,
  dueDate: view.dueDate,
  dueDays: view.dueDays,
  deliveryNumber: view.deliveryNumber,
});

const savedTermsOf = (detail: SettlementDetail): TermBody[] =>
  (detail.settlementTerms?.terms ?? []).map(termBodyOf);

const savedDeliveriesOf = (detail: SettlementDetail): DeliveryBody[] =>
  detail.deliveries.map((delivery) => ({ ...delivery }));

/** The saved terms with the (first) prepayment's amount changed — «پیش‌پرداخت … به "40 درصد"». */
const withThePrepaymentAt = (
  terms: readonly TermBody[],
  amount: string,
): TermBody[] => {
  const index = terms.findIndex((term) => term.prepayment);
  if (index < 0) {
    throw new Error('The pro-forma has no prepayment term to change.');
  }
  return terms.map((term, position) =>
    position === index ? { ...term, ...amountFrom(amount) } : term,
  );
};

/** The saved schedule with delivery K on another date (Jalali). */
const withTheDeliveryOn = (
  deliveries: readonly DeliveryBody[],
  number: number,
  jalaliDate: string,
): DeliveryBody[] => {
  if (!deliveries.some((delivery) => delivery.number === number)) {
    throw new Error(`The pro-forma's schedule has no delivery ${number}.`);
  }
  return deliveries.map((delivery) =>
    delivery.number === number
      ? { ...delivery, date: jalaliDateToIsoDate(jalaliDate) }
      : delivery,
  );
};

const readTheDetail = async (number: string) => {
  const reference = await referenceOfTheProforma(number);
  const detail = await readAsTheSystemAdmin<SettlementDetail>(
    detailPath(reference),
  );
  return { reference, detail };
};

// ---------------------------------------------------------------------------------------------
// The API door

type Write = 'settlement-terms' | 'deliveries';

const SendTheWrite = (
  reference: string,
  write: Write,
  expectedVersion: number,
  content: { terms: TermBody[] } | { deliveries: DeliveryBody[] },
  reason?: string,
): Activity =>
  Send.a(
    PutRequest.to(`${detailPath(reference)}/${write}`).with({
      expectedVersion,
      ...(reason !== undefined ? { reason } : {}),
      ...content,
    }),
  );

/** What a persona noted they saw (the concurrency rule's «… هر دو … دیده باشند»). */
interface SeenSettlementNotes {
  seenSettlement: { reference: string; version: number; terms: TermBody[] };
}

const whatTheActorSaw = async (
  actor: Actor,
  reference: string,
): Promise<SeenSettlementNotes['seenSettlement'] | undefined> => {
  if (
    !(await actor.answer(notes<SeenSettlementNotes>().has('seenSettlement')))
  ) {
    return undefined;
  }
  const seen = await actor.answer(
    notes<SeenSettlementNotes>().get('seenSettlement'),
  );
  return seen.reference === reference ? seen : undefined;
};

/**
 * The noted version is spent once a write that used it has been sent: the persona's next write
 * reads the pro-forma afresh rather than sending a version the system has since moved past.
 */
const forgetWhatTheActorSaw = (
  seen: SeenSettlementNotes['seenSettlement'] | undefined,
): Activity[] =>
  seen === undefined
    ? []
    : [
        Interaction.where(
          '#actor forgets the settlement terms they saw',
          async (actor) => {
            await actor.answer(
              notes<SeenSettlementNotes>().delete('seenSettlement'),
            );
          },
        ),
      ];

/**
 * A write made true by the persona (یاشار where the Gherkin names nobody), logged in afresh: the
 * pro-forma read as them, its `version` sent as `expectedVersion` — or the version they noted
 * seeing, when they did, forgotten once the write is sent — and the write required to have been
 * taken (204). «آن» then names it.
 */
const writeAsAPrecondition = async (
  personaName: string,
  number: string,
  write: Write,
  contentFor: (
    detail: SettlementDetail,
    seen?: SeenSettlementNotes['seenSettlement'],
  ) => { terms: TermBody[] } | { deliveries: DeliveryBody[] },
  reason?: string,
): Promise<void> => {
  rememberThatProforma(number);
  const reference = await referenceOfTheProforma(number);
  await keepingTheSpotlight(async () => {
    const persona = actorCalled(personaName);
    const seen = await whatTheActorSaw(persona, reference);
    await persona.attemptsTo(
      LogInAsPersona(personaName),
      Send.a(GetRequest.to(detailPath(reference))),
      Ensure.that(LastResponse.status(), equals(200)),
      taskDependingOn(
        `#actor saves the ${write} of pro-forma ${number}`,
        LastResponse.body<SettlementDetail>(),
        (detail) => [
          SendTheWrite(
            reference,
            write,
            seen?.version ?? detail.version,
            contentFor(detail, seen),
            reason,
          ),
          ...forgetWhatTheActorSaw(seen),
          Ensure.that(LastResponse.status(), equals(204)),
        ],
      ),
    );
  });
};

/** «(اینکه) شرایط تسویه پیش‌فاکتور … به صورت زیر ثبت شده باشد», «{persona} … ثبت کرده باشد», … */
export const saveTheTermsAsAPrecondition = (
  personaName: string,
  number: string,
  terms: TermBody[],
): Promise<void> =>
  writeAsAPrecondition(personaName, number, 'settlement-terms', () => ({
    terms,
  }));

/** «اینکه برنامه تحویل پیش‌فاکتور … به صورت زیر ثبت شده باشد», «{persona} … ثبت کرده باشد». */
export const saveTheDeliveriesAsAPrecondition = (
  personaName: string,
  number: string,
  deliveries: DeliveryBody[],
): Promise<void> =>
  writeAsAPrecondition(personaName, number, 'deliveries', () => ({
    deliveries,
  }));

/** «{persona} تاریخ تحویل K پیش‌فاکتور … را با دلیل … به … تغییر داده باشد». */
export const changeTheDeliveryDateAsAPrecondition = (
  personaName: string,
  number: string,
  deliveryNumber: number,
  jalaliDate: string,
  reason: string,
): Promise<void> =>
  writeAsAPrecondition(
    personaName,
    number,
    'deliveries',
    (detail) => ({
      deliveries: withTheDeliveryOn(
        savedDeliveriesOf(detail),
        deliveryNumber,
        jalaliDate,
      ),
    }),
    reason,
  );

/**
 * «{persona} پیش‌پرداخت آن را به "P درصد" تغییر داده باشد» — the terms the persona saw (or, if they
 * noted none, the saved ones) with only the prepayment's amount changed, sent with that version.
 */
export const changeThePrepaymentAsAPrecondition = (
  personaName: string,
  number: string,
  amount: string,
): Promise<void> =>
  writeAsAPrecondition(
    personaName,
    number,
    'settlement-terms',
    (detail, seen) => ({
      terms: withThePrepaymentAt(seen?.terms ?? savedTermsOf(detail), amount),
    }),
  );

/**
 * «{persona} و {persona} هر دو شرایط تسویه پیش‌فاکتور … را دیده باشند» — each reads the pro-forma as
 * themselves and notes its version and terms; a later write of theirs carries what they saw.
 */
export const seeTheTermsAsAPrecondition = async (
  personaNames: readonly string[],
  number: string,
): Promise<void> => {
  rememberThatProforma(number);
  const reference = await referenceOfTheProforma(number);
  for (const personaName of personaNames) {
    await keepingTheSpotlight(() =>
      actorCalled(personaName).attemptsTo(
        LogInAsPersona(personaName),
        Send.a(GetRequest.to(detailPath(reference))),
        Ensure.that(LastResponse.status(), equals(200)),
        notes<SeenSettlementNotes>().set(
          'seenSettlement',
          Question.about('the settlement terms seen', async (actor) => {
            const detail = await actor.answer(
              LastResponse.body<SettlementDetail>(),
            );
            return {
              reference,
              version: detail.version,
              terms: savedTermsOf(detail),
            };
          }),
        ),
      ),
    );
  }
};

/**
 * A «تلاش …» — the write sent over HTTP as the actor, logged in afresh, carrying the version the
 * actor noted seeing (the concurrency rule, forgotten once the attempt is sent) or else the current
 * one (read behind the scenes, since a role without access may not read it). It must be refused; which refusal, the following
 * «پیغام خطای …» judges from the actor's last response, which the facts in between leave alone.
 */
const attemptTheWrite = async (
  actor: Actor,
  number: string,
  write: Write,
  contentFor: (
    detail: SettlementDetail,
    seen?: SeenSettlementNotes['seenSettlement'],
  ) => { terms: TermBody[] } | { deliveries: DeliveryBody[] },
  reason?: string,
): Promise<void> => {
  const { reference, detail } = await readTheDetail(number);
  await noteTheObligationsBeforeTheAttempt(reference);
  theLastVersionedWriteWasOn('proforma');
  const seen = await whatTheActorSaw(actor, reference);
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    SendTheWrite(
      reference,
      write,
      seen?.version ?? detail.version,
      contentFor(detail, seen),
      reason,
    ),
    ...forgetWhatTheActorSaw(seen),
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
  );
  actorCalled(actor.name);
};

/** «{actor} تلاش می کند شرایط تسویه پیش‌فاکتور … را (با دلیل …) به صورت زیر / با پیش‌پرداخت … ثبت کند». */
export const attemptToSaveTheTerms = (
  actor: Actor,
  number: string,
  terms: TermBody[],
  reason?: string,
): Promise<void> =>
  attemptTheWrite(actor, number, 'settlement-terms', () => ({ terms }), reason);

/**
 * «{actor} تلاش می کند برنامه تحویل پیش‌فاکتور … را (فقط) با تحویل K در تاریخ D ثبت کند» — a
 * schedule of that one delivery, keeping the note it has, if it has one.
 */
export const attemptToSaveOneDelivery = (
  actor: Actor,
  number: string,
  deliveryNumber: number,
  jalaliDate: string,
): Promise<void> =>
  attemptTheWrite(actor, number, 'deliveries', (detail) => ({
    deliveries: [
      {
        number: deliveryNumber,
        date: jalaliDateToIsoDate(jalaliDate),
        note:
          detail.deliveries.find(
            (delivery) => delivery.number === deliveryNumber,
          )?.note ?? null,
      },
    ],
  }));

/**
 * The reason an attempt that is not about the reason sends: a pro-forma awaiting approval ignores
 * it, an approved one requires it — so only the check the scenario names can refuse.
 */
const ROUTINE_REASON = 'بررسی شد';

/**
 * «{actor} تلاش می کند پیش‌پرداخت پیش‌فاکتور … را (بدون دلیل / با دلیل …) به "P درصد" تغییر دهد» —
 * the terms the actor saw (else the saved ones) with only the prepayment's amount changed;
 * «بدون دلیل» sends none, «با دلیل …» (area 3) that reason, otherwise a routine one.
 */
export const attemptToChangeThePrepayment = (
  actor: Actor,
  number: string,
  amount: string,
  { withoutAReason, reason }: { withoutAReason: boolean; reason?: string },
): Promise<void> =>
  attemptTheWrite(
    actor,
    number,
    'settlement-terms',
    (detail, seen) => ({
      terms: withThePrepaymentAt(seen?.terms ?? savedTermsOf(detail), amount),
    }),
    withoutAReason ? undefined : (reason ?? ROUTINE_REASON),
  );

// ---------------------------------------------------------------------------------------------
// Facts — over HTTP, read by an observer other than the actor

const TheDetailRead = (): QuestionAdapter<SettlementDetail> =>
  LastResponse.body<SettlementDetail>();

const aboutTheDetail = <T>(
  description: string,
  answer: (detail: SettlementDetail) => T,
): QuestionAdapter<T> =>
  Question.about(description, async (actor) =>
    answer(await actor.answer(TheDetailRead())),
  );

const readTheFact = async (
  number: string,
  ...checks: Activity[]
): Promise<void> => {
  const reference = await referenceOfTheProforma(number);
  await performAsAnObserverOtherThanTheActor(
    Send.a(GetRequest.to(detailPath(reference))),
    Ensure.that(LastResponse.status(), equals(200)),
    ...checks,
  );
};

/** «(اینکه) پیش‌فاکتور … (همچنان) شرایط تسویه نداشته باشد» — checked, never arranged. */
export const ensureTheProformaHasNoTerms = (number: string): Promise<void> => {
  rememberThatProforma(number);
  return readTheFact(
    number,
    Ensure.that(
      aboutTheDetail('whether the pro-forma has terms', (detail) =>
        detail.settlementTerms === null ? 'none' : 'some',
      ),
      equals('none'),
    ),
  );
};

/** «پیش‌فاکتور … همچنان برنامه تحویل نداشته باشد» / «… همچنان N تحویل داشته باشد». */
export const ensureTheNumberOfDeliveriesIs = (
  number: string,
  count: number,
): Promise<void> =>
  readTheFact(
    number,
    Ensure.that(
      aboutTheDetail(
        'how many deliveries the schedule has',
        (detail) => detail.deliveries.length,
      ),
      equals(count),
    ),
  );

/** «مبلغ پیش‌پرداخت پیش‌فاکتور … همچنان "49,776,000" باشد» — the prepayment's resolved amount. */
export const ensureThePrepaymentAmountIs = (
  number: string,
  amount: string,
): Promise<void> =>
  readTheFact(
    number,
    Ensure.that(
      aboutTheDetail('the resolved amount of the prepayment', (detail) => {
        const prepayment = detail.settlementTerms?.terms.find(
          (term) => term.prepayment,
        );
        return prepayment ? rials(prepayment.resolvedAmount) : '(none)';
      }),
      equals(read(amount)),
    ),
  );

/** An invoice as the page names it: its number, or its reference when Nosa no longer holds it. */
export const invoiceLabelOf = (invoice: InvoiceRefView): string =>
  invoice.number ?? `${invoice.reference} (در نوسا یافت نشد)`;

const outReasonLabelOf = (obligation: ObligationView): string =>
  obligation.outReason === 'converted'
    ? `تبدیل به قطعی، فاکتور ${
        obligation.outInvoice ? invoiceLabelOf(obligation.outInvoice) : '?'
      }`
    : (OUT_REASON_LABELS[obligation.outReason ?? ''] ??
      String(obligation.outReason));

/**
 * One obligation as the Gherkin writes it, on every column it may name — «فاکتور» (area 3) is the
 * invoice a firm obligation came from, «-» when none.
 */
export const obligationAsWritten = (
  obligation: ObligationView,
): Record<string, string> => ({
  عنوان: obligation.termTitle,
  نوع: KIND_LABELS[obligation.kind] ?? obligation.kind,
  مبلغ: rials(obligation.amount),
  سررسید: isoDateToJalaliDate(obligation.dueDate),
  'روش پرداخت': methodsLabel(obligation.methods),
  فاکتور: obligation.invoice ? invoiceLabelOf(obligation.invoice) : '-',
  وضعیت:
    obligation.state === 'active'
      ? 'فعال'
      : `خارج از محاسبه — ${outReasonLabelOf(obligation)}`,
});

export const onTheColumns = (
  rows: readonly Record<string, string>[],
  columns: readonly string[],
): Record<string, string>[] =>
  rows.map((row) =>
    Object.fromEntries(
      columns.map((column) => [column, read(row[column] ?? '(ستون نیست)')]),
    ),
  );

/**
 * «تعهدات (فعال) پیش‌فاکتور … به صورت زیر باشد» — exactly these obligations (only the active ones
 * when «فعال»), in the system's order (area 3's contract: active first — firm before forecast, the
 * firms not from an invoice, then those from invoices by conversion order; then out, most recently
 * taken out first), on the columns the Gherkin names.
 */
export const ensureTheObligationsAre = (
  number: string,
  expected: readonly Record<string, string>[],
  { activeOnly }: { activeOnly: boolean },
): Promise<void> => {
  const columns = Object.keys(expected[0] ?? {});
  return readTheFact(
    number,
    Ensure.that(
      aboutTheDetail(
        `the pro-forma's ${activeOnly ? 'active ' : ''}obligations`,
        (detail) =>
          onTheColumns(
            detail.obligations
              .filter(
                (obligation) => !activeOnly || obligation.state === 'active',
              )
              .map(obligationAsWritten),
            columns,
          ),
      ),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «پیش‌فاکتور … تعهدی نداشته باشد». */
export const ensureTheProformaHasNoObligations = (
  number: string,
): Promise<void> =>
  readTheFact(
    number,
    Ensure.that(
      aboutTheDetail(
        'how many obligations the pro-forma has',
        (detail) => detail.obligations.length,
      ),
      equals(0),
    ),
  );

/** «پیش‌فاکتور … تعهد فعالی نداشته باشد» — those taken out may remain. */
export const ensureTheProformaHasNoActiveObligations = (
  number: string,
): Promise<void> => ensureTheObligationsAre(number, [], { activeOnly: true });

/** «پیش‌فاکتور … N تعهد خارج از محاسبه داشته باشد». */
export const ensureTheNumberOfOutObligationsIs = (
  number: string,
  count: number,
): Promise<void> =>
  readTheFact(
    number,
    Ensure.that(
      aboutTheDetail(
        'how many obligations are out',
        (detail) =>
          detail.obligations.filter((obligation) => obligation.state === 'out')
            .length,
      ),
      equals(count),
    ),
  );

/** «سررسید تعهد پیش‌بینی پیش‌فاکتور … "D" باشد» — the one forecast there is falls due on D. */
export const ensureTheForecastFallsDueOn = (
  number: string,
  jalaliDate: string,
): Promise<void> =>
  readTheFact(
    number,
    Ensure.that(
      aboutTheDetail('the due dates of the forecast obligations', (detail) =>
        detail.obligations
          .filter((obligation) => obligation.kind === 'forecast')
          .map((obligation) => isoDateToJalaliDate(obligation.dueDate)),
      ),
      equals([read(jalaliDate)]),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The browser door — the page's sections

/** A table of the page's area-2 sections, each row keyed by the columns named. */
export const TheTableRows = (
  table: string,
  columns: readonly string[],
): QuestionAdapter<Record<string, string>[]> =>
  Question.about(d`the «${table}» table`, async (actor) => {
    const headers = (
      await actor.answer(Text.ofAll(ProformaSettlement.headers(table)))
    ).map(asTheGherkinWritesIt);
    const rows: Record<string, string>[] = [];
    for (const row of await actor.answer(ProformaSettlement.rows(table))) {
      const cells = (
        await actor.answer(Text.ofAll(ProformaSettlement.cells().of(row)))
      ).map(asTheGherkinWritesIt);
      rows.push(
        Object.fromEntries(
          columns.map((column) => {
            const index = headers.indexOf(read(column));
            return [column, index < 0 ? '(ستون نیست)' : (cells[index] ?? '')];
          }),
        ),
      );
    }
    return rows;
  });

/** One fact of the «شرایط تسویه» section's `<dl>`; `undefined` when it isn't shown. */
const TheTermsFact = (term: string): QuestionAdapter<string | undefined> =>
  Question.about(d`the settlement terms' «${term}»`, async (actor) => {
    const terms = (
      await actor.answer(Text.ofAll(ProformaSettlement.termsFactTerms()))
    ).map(asTheGherkinWritesIt);
    const values = (
      await actor.answer(Text.ofAll(ProformaSettlement.termsFactValues()))
    ).map(asTheGherkinWritesIt);
    const index = terms.indexOf(read(term));
    return index < 0 ? undefined : values[index];
  });

/** «شرایط تسویه پیش‌فاکتور … به صورت زیر باشد» — the page's «شرایط تسویه» table, exactly. */
export const EnsureTheTermsShownAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} settlement terms`,
    Ensure.that(
      TheTableRows('شرایط تسویه', columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/**
 * «شرایط تسویه پیش‌فاکتور … "کامل"» / «… "ناقص" با جمع "X از Y" باشد» — the section's
 * «وضعیت شرایط تسویه» and, when stated, «جمع شرایط تسویه (ریال)».
 */
export const EnsureTheTermsStateShownIs = (state: string, sum?: string): Task =>
  Task.where(
    d`#actor ensures the settlement terms read ${state}`,
    Ensure.that(
      TheTermsFact('وضعیت شرایط تسویه'),
      equals<string | undefined>(read(state)),
    ),
    ...(sum === undefined
      ? []
      : [
          Ensure.that(
            TheTermsFact('جمع شرایط تسویه (ریال)'),
            equals<string | undefined>(read(sum)),
          ),
        ]),
  );

/** «سررسید "قسط 1" "نامشخص" نمایش داده شود» — that term's «تاریخ سررسید» on the page. */
export const EnsureTheDueDateShownIs = (title: string, shown: string): Task =>
  Task.where(
    d`#actor ensures «${title}» falls due on ${shown}`,
    Ensure.that(
      Question.about(d`the «تاریخ سررسید» of «${title}»`, async (actor) =>
        (
          await actor.answer(
            TheTableRows('شرایط تسویه', ['عنوان', 'تاریخ سررسید']),
          )
        )
          .filter((row) => row['عنوان'] === read(title))
          .map((row) => row['تاریخ سررسید']),
      ),
      equals([read(shown)]),
    ),
  );

/** «برنامه تحویل پیش‌فاکتور … به صورت زیر باشد» — the page's «برنامه تحویل» table, exactly. */
export const EnsureTheDeliveriesShownAre = (
  expected: readonly Record<string, string>[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the page shows ${expected.length} deliveries`,
    Ensure.that(
      TheTableRows('برنامه تحویل', columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «کنار شرایط تسویه، روش پرداخت نوسا "…" و توضیحات "…" نمایش داده شود». */
export const EnsureTheNosaHintShownIs = (
  paymentMethod: string,
  description: string,
): Task =>
  Task.where(
    d`#actor ensures the page shows Nosa's payment method and description`,
    Ensure.that(
      TheTermsFact('روش پرداخت در نوسا'),
      equals<string | undefined>(read(paymentMethod)),
    ),
    Ensure.that(
      TheTermsFact('توضیحات در نوسا'),
      equals<string | undefined>(read(description)),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The browser door — the two dialogs

/**
 * A dialog has been answered once it has closed (saved), or shows its alert or a field error
 * (refused). Five seconds of silence throw: no step may judge a save whose answer never came.
 */
export const WaitForTheDialogToBeAnswered = (
  dialog: () => Answerable<PageElement>,
  name: string,
): Interaction =>
  Interaction.where(
    d`#actor waits for the ${name} to be answered`,
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        if (!(await (await actor.answer(dialog())).isPresent())) {
          return;
        }
        if (
          await (
            await actor.answer(ProformaSettlement.alertOf(dialog()))
          ).isVisible()
        ) {
          return;
        }
        for (const error of await actor.answer(
          ProformaSettlement.fieldErrorsOf(dialog()),
        )) {
          if (await error.isVisible()) {
            return;
          }
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw new Error(
        `The ${name} was not answered within 5 s: it is still open and shows neither an error ` +
          'nor an alert.',
      );
    },
  );

/** The save was taken: the dialog closed — or the failure says what it said instead. */
export const EnsureTheDialogClosed = (
  dialog: () => Answerable<PageElement>,
  name: string,
): Interaction =>
  Interaction.where(d`#actor ensures the ${name} saved`, async (actor) => {
    if (!(await (await actor.answer(dialog())).isPresent())) {
      return;
    }
    const alert = await actor.answer(ProformaSettlement.alertOf(dialog()));
    const said = (await alert.isPresent())
      ? await actor.answer(Text.of(ProformaSettlement.alertOf(dialog())))
      : '(no alert; a field error)';
    throw new Error(`The ${name} was refused; it said: ${said}`);
  });

export const ReplaceTheValue = (
  field: Answerable<PageElement>,
  value: string | null,
): Activity[] => [
  Clear.theValueOf(field),
  ...(value === null || value === ''
    ? []
    : [Enter.theValue(value).into(field)]),
];

const FillTheAmount = (position: number, term: TermBody): Activity[] => [
  ChooseFromSelect(
    ProformaSettlement.amountKindSelect(position),
    AMOUNT_KIND_OPTIONS[term.amountKind],
  ),
  ...(term.amountKind === 'remainder'
    ? []
    : ReplaceTheValue(
        ProformaSettlement.amountField(
          position,
          term.amountKind === 'fixed' ? 'مبلغ (ریال)' : 'درصد',
        ),
        String(term.amount),
      )),
];

/**
 * Fills row N of the terms dialog. The payment methods are picked one by one on a fresh row (no
 * scenario re-enters a saved row's methods through the page; picking a chosen one would drop it).
 */
const FillTheTermRow = (position: number, term: TermBody): Activity[] => [
  WaitUntil(ProformaSettlement.termRow(position), isPresent()),
  ChooseFromSelect(
    ProformaSettlement.termTypeSelect(position),
    term.prepayment ? PREPAYMENT : INSTALMENT,
  ),
  ...FillTheAmount(position, term),
  ...term.methods.map((method) =>
    ChooseFromMultipleSelect(
      ProformaSettlement.methodsSelect(position),
      METHOD_LABELS[method],
    ),
  ),
  ChooseFromSelect(
    ProformaSettlement.dueBasisSelect(position),
    DUE_BASIS_OPTIONS[term.dueBasis],
  ),
  ...(term.dueBasis === 'date'
    ? [
        PickJalaliDateTime.dateOf(isoDateToJalaliDate(term.dueDate!)).in(
          ProformaSettlement.dueDateField(position),
        ),
      ]
    : ReplaceTheValue(
        ProformaSettlement.dueDaysField(position),
        String(term.dueDays),
      )),
  ...(term.dueBasis === 'after-delivery' || term.dueBasis === 'after-invoice'
    ? [
        ChooseFromSelect(
          ProformaSettlement.dueDeliverySelect(position),
          `تحویل ${term.deliveryNumber}`,
        ),
      ]
    : []),
];

/** How a term's «مبلغ» cell starts once the page shows it: «50,000,000», «30 درصد», «الباقی». */
const amountShownFor = (term: TermBody): string => {
  switch (term.amountKind) {
    case 'fixed':
      return rials(term.amount!);
    case 'percentage':
      return `${term.amount} درصد`;
    case 'remainder':
      return 'الباقی';
  }
};

/** The page has re-read the terms once its table holds them, amount kind by amount kind. */
const WaitForThePageToShowTheTerms = (terms: readonly TermBody[]): Activity =>
  WaitUntil(
    Question.about('the kinds of amount the page shows', async (actor) =>
      (await actor.answer(TheTableRows('شرایط تسویه', ['مبلغ']))).map((row) =>
        row['مبلغ'].split(':')[0].trim(),
      ),
    ),
    equals(terms.map(amountShownFor).map(read)),
  );

/*
 * The edit buttons head their sections, and on an approved pro-forma with terms the «برنامه تحویل»
 * section sits below the fold: `isVisible()` hit-tests the viewport, so they are waited for as
 * present and `Click` scrolls them into view.
 */
export const OpenTheTermsDialog = (number: string): Activity[] => [
  OpenTheProforma(number),
  WaitUntil(ProformaSettlement.editTermsButton(), isPresent()),
  Click.on(ProformaSettlement.editTermsButton()),
  WaitUntil(ProformaSettlement.termsDialog(), isVisible()),
  WaitUntil(ProformaSettlement.termRow(1), isPresent()),
];

const SubmitTheDialog = (
  dialog: () => Answerable<PageElement>,
  name: string,
  reason?: string,
): Activity[] => [
  ...(reason === undefined
    ? []
    : [
        Enter.theValue(reason).into(ProformaSettlement.reasonFieldOf(dialog())),
      ]),
  Click.on(ProformaSettlement.submitButtonOf(dialog())),
  WaitForTheDialogToBeAnswered(dialog, name),
  EnsureTheDialogClosed(dialog, name),
];

/**
 * «{actor} شرایط تسویه پیش‌فاکتور … را به صورت زیر ثبت می کند» — the «ویرایش شرایط تسویه» dialog,
 * which opens with the saved terms or one empty row: rows added with «افزودن ردیف» up to the
 * Gherkin's, each filled, any left over removed from the last; «ثبت»; the dialog must close and the
 * page show the terms.
 */
const SaveTheTermsOnThePage = (
  number: string,
  terms: readonly TermBody[],
  rowsTheDialogOpensWith: number,
): Task =>
  Task.where(
    d`#actor saves ${terms.length} settlement terms on pro-forma ${number}'s page`,
    ...OpenTheTermsDialog(number),
    ...terms.flatMap((term, index) => [
      ...(index + 1 > rowsTheDialogOpensWith
        ? [Click.on(ProformaSettlement.addTermRowButton())]
        : []),
      ...FillTheTermRow(index + 1, term),
    ]),
    ...Array.from(
      { length: Math.max(0, rowsTheDialogOpensWith - terms.length) },
      (_unused, index) =>
        Click.on(
          ProformaSettlement.removeTermRowButton(
            rowsTheDialogOpensWith - index,
          ),
        ),
    ),
    ...SubmitTheDialog(
      ProformaSettlement.termsDialog,
      'settlement terms dialog',
    ),
    WaitForThePageToShowTheTerms(terms),
  );

export const saveTheTermsOnThePage = async (
  actor: Actor,
  number: string,
  terms: TermBody[],
): Promise<void> => {
  const { detail } = await readTheDetail(number);
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    SaveTheTermsOnThePage(
      number,
      terms,
      Math.max(1, savedTermsOf(detail).length),
    ),
  );
  actorCalled(actor.name);
};

/**
 * «{actor} پیش‌پرداخت پیش‌فاکتور … را با دلیل … به "P درصد" تغییر می دهد» — the terms dialog, only
 * the prepayment row's amount changed, the reason written, «ثبت»; the page then shows the new amount.
 */
export const changeThePrepaymentOnThePage = async (
  actor: Actor,
  number: string,
  amount: string,
  reason: string,
): Promise<void> => {
  const { detail } = await readTheDetail(number);
  const saved = savedTermsOf(detail);
  const changed = withThePrepaymentAt(saved, amount);
  const position = saved.findIndex((term) => term.prepayment) + 1;
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    Task.where(
      d`#actor changes the prepayment of pro-forma ${number} to ${amount}`,
      ...OpenTheTermsDialog(number),
      WaitUntil(ProformaSettlement.termRow(position), isPresent()),
      ...FillTheAmount(position, changed[position - 1]),
      ...SubmitTheDialog(
        ProformaSettlement.termsDialog,
        'settlement terms dialog',
        reason,
      ),
      WaitForThePageToShowTheTerms(changed),
    ),
  );
  actorCalled(actor.name);
};

/** Delivery K filled: «تاریخ نامشخص» ticked or not, the date picked unless shown, the note. */
const FillTheDelivery = (delivery: DeliveryBody): Activity[] => {
  const checkbox = ProformaSettlement.unknownDateCheckbox(delivery.number);
  if (delivery.date === null) {
    return [
      Check.whether(checkbox, not(isSelected())).andIfSo(Click.on(checkbox)),
      ...ReplaceTheValue(
        ProformaSettlement.deliveryNoteField(delivery.number),
        delivery.note,
      ),
    ];
  }
  const jalaliDate = isoDateToJalaliDate(delivery.date);
  const field = ProformaSettlement.deliveryDateField(delivery.number);
  return [
    Check.whether(checkbox, isSelected()).andIfSo(Click.on(checkbox)),
    Check.whether(
      Value.of(field.dateInput()).as(asTheGherkinWritesIt),
      not(equals(jalaliDate)),
    ).andIfSo(PickJalaliDateTime.dateOf(jalaliDate).in(field)),
    ...ReplaceTheValue(
      ProformaSettlement.deliveryNoteField(delivery.number),
      delivery.note,
    ),
  ];
};

const deliveriesAsShown = (
  deliveries: readonly DeliveryBody[],
): Record<string, string>[] =>
  [...deliveries]
    .sort((a, b) => a.number - b.number)
    .map((delivery) => ({
      تحویل: String(delivery.number),
      تاریخ:
        delivery.date === null
          ? UNKNOWN_DATE
          : isoDateToJalaliDate(delivery.date),
    }));

/**
 * The «ویرایش برنامه تحویل» dialog, opened with the saved schedule: each delivery of the new one
 * filled (one the dialog lacks added with «افزودن تحویل», which numbers it max + 1 — so they are
 * filled in number order), every saved one the new schedule drops removed, the reason when given,
 * «ثبت»; the dialog must close and the page's table show the schedule's dates.
 */
const SaveTheDeliveriesOnThePage = (
  number: string,
  deliveries: readonly DeliveryBody[],
  saved: readonly DeliveryBody[],
  reason?: string,
): Task =>
  Task.where(
    d`#actor saves ${deliveries.length} deliveries on pro-forma ${number}'s page`,
    OpenTheProforma(number),
    WaitUntil(ProformaSettlement.editDeliveriesButton(), isPresent()),
    Click.on(ProformaSettlement.editDeliveriesButton()),
    WaitUntil(ProformaSettlement.deliveriesDialog(), isVisible()),
    ...[...deliveries]
      .sort((a, b) => a.number - b.number)
      .flatMap((delivery) => [
        ...(saved.some((kept) => kept.number === delivery.number)
          ? []
          : [Click.on(ProformaSettlement.addDeliveryButton())]),
        WaitUntil(ProformaSettlement.deliveryRow(delivery.number), isPresent()),
        ...FillTheDelivery(delivery),
      ]),
    ...saved
      .filter(
        (kept) =>
          !deliveries.some((delivery) => delivery.number === kept.number),
      )
      .map((dropped) =>
        Click.on(ProformaSettlement.removeDeliveryButton(dropped.number)),
      ),
    ...SubmitTheDialog(
      ProformaSettlement.deliveriesDialog,
      'delivery schedule dialog',
      reason,
    ),
    WaitUntil(
      TheTableRows('برنامه تحویل', ['تحویل', 'تاریخ']),
      equals(onTheColumns(deliveriesAsShown(deliveries), ['تحویل', 'تاریخ'])),
    ),
  );

/** «{actor} برنامه تحویل پیش‌فاکتور … را (با دلیل …) به صورت زیر ثبت می کند». */
export const saveTheDeliveriesOnThePage = async (
  actor: Actor,
  number: string,
  deliveries: DeliveryBody[],
  reason?: string,
): Promise<void> => {
  const { detail } = await readTheDetail(number);
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    SaveTheDeliveriesOnThePage(
      number,
      deliveries,
      savedDeliveriesOf(detail),
      reason,
    ),
  );
  actorCalled(actor.name);
};

/**
 * «{actor} تاریخ تحویل K پیش‌فاکتور … را با دلیل … "D" ثبت می کند / به "D" تغییر می دهد» — the
 * schedule dialog with only delivery K's date set (its «تاریخ نامشخص» cleared if ticked).
 */
export const changeTheDeliveryDateOnThePage = async (
  actor: Actor,
  number: string,
  deliveryNumber: number,
  jalaliDate: string,
  reason: string,
): Promise<void> => {
  const { detail } = await readTheDetail(number);
  const saved = savedDeliveriesOf(detail);
  await actor.attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actor.name),
    SaveTheDeliveriesOnThePage(
      number,
      withTheDeliveryOn(saved, deliveryNumber, jalaliDate),
      saved,
      reason,
    ),
  );
  actorCalled(actor.name);
};
