import {
  Activity,
  Actor,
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
  and,
  Ensure,
  equals,
  includes,
  isGreaterThan,
  isLessThan,
  isPresent,
  isTrue,
  not,
  or,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { Attribute, Click, isVisible, Text, Value } from '@serenity-js/web';
import { hasVanished, isGone } from '../common/is-gone';
import {
  jalaliDatePlusDays,
  jalaliDateToIsoDate,
} from '../common/jalali-datetime';
import { LogInAsPersona } from '../common/personas';
import {
  JALALI_MONTH_NAMES,
  PickJalaliDateTime,
} from '../common/pick-jalali-date-time';
import { WaitUntil } from '../common/polling';
import {
  EnsureProblemDetail,
  ProblemDetailBody,
} from '../common/problem-detail';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import { taskDependingOn } from '../common/task-depending-on';
import { escapedForARegExp } from '../common/text-patterns';
import { TextsAtOnce } from '../common/texts-at-once';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { SalesCashPlanPage } from '../ui/sales-cash-plan-page';
import { actAsTheActor, read, RowsAtOnce } from './receipts-and-credit';
import { onTheColumns } from './settlement-terms';

/**
 * Domain layer for sales-cash-plan.feature (finance area 6, issue #184; design
 * `docs/superpowers/specs/2026-12-22-finance-sales-cash-plan-design.md`, contract pinned in the plan
 * of the same date).
 *
 * Doors: preconditions over HTTP and the test stack's endpoints; the plan, its figures' details and
 * what needs a decision through the page; «تلاش …» over HTTP as the actor.
 *
 * The page keeps the previous answer on screen while the next one loads, so every view ends only
 * once nothing is loading **and** the periods shown are the ones asked for. That is what lets the
 * `Then`s, «—» ones included, read the page once.
 */

type Row = Record<string, string>;

const PERIOD = 'دوره';
const KIND = 'نوع';
const AMOUNT = 'مبلغ';
const DESCRIPTION = 'شرح';
const CHEQUE_STATE = 'وضعیت چک';
const EVERY_CUSTOMER = 'همه مشتریان';
/** What the notice of invoices without terms says, whatever its count and amount. */
const INVOICES_NOTICE = 'شرایط تسویه ندارد و در تعهد قطعی نیامده است';
const NO_DECISIONS = 'موردی برای تعیین تکلیف نیست.';

const amountIn = (text: string): number => Number(read(text).replace(/,/g, ''));

// ---------------------------------------------------------------------------------------------
// The range asked for

const PERIOD_UNITS = {
  ماهانه: { toggle: 'ماهانه', by: 'month' },
  روزانه: { toggle: 'روزانه', by: 'day' },
} as const;

type PeriodUnit = (typeof PERIOD_UNITS)[keyof typeof PERIOD_UNITS];

const periodUnitNamed = (word: string): PeriodUnit => {
  if (word !== 'ماهانه' && word !== 'روزانه') {
    throw new Error(`"${word}" is no period of the sales cash plan.`);
  }
  return PERIOD_UNITS[word];
};

/** «ماهانه / روزانه از "…" تا "…"» — both days Jalali, as the Gherkin writes them. */
export interface PlanRange {
  unit: string;
  from: string;
  to: string;
}

const monthsBetween = (from: string, to: string): string[] => {
  const monthOf = (date: string): number => {
    const [year, month] = date.split('/').map(Number);
    return year * 12 + month - 1;
  };
  const labels: string[] = [];
  for (let month = monthOf(from); month <= monthOf(to); month += 1) {
    labels.push(`${JALALI_MONTH_NAMES[month % 12]} ${Math.floor(month / 12)}`);
  }
  return labels;
};

const daysBetween = (from: string, to: string): string[] => {
  const days: string[] = [];
  for (let day = from; day <= to; day = jalaliDatePlusDays(day, 1)) {
    days.push(day);
  }
  return days;
};

/** The periods a range must show, in order (a daily one of up to 20 days: more are paged). */
const periodsOf = ({ unit, from, to }: PlanRange): string[] =>
  (periodUnitNamed(unit).by === 'month' ? monthsBetween : daysBetween)(
    read(from),
    read(to),
  ).map(read);

// ---------------------------------------------------------------------------------------------
// Reading the page

const PlanRows = (columns: readonly string[]): QuestionAdapter<Row[]> =>
  Question.about('the rows of the sales cash plan', async (actor) => {
    const { headers, cells, footerCells } = SalesCashPlanPage.plan;
    return [
      ...(await actor.answer(RowsAtOnce(headers(), cells(), columns))),
      ...(await actor.answer(RowsAtOnce(headers(), footerCells(), columns))),
    ];
  });

const ThePeriodsShown = (): QuestionAdapter<string[]> =>
  Question.about('the periods of the sales cash plan', async (actor) => {
    const { headers, cells } = SalesCashPlanPage.plan;
    return (await actor.answer(RowsAtOnce(headers(), cells(), [PERIOD]))).map(
      (row) => row[PERIOD],
    );
  });

/** Nothing is loading, and rows — or a refusal — are on screen. */
const ThePlanHasLoaded = () =>
  Question.about('whether the sales cash plan has loaded', async (actor) => {
    if (!(await hasVanished(actor, SalesCashPlanPage.loadingIndicator()))) {
      return false;
    }
    return (
      (await actor.answer(ThePeriodsShown())).length > 0 ||
      !(await hasVanished(actor, SalesCashPlanPage.alert()))
    );
  });

/** A figure as the page shows it: one per row of that period, so exactly one is expected. */
const TheFigure = (column: string, period: string): QuestionAdapter<string[]> =>
  Question.about(d`«${column}» of «${period}»`, async (actor) =>
    (await actor.answer(PlanRows([PERIOD, column])))
      .filter((row) => row[PERIOD] === read(period))
      .map((row) => row[column]),
  );

/** «—» and «-» both say "none" in a cell with no amount; an empty cell says neither. */
const withOneDash = (rows: readonly Row[]): Row[] =>
  rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([column, text]) => [
        column,
        text === '—' ? '-' : text,
      ]),
    ),
  );

const DecisionRows = (columns: readonly string[]): QuestionAdapter<Row[]> =>
  Question.about('what needs a decision', async (actor) => {
    const { headers, cells } = SalesCashPlanPage.decisions;
    return withOneDash(
      await actor.answer(RowsAtOnce(headers(), cells(), columns)),
    );
  });

const ThePageText = (): QuestionAdapter<string> =>
  Text.of(SalesCashPlanPage.content()).as(read);

/** The page says `pattern`, which no longer number runs into («2 فاکتور» is not «12 فاکتور»). */
const ThePageSays = (
  description: string,
  pattern: string,
): QuestionAdapter<boolean> =>
  Question.about(d`whether the page says ${description}`, async (actor) =>
    new RegExp(`(?<![0-9,])${pattern}`).test(await actor.answer(ThePageText())),
  );

/** The page states this amount after this label. */
const ThePageStates = (label: string, amount: string) =>
  ThePageSays(
    `«${label}» ${amount}`,
    `${escapedForARegExp(read(label))} ?:? ?${escapedForARegExp(read(amount))} ریال`,
  );

const ThePageSaysExactly = (text: string): QuestionAdapter<boolean> =>
  ThePageSays(text, escapedForARegExp(read(text)));

// ---------------------------------------------------------------------------------------------
// Viewing the plan — through the page

const OpenThePlan = (): Task =>
  Task.where(
    '#actor opens the sales cash plan from the main menu',
    OpenFromTheMainMenu.thePage('تراز فروش'),
    WaitUntil(SalesCashPlanPage.heading(), isVisible()),
    WaitUntil(ThePlanHasLoaded(), isTrue()),
    Ensure.that(ThePeriodsShown(), not(equals<string[]>([]))),
  );

const ChooseThePeriodUnit = ({ toggle }: PeriodUnit): Task => {
  const isChosen = () =>
    Attribute.called('aria-checked').of(
      SalesCashPlanPage.periodUnitToggle(toggle),
    );
  return Task.where(
    d`#actor chooses «${toggle}»`,
    WaitUntil(SalesCashPlanPage.periodUnitToggle(toggle), isPresent()),
    Check.whether(isChosen(), not(equals('true'))).andIfSo(
      Click.on(SalesCashPlanPage.periodUnitToggle(toggle)),
    ),
    WaitUntil(isChosen(), equals('true')),
    WaitUntil(ThePlanHasLoaded(), isTrue()),
  );
};

const ChooseTheRange = (range: PlanRange): Task =>
  Task.where(
    d`#actor chooses the range ${range.from} to ${range.to}`,
    ChooseThePeriodUnit(periodUnitNamed(range.unit)),
    PickJalaliDateTime.dateOf(range.from).in(SalesCashPlanPage.fromField()),
    WaitUntil(ThePlanHasLoaded(), isTrue()),
    PickJalaliDateTime.dateOf(range.to).in(SalesCashPlanPage.toField()),
    WaitUntil(ThePlanHasLoaded(), isTrue()),
    WaitUntil(ThePeriodsShown(), equals(periodsOf(range))),
  );

const TheCustomerChosen = (): QuestionAdapter<string> =>
  Value.of(SalesCashPlanPage.customerField()).as(read);

const ChooseTheCustomer = (name: string): Task =>
  Task.where(
    d`#actor chooses the customer ${name}`,
    ChooseFromSearchableSelect(
      SalesCashPlanPage.customerField(),
      name,
      SalesCashPlanPage.customerOption(name),
    ),
    WaitUntil(TheCustomerChosen(), equals(read(name))),
    WaitUntil(ThePlanHasLoaded(), isTrue()),
  );

interface ViewedPlanNotes {
  viewedPlan: { customer: string };
}

/**
 * The customer first: the range chosen after it then shows only that customer's answer. Opening the
 * plan loads the whole app again (the main menu is reached through `/login`), so nothing an earlier
 * view chose or read is left; the customer field is checked all the same. Until
 * someone picks «همه مشتریان» it is only the field's placeholder, and the value is empty.
 */
const viewingThePlan = (range?: PlanRange, customer?: string): Activity[] => [
  OpenThePlan(),
  WaitUntil(TheCustomerChosen(), or(equals(''), equals(read(EVERY_CUSTOMER)))),
  ...(customer === undefined ? [] : [ChooseTheCustomer(customer)]),
  ...(range === undefined ? [] : [ChooseTheRange(range)]),
];

/** «{actor} تراز فروش (مشتری "…") را (ماهانه / روزانه از "…" تا "…") مشاهده می کند». */
export const viewThePlan = (
  actor: Actor,
  range?: PlanRange,
  customer?: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    '#actor views the sales cash plan',
    ...viewingThePlan(range, customer),
    notes<ViewedPlanNotes>().set('viewedPlan', {
      customer: customer ?? EVERY_CUSTOMER,
    }),
  );

interface OpenedFigureNotes {
  openedFigure: { column: string; period: string; amount: string };
}

/** «{actor} در تراز فروش … <ستون> "<دوره>" را باز می کند» — its dialog is left open. */
export const openTheFigure = (
  actor: Actor,
  range: PlanRange,
  column: string,
  period: string,
): Promise<void> =>
  actAsTheActor(
    actor,
    d`#actor opens «${column}» of «${period}»`,
    ...viewingThePlan(range),
    // Read before opening: the dialog hides the page behind it from every role locator.
    Interaction.where('#actor notes the figure', async (reader) => {
      const amounts = await reader.answer(TheFigure(column, period));
      if (amounts.length !== 1) {
        throw new Error(
          `Expected one «${column}» of «${period}», but read: ${JSON.stringify(amounts)}.`,
        );
      }
      await notes<OpenedFigureNotes>()
        .set('openedFigure', { column, period, amount: amounts[0] })
        .performAs(reader);
    }),
    WaitUntil(SalesCashPlanPage.figureButton(column, period), isPresent()),
    Click.on(SalesCashPlanPage.figureButton(column, period)),
    WaitUntil(SalesCashPlanPage.figureDialog(column, period), isVisible()),
    WaitUntil(DetailRows([AMOUNT]), not(equals<Row[]>([]))),
  );

// ---------------------------------------------------------------------------------------------
// The rows

/** «ردیف‌های تراز به صورت زیر باشد» — exactly these, in order, «جمع» last. */
export const EnsureThePlanRowsAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the plan shows ${expected.length} rows`,
    Ensure.that(PlanRows(columns), equals(onTheColumns(expected, columns))),
  );
};

/** «دوره‌های تراز "دی ۱۴۰۵، …" باشد». */
export const EnsureThePeriodsAre = (periods: string): Task =>
  Task.where(
    d`#actor ensures the periods are ${periods}`,
    Ensure.that(ThePeriodsShown(), equals(periods.split('،').map(read))),
  );

/** «<ستون> "<دوره>" (همچنان) "…" باشد» — «جمع» is the total row's period. */
export const EnsureTheFigureIs = (
  column: string,
  period: string,
  amount: string,
): Task =>
  Task.where(
    d`#actor ensures «${column}» of «${period}» is ${amount}`,
    Ensure.that(TheFigure(column, period), equals([read(amount)])),
  );

/** «تخصیص‌نیافته "…" ریال و اعتبار مصرف‌نشده "…" ریال با توضیح "…" نشان داده شود». */
export const EnsureTheWaitingMoneyIs = (
  unallocated: string,
  credit: string,
  explanation: string,
): Task =>
  Task.where(
    d`#actor ensures ${unallocated} is unallocated and ${credit} is unspent credit`,
    Ensure.that(ThePageStates('تخصیص‌نیافته', unallocated), isTrue()),
    EnsureTheUnspentCreditIs(credit),
    Ensure.that(ThePageSaysExactly(explanation), isTrue()),
  );

/** «اعتبار مصرف‌نشده تراز "…" ریال باشد». */
export const EnsureTheUnspentCreditIs = (amount: string): Task =>
  Task.where(
    d`#actor ensures ${amount} is unspent credit`,
    Ensure.that(ThePageStates('اعتبار مصرف‌نشده', amount), isTrue()),
  );

/** «پیغام "…" نشان داده شود», «جمع موارد "…" باشد» — a sentence of the page. */
export const EnsureThePlanPageSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the sales cash plan says «${sentence}»`,
    Ensure.that(ThePageSaysExactly(sentence), isTrue()),
  );

/**
 * «پیغام فاکتورهای بی‌شرایط تسویه نشان داده نشود» — said of one customer's plan. That plan must be on
 * screen first: that customer chosen, nothing loading, its periods shown and no refusal.
 */
export const EnsureNoInvoicesNoticeIsShown = (): Task =>
  taskDependingOn(
    '#actor ensures the plan has no notice of invoices without terms',
    notes<ViewedPlanNotes>().get('viewedPlan'),
    ({ customer }) => [
      Ensure.that(customer, not(equals(EVERY_CUSTOMER))),
      Ensure.that(TheCustomerChosen(), equals(read(customer))),
      Ensure.that(ThePlanHasLoaded(), isTrue()),
      Ensure.that(ThePeriodsShown(), not(equals<string[]>([]))),
      Ensure.that(SalesCashPlanPage.alert(), isGone()),
      Ensure.that(ThePageText(), not(includes(read(INVOICES_NOTICE)))),
      Ensure.that(SalesCashPlanPage.invoicesNoticeLink(), isGone()),
    ],
  );

/** Follows the notice of invoices without terms to their list. */
export const FollowTheInvoicesNotice = (): Task =>
  Task.where(
    '#actor follows the notice of invoices without terms',
    WaitUntil(SalesCashPlanPage.invoicesNoticeLink(), isPresent()),
    Click.on(SalesCashPlanPage.invoicesNoticeLink()),
  );

// ---------------------------------------------------------------------------------------------
// A figure's details — the dialog the actor opened

const DetailRows = (columns: readonly string[]): QuestionAdapter<Row[]> =>
  Question.about('the details of the opened figure', async (actor) => {
    const { column, period } = await actor.answer(
      notes<OpenedFigureNotes>().get('openedFigure'),
    );
    const { headers, cells } = SalesCashPlanPage.details(
      SalesCashPlanPage.figureDialog(column, period),
    );
    return withOneDash(
      await actor.answer(RowsAtOnce(headers(), cells(), columns)),
    );
  });

/** «جزئیات آن به صورت زیر باشد» — exactly these records, in order. */
export const EnsureTheDetailsAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the figure is made of ${expected.length} records`,
    Ensure.that(DetailRows(columns), equals(onTheColumns(expected, columns))),
  );
};

/** «چک "…" با مبلغ "…" و وضعیت "…" در جزئیات آن باشد» — one record of that cheque. */
export const EnsureTheChequeIsInTheDetails = (
  number: string,
  amount: string,
  state: string,
): Task => {
  const cheque = {
    [DESCRIPTION]: read(`چک ${number}`),
    [AMOUNT]: read(amount),
    [CHEQUE_STATE]: read(state),
  };
  return Task.where(
    d`#actor ensures cheque ${number} is among the details`,
    Ensure.that(
      Question.about(d`the records of cheque ${number}`, async (actor) =>
        (await actor.answer(DetailRows(Object.keys(cheque)))).filter(
          (row) => row[DESCRIPTION] === cheque[DESCRIPTION],
        ),
      ),
      equals<Row[]>([cheque]),
    ),
  );
};

/** «جمع جزئیات با <ستون> "<دوره>" یعنی "…" برابر باشد» — the records add up to the figure. */
export const EnsureTheDetailsAddUpTo = (
  column: string,
  period: string,
  amount: string,
): Task =>
  Task.where(
    d`#actor ensures the details add up to ${amount}`,
    Ensure.that(
      Question.about('the figure that was opened', (actor) =>
        actor.answer(notes<OpenedFigureNotes>().get('openedFigure')),
      ),
      equals({ column, period, amount: read(amount) }),
    ),
    Ensure.that(
      Question.about('the sum of the details', async (actor) =>
        (await actor.answer(DetailRows([AMOUNT]))).reduce(
          (sum, row) => sum + amountIn(row[AMOUNT]),
          0,
        ),
      ),
      equals(amountIn(amount)),
    ),
  );

// ---------------------------------------------------------------------------------------------
// What needs a decision

/** «موارد نیازمند تعیین تکلیف به صورت زیر باشد» — exactly these, in order. */
export const EnsureTheDecisionsAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures ${expected.length} items need a decision`,
    Ensure.that(DecisionRows(columns), equals(onTheColumns(expected, columns))),
  );
};

/** «موارد نیازمند تعیین تکلیف شامل ردیف زیر باشد» — each row once, among others. */
export const EnsureTheDecisionsInclude = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  const wanted = onTheColumns(expected, columns);
  const isWanted = (row: Row) =>
    wanted.some((one) =>
      columns.every((column) => one[column] === row[column]),
    );
  return Task.where(
    d`#actor ensures ${expected.length} items are among those needing a decision`,
    Ensure.that(
      Question.about('the items looked for', async (actor) =>
        (await actor.answer(DecisionRows(columns))).filter(isWanted),
      ),
      equals(wanted),
    ),
  );
};

/**
 * «موارد نیازمند تعیین تکلیف از نوع "…" نباشد» — nor of a kind that starts with it: «چک برگشتی»
 * rules out «چک برگشتی در انتظار وصول» too. The list itself, or its «nothing» message, must be there.
 */
export const EnsureNoDecisionIsOfKind = (kind: string): Task =>
  Task.where(
    d`#actor ensures nothing of kind «${kind}» needs a decision`,
    Ensure.that(
      Question.about('whether the decisions are shown', async (actor) =>
        (await actor.answer(DecisionRows([KIND]))).length > 0
          ? true
          : actor.answer(ThePageSaysExactly(NO_DECISIONS)),
      ),
      isTrue(),
    ),
    Ensure.that(
      Question.about(d`the items of kind «${kind}»`, async (actor) =>
        (await actor.answer(DecisionRows([KIND])))
          .map((row) => row[KIND])
          .filter((shown) => shown.startsWith(read(kind))),
      ),
      equals<string[]>([]),
    ),
    // A renamed or missing column must not read as "none of that kind".
    Ensure.that(
      Question.about('the columns of the decisions', async (actor) => {
        const headers = await actor.answer(
          TextsAtOnce(SalesCashPlanPage.decisions.headers()),
        );
        return headers.length === 0 || headers.map(read).includes(KIND);
      }),
      isTrue(),
    ),
  );

// ---------------------------------------------------------------------------------------------
// «تلاش …» — over HTTP as the actor, logged in afresh

const attempt = async (
  actor: Actor,
  query: string,
  ...answered: Activity[]
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    Send.a(GetRequest.to(`finance/sales-plan${query}`)),
    ...answered,
  );
  actorCalled(actor.name);
};

/** «{actor} تلاش می کند تراز فروش را مشاهده کند» — a role without access: a 4xx required. */
export const attemptToViewThePlan = (actor: Actor): Promise<void> =>
  attempt(
    actor,
    '',
    Ensure.that(
      LastResponse.status(),
      and(isGreaterThan(399), isLessThan(500)),
    ),
  );

/** «{actor} تلاش می کند تراز فروش را روزانه از "…" تا "…" مشاهده کند» — a 400 required. */
export const attemptToViewThePlanOver = (
  actor: Actor,
  { unit, from, to }: PlanRange,
): Promise<void> =>
  attempt(
    actor,
    `?by=${periodUnitNamed(unit).by}&from=${jalaliDateToIsoDate(from)}&to=${jalaliDateToIsoDate(to)}`,
    Ensure.that(LastResponse.status(), equals(400)),
  );

const RANGE_REFUSALS: Record<string, string> = {
  'پایان بازه نباید پیش از آغاز آن باشد.': 'sales-plan-range-invalid',
  'بازه گزارش حداکثر 120 ماه یا 366 روز است.': 'sales-plan-range-too-long',
};

export const RANGE_REFUSAL_MESSAGES = Object.keys(RANGE_REFUSALS);

/** «پیغام "…" نشان داده شود», said of a refused range: that problem, with that Persian text. */
export const EnsureTheRangeWasRefusedWith = (message: string): Task =>
  Task.where(
    d`#actor ensures the range was refused with «${message}»`,
    EnsureProblemDetail(400, RANGE_REFUSALS[message]),
    Ensure.that(
      LastResponse.body<ProblemDetailBody>().as((body) => body.detail ?? ''),
      equals(message),
    ),
  );

/** «تراز فروش نمایش داده نشود» — refused, and no plan came back. */
export const EnsureThePlanWasWithheld = (): Task =>
  Task.where(
    '#actor ensures the sales cash plan was withheld',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
    Ensure.that(
      LastResponse.body<{ rows?: unknown } | undefined>().as((body) =>
        body?.rows === undefined ? 'no plan' : 'a plan',
      ),
      equals('no plan'),
    ),
  );
