import {
  Activity,
  Actor,
  d,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { Ensure, equals, includes, isTrue } from '@serenity-js/assertions';
import { Click, isVisible, Text, Value } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { hasVanished, isGone } from '../common/is-gone';
import { PickJalaliDateTime } from '../common/pick-jalali-date-time';
import { WaitUntil } from '../common/polling';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { ChequesPage } from '../ui/cheques-page';
import { JalaliDateTimeFieldElements } from '../ui/jalali-datetime-field';
import {
  attemptToView,
  onOnePage,
  Row,
  TheTextSays,
  theColumn,
} from './page-reading';
import { actAsTheActor, read, RowsAtOnce } from './receipts-and-credit';
import { onTheColumns } from './settlement-terms';

/**
 * Domain layer for cheque-list.feature (finance area 8, issue #188; design
 * `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md` §5.3, contract pinned in the plan of
 * the same date).
 *
 * Doors: everything the page shows through the browser; «تلاش …» over HTTP as the actor. The page
 * filters what it already has, without a request, so what follows a filter is waited for.
 */

const NUMBER = 'شماره چک';
const UNALLOCATED = 'تخصیص‌نیافته';
const STATE = 'وضعیت چک';
const FLAGS = 'هشدار';

const TheChequesShown = (columns: readonly string[]) =>
  RowsAtOnce(ChequesPage.everyHeader(), ChequesPage.everyCell(), columns);

const TheNumbersShown = (): QuestionAdapter<string[]> =>
  Question.about('the numbers of the cheques shown', async (actor) =>
    theColumn(await actor.answer(TheChequesShown([NUMBER])), NUMBER),
  );

/** Nothing is loading, and cheques, the «none» message or a refusal are on screen. */
const TheListHasLoaded = () =>
  Question.about(
    'whether the cheque list has loaded',
    async (actor) =>
      (await hasVanished(actor, ChequesPage.loadingIndicator())) &&
      ((await actor.answer(TheChequesShown([NUMBER]))).length > 0 ||
        !(await hasVanished(actor, ChequesPage.noChequesMessage())) ||
        !(await hasVanished(actor, ChequesPage.alert()))),
  );

// ---------------------------------------------------------------------------------------------
// Viewing

const OpenTheChequeList = (): Task =>
  Task.where(
    '#actor opens the cheque list from the main menu',
    OpenFromTheMainMenu.thePage('چک‌های دریافتی'),
    WaitUntil(ChequesPage.heading(), isVisible()),
    WaitUntil(TheListHasLoaded(), isTrue()),
    Ensure.that(ChequesPage.alert(), isGone()),
  );

const viewTheList = (actor: Actor, ...filtering: Activity[]): Promise<void> =>
  actAsTheActor(
    actor,
    '#actor views the received cheques',
    OpenTheChequeList(),
    ...filtering,
  );

/** The list as it opens: cheques due from today on. */
export const viewTheCheques = (actor: Actor): Promise<void> =>
  viewTheList(actor);

const WaitForTheDate = (field: JalaliDateTimeFieldElements, date: string) =>
  WaitUntil(Value.of(field.dateInput()).as(read), equals(read(date)));

/** «… همه چک‌های دریافتی را بدون بازه سررسید …» — «پاک کردن بازه». */
export const viewEveryCheque = (actor: Actor): Promise<void> =>
  viewTheList(
    actor,
    Click.on(ChequesPage.clearRangeButton()),
    WaitForTheDate(ChequesPage.dueFromField(), ''),
    WaitForTheDate(ChequesPage.dueToField(), ''),
  );

export const viewTheChequesInState = (
  actor: Actor,
  state: string,
): Promise<void> =>
  viewTheList(
    actor,
    ChooseFromSelect(ChequesPage.stateSelect(), state),
    WaitUntil(
      Text.of(ChequesPage.stateSelect()).as(read),
      includes(read(state)),
    ),
  );

export const viewTheChequesOfTheCustomerDueWithin = (
  actor: Actor,
  customer: string,
  from: string,
  to: string,
): Promise<void> =>
  viewTheList(
    actor,
    ChooseFromSearchableSelect(
      ChequesPage.customerField(),
      customer,
      ChequesPage.customerOption(customer),
    ),
    WaitUntil(
      Value.of(ChequesPage.customerField()).as(read),
      includes(read(customer)),
    ),
    PickJalaliDateTime.dateOf(from).in(ChequesPage.dueFromField()),
    PickJalaliDateTime.dateOf(to).in(ChequesPage.dueToField()),
    WaitForTheDate(ChequesPage.dueFromField(), from),
    WaitForTheDate(ChequesPage.dueToField(), to),
  );

// ---------------------------------------------------------------------------------------------
// The cheques

/** «چک‌ها به صورت زیر باشد» — exactly these, in order. */
export const EnsureTheChequesAre = (expected: readonly Row[]): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures ${expected.length} cheques are shown`,
    WaitUntil(
      TheChequesShown(columns),
      equals(onTheColumns(expected, columns)),
    ),
  );
};

/** «شماره چک‌ها به ترتیب "…، …" باشد» — exactly these, in order. */
export const EnsureTheChequeNumbersAre = (numbers: string): Task =>
  Task.where(
    d`#actor ensures the cheques shown are ${numbers}`,
    WaitUntil(
      TheNumbersShown(),
      equals(numbers.split('،').map((number) => read(number))),
    ),
  );

/**
 * «چک "…" با نشان "…" و تخصیص‌نیافته "…" در فهرست باشد».
 *
 * ASSUMPTION: the mark stands in «وضعیت چک» or «هشدار»; the contract doesn't say which.
 */
export const EnsureTheChequeIsMarked = (
  number: string,
  mark: string,
  unallocated: string,
): Task => {
  const columns = [NUMBER, UNALLOCATED, STATE, FLAGS];
  const theCheque = Question.about(d`cheque ${number}`, async (actor) =>
    (await actor.answer(TheChequesShown(columns))).filter(
      (row) => row[NUMBER] === read(number),
    ),
  );
  return Task.where(
    d`#actor ensures cheque ${number} is marked «${mark}»`,
    Ensure.that(
      Question.about(d`what is unallocated of cheque ${number}`, (actor) =>
        actor
          .answer(theCheque)
          .then((rows) => rows.map((row) => row[UNALLOCATED])),
      ),
      equals([read(unallocated)]),
    ),
    Ensure.that(
      Question.about(d`the marks of cheque ${number}`, async (actor) =>
        (await actor.answer(theCheque))
          .map((row) => `${row[STATE]} / ${row[FLAGS]}`)
          .join(),
      ),
      includes(read(mark)),
    ),
  );
};

/** «چک "…" در فهرست نباشد» — of a list that has answered, on one page. */
export const EnsureTheChequeIsNotListed = (number: string): Task =>
  Task.where(
    d`#actor ensures cheque ${number} is not listed`,
    Ensure.that(TheListHasLoaded(), isTrue()),
    Ensure.that(
      Question.about(d`the rows of cheque ${number}`, async (actor) =>
        onOnePage(
          await actor.answer(TheNumbersShown()),
          'The cheque list',
        ).filter((shown) => shown === read(number)),
      ),
      equals<string[]>([]),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The totals and the sentences

/** «جمع چک‌ها "N چک، X ریال" باشد» — the total no label stands before. */
export const EnsureTheTotalIs = (total: string): Task =>
  Task.where(
    d`#actor ensures the cheques add up to ${total}`,
    WaitUntil(
      TheTextSays(ChequesPage.content(), total, { unlabelled: true }),
      isTrue(),
    ),
  );

/** «جمع وضعیت "…" "…"», «جمع "خارج از فرآیند فروش" "…"» — `<label>: <count> چک، <amount> ریال`. */
export const EnsureTheTotalOf = (label: string, total: string): Task =>
  Task.where(
    d`#actor ensures the cheques «${label}» add up to ${total}`,
    WaitUntil(
      TheTextSays(ChequesPage.content(), `${label}: ${total}`),
      isTrue(),
    ),
  );

/** «پیغام "…" نشان داده شود» — a sentence of the page. */
export const EnsureTheChequeListSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the cheque list says «${sentence}»`,
    WaitUntil(TheTextSays(ChequesPage.content(), sentence), isTrue()),
  );

// ---------------------------------------------------------------------------------------------
// «تلاش …»

export const attemptToViewTheCheques = (actor: Actor): Promise<void> =>
  attemptToView(actor, 'finance/cheques');
