import {
  actorInTheSpotlight,
  Answerable,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  includes,
  isFalse,
  isPresent,
  isTrue,
} from '@serenity-js/assertions';
import { isVisible, Navigate, PageElement, Text } from '@serenity-js/web';
import { theFinancePageOpenedIs } from '../common/finance-page-context';
import { WaitUntil } from '../common/polling';
import { CustomerAccountPage } from '../ui/customer-account-page';
import { onOnePage, Row, TheTextSays, theColumn } from './page-reading';
import {
  actAsTheActor,
  nameOf,
  OpenTheAccountList,
  read,
  readTheAccount,
  RowsAtOnce,
  TheAccountPageHasLoaded,
} from './receipts-and-credit';
import { theDetailCodeInNosaOf } from './sales-documents';
import { onTheColumns } from './settlement-terms';

/**
 * Domain layer for customer-statement.feature (finance area 8, issue #188; design
 * `docs/superpowers/specs/2026-12-22-finance-follow-up-design.md` §5.2, contract pinned in the plan of
 * the same date): the section «صورت‌حساب تعهدات» of area 4's account page and its table «جمع تعهدات».
 *
 * Doors: read in the browser, on the account «… حساب مشتری … را مشاهده می کند» left open. The older
 * «تعهدات قطعی حساب مشتری …» steps (areas 3b, 4 and 7) name a customer instead, so they open the
 * account themselves and read the statement's «قطعی» rows.
 */

const STATEMENT = 'صورت‌حساب تعهدات';
const KIND = 'نوع';
const FIRM = 'قطعی';
const OBLIGATION = 'تعهد';
const STATUS = 'وضعیت';
const NOTHING_OWED = 'تعهدی ندارد.';

const TheStatementRows = (columns: readonly string[]) =>
  RowsAtOnce(
    CustomerAccountPage.everyHeader(STATEMENT),
    CustomerAccountPage.everyCell(STATEMENT),
    columns,
  );

const TheTotalsRows = (columns: readonly string[]) =>
  RowsAtOnce(
    CustomerAccountPage.everyTotalsHeader(),
    CustomerAccountPage.everyTotalsCell(),
    columns,
  );

/** The statement is on screen with an answer: rows, or the message that there are none. */
const WaitForTheStatement = (): Task =>
  Task.where(
    '#actor waits for the statement',
    WaitUntil(TheAccountPageHasLoaded(), isTrue()),
    WaitUntil(CustomerAccountPage.section(STATEMENT), isPresent()),
    WaitUntil(
      Question.about('whether the statement has answered', async (actor) => {
        const rows = await actor.answer(TheStatementRows([OBLIGATION]));
        return (
          rows.length > 0 ||
          (await actor.answer(TheStatementSays(NOTHING_OWED)))
        );
      }),
      isTrue(),
    ),
  );

const TheStatementSays = (sentence: string): QuestionAdapter<boolean> =>
  TheTextSays(CustomerAccountPage.section(STATEMENT), sentence);

const EnsureTheRowsAre = (
  description: string,
  rows: (columns: readonly string[]) => Answerable<Row[]>,
  expected: readonly Row[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    description,
    WaitForTheStatement(),
    Ensure.that(rows(columns), equals(onTheColumns(expected, columns))),
  );
};

/** «صورت‌حساب تعهدات آن به صورت زیر باشد» — exactly these, in the page's order. */
export const EnsureTheStatementIs = (expected: readonly Row[]): Task =>
  EnsureTheRowsAre(
    d`#actor ensures the statement has ${expected.length} obligations`,
    TheStatementRows,
    expected,
  );

/** «جمع تعهدات آن به صورت زیر باشد». */
export const EnsureTheTotalsAre = (expected: readonly Row[]): Task =>
  EnsureTheRowsAre(
    '#actor ensures the totals of the statement',
    TheTotalsRows,
    expected,
  );

/** The rows whose «نوع» is «قطعی», on the columns named; no column «نوع» fails. */
const theFirmOnes = (
  rows: readonly Row[],
  columns: readonly string[],
): Row[] => {
  const kinds = theColumn(rows, KIND);
  return onTheColumns(
    rows.filter((_row, index) => kinds[index] === read(FIRM)),
    columns,
  );
};

/** «جمع تعهدات قطعی آن به صورت زیر باشد». */
export const EnsureTheFirmTotalsAre = (expected: readonly Row[]): Task =>
  EnsureTheRowsAre(
    '#actor ensures the firm totals of the statement',
    (columns) =>
      Question.about('the firm totals', async (actor) =>
        theFirmOnes(
          await actor.answer(TheTotalsRows([KIND, ...columns])),
          columns,
        ),
      ),
    expected,
  );

/** «وضعیت "…" در صورت‌حساب تعهدات آن "…" باشد» — the one obligation of that title. */
export const EnsureTheStatusInTheStatementIs = (
  obligation: string,
  status: string,
): Task =>
  Task.where(
    d`#actor ensures «${obligation}» is «${status}»`,
    WaitForTheStatement(),
    Ensure.that(
      Question.about(d`the status of «${obligation}»`, async (actor) =>
        (await actor.answer(TheStatementRows([OBLIGATION, STATUS])))
          .filter((row) => row[OBLIGATION] === read(obligation))
          .map((row) => row[STATUS]),
      ),
      equals([read(status)]),
    ),
  );

/** «پیغام "تعهدی ندارد." در صورت‌حساب تعهدات آن نشان داده شود» — and no row beside it. */
export const EnsureTheStatementIsEmpty = (): Task =>
  Task.where(
    '#actor ensures the statement says nothing is owed',
    WaitForTheStatement(),
    Ensure.that(
      Text.of(CustomerAccountPage.section(STATEMENT)).as(read),
      includes(read(NOTHING_OWED)),
    ),
    Ensure.that(TheStatementRows([OBLIGATION]), equals<Row[]>([])),
  );

const pageContent = (): Answerable<PageElement> =>
  CustomerAccountPage.content();

/** «پیغام "…" نشان داده شود» — a sentence of the account page. */
export const EnsureTheAccountPageSays = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the account page says «${sentence}»`,
    WaitForTheStatement(),
    Ensure.that(TheTextSays(pageContent(), sentence), isTrue()),
  );

/** «پیغام "…" نشان داده نشود» — said nowhere on the page, once it has answered. */
export const EnsureTheAccountPageDoesNotSay = (sentence: string): Task =>
  Task.where(
    d`#actor ensures the account page does not say «${sentence}»`,
    WaitForTheStatement(),
    Ensure.that(TheTextSays(pageContent(), sentence), isFalse()),
  );

// ---------------------------------------------------------------------------------------------
// «تعهدات قطعی حساب مشتری "…" …» — opens the account itself

/**
 * By its address, once the list has logged the actor in: the list leaves out a customer finance
 * knows only through an invoice without terms, though their account page is served.
 */
const lookUpTheAccount = async (
  customerName: string,
  ...checks: Task[]
): Promise<void> => {
  const detailCode = theDetailCodeInNosaOf(customerName);
  const name = nameOf(await readTheAccount(detailCode));
  return actAsTheActor(
    actorInTheSpotlight(),
    d`#actor looks up the obligations of ${customerName}`,
    OpenTheAccountList(),
    Navigate.to(`/finance/customer-accounts/${encodeURIComponent(detailCode)}`),
    WaitUntil(CustomerAccountPage.heading(name, detailCode), isVisible()),
    Interaction.where('#actor notes the account page is open', () =>
      theFinancePageOpenedIs('customer-account'),
    ),
    WaitForTheStatement(),
    ...checks,
  );
};

const TheFirmObligations = (columns: readonly string[]) =>
  Question.about("the account's firm obligations", async (actor) =>
    theFirmOnes(
      onOnePage(
        await actor.answer(TheStatementRows([KIND, ...columns])),
        'The statement',
      ),
      columns,
    ),
  );

/**
 * «تعهدات قطعی حساب مشتری "…" به صورت زیر باشد» — the statement's firm rows, exactly and in the
 * page's order (due date), on the columns the Gherkin names. «حساب قبلی» under «پیش‌فاکتور» is an
 * opening obligation («تعهد اولیه»), compared as the page writes it.
 */
export const ensureTheFirmObligationsOfTheAccountAre = (
  customerName: string,
  expected: readonly Row[],
): Promise<void> => {
  const columns = Object.keys(expected[0] ?? {});
  return lookUpTheAccount(
    customerName,
    Task.where(
      d`#actor ensures ${expected.length} obligations are firm`,
      Ensure.that(
        TheFirmObligations(columns),
        equals(onTheColumns(expected, columns)),
      ),
    ),
  );
};

/** «تعهدات قطعی حساب مشتری "…" خالی باشد» — no firm row; forecasts may still be listed. */
export const ensureTheAccountHasNoFirmObligations = (
  customerName: string,
): Promise<void> =>
  lookUpTheAccount(
    customerName,
    Task.where(
      '#actor ensures no obligation is firm',
      Ensure.that(TheFirmObligations([OBLIGATION]), equals<Row[]>([])),
    ),
  );
