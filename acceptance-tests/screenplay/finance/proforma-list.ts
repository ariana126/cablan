import { d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import {
  Ensure,
  equals,
  includes,
  isFalse,
  isGreaterThan,
  isTrue,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { isVisible, Text } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { WaitUntil } from '../common/polling';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { ProformasPage } from '../ui/proformas-page';

/** One row of the pro-forma list as the Gherkin states it, keyed by column header. */
export type ProformaListRow = Record<string, string>;

/**
 * A cell as the Gherkin writes it: bidi marks and ZWNJ dropped (applied to both sides, so «تأییدشده»
 * reads the same written joined or with a ZWNJ), whitespace collapsed, Persian digits made
 * Latin and the Persian thousands separator «٬» a comma — the page renders «۱۶۸٬۵۲۰٬۰۰۰» where the
 * Gherkin writes «168,520,000» — and a Jalali date zero-padded, so «۱۴۰۵/۹/۱۴» reads «1405/09/14».
 */
export const asTheGherkinWritesIt = (text: string): string =>
  text
    .replace(/[‎‏؜‪-‮⁦-⁩\u200c]/g, '')
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x0660))
    .replace(/٬/g, ',')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(
      /\b(\d{4})\/(\d{1,2})\/(\d{1,2})\b/g,
      (_match, year: string, month: string, day: string) =>
        `${year}/${month.padStart(2, '0')}/${day.padStart(2, '0')}`,
    );

/**
 * The list has loaded once nothing is loading and the page shows its rows, its «no pro-formas»
 * message or a refusal — without that, an empty list cannot be told from one still on its way.
 */
const TheProformaListHasLoaded = () =>
  Question.about('whether the pro-forma list has loaded', async (actor) => {
    const loading = await actor.answer(ProformasPage.loadingIndicator());
    if (await loading.isPresent()) {
      return false;
    }
    if ((await actor.answer(ProformasPage.rows().count())) > 0) {
      return true;
    }
    const empty = await actor.answer(ProformasPage.noProformasMessage());
    if (await empty.isPresent()) {
      return true;
    }
    const alert = await actor.answer(ProformasPage.alert());
    return alert.isPresent();
  });

/**
 * Area 1 labels the amount column «مبلغ نهایی (ریال)» (pinned contract); viewing-proformas.feature
 * still names it «مبلغ نهایی». The unit is the header's, not the column's, so it is dropped before
 * the header is matched.
 */
const withoutTheCurrency = (header: string): string =>
  header.replace(/\s*\(ریال\)$/, '');

/** Every row of the list, in the order shown, each keyed by its column's header. */
const TheProformaRows = (): QuestionAdapter<ProformaListRow[]> =>
  Question.about('the rows of the pro-forma list', async (actor) => {
    const headers = (
      await actor.answer(Text.ofAll(ProformasPage.columnHeaders()))
    )
      .map(asTheGherkinWritesIt)
      .map(withoutTheCurrency);
    const read: ProformaListRow[] = [];
    for (const row of await actor.answer(ProformasPage.rows())) {
      const cells = (
        await actor.answer(Text.ofAll(ProformasPage.rowCells().of(row)))
      ).map(asTheGherkinWritesIt);
      read.push(
        Object.fromEntries(
          headers.map((header, index) => [header, cells[index] ?? '']),
        ),
      );
    }
    return read;
  });

/** Only the columns the Gherkin names, so an extra column on the page is not a difference. */
const TheProformaRowsIn = (
  columns: readonly string[],
): QuestionAdapter<ProformaListRow[]> =>
  Question.about(
    d`the pro-forma list's ${columns.join('، ')} columns`,
    async (actor) =>
      (await actor.answer(TheProformaRows())).map((row) =>
        Object.fromEntries(
          columns.map((column) => [
            column,
            row[asTheGherkinWritesIt(column)] ?? '(ستون نیست)',
          ]),
        ),
      ),
  );

/** The statuses each choice of the «وضعیت» filter admits; «همه» admits every one. */
const STATUSES_A_FILTER_ADMITS: Record<string, readonly string[] | 'all'> = {
  باز: ['در انتظار تأیید', 'تأییدشده'],
  همه: 'all',
  'در انتظار تأیید': ['در انتظار تأیید'],
  تأییدشده: ['تأییدشده'],
  باطل: ['باطل'],
  مختومه: ['مختومه'],
};

const EveryRowAnswersTheFilter = (choice: string) =>
  Question.about(
    d`whether every row answers the status filter «${choice}»`,
    async (actor) => {
      const admitted = STATUSES_A_FILTER_ADMITS[choice];
      if (admitted === undefined) {
        throw new Error(
          `"${choice}" is not a choice of the pro-forma status filter (expected one of: ` +
            `${Object.keys(STATUSES_A_FILTER_ADMITS).join(', ')}).`,
        );
      }
      if (admitted === 'all') {
        return true;
      }
      const wanted = admitted.map(asTheGherkinWritesIt);
      return (await actor.answer(TheProformaRowsIn(['وضعیت']))).every((row) =>
        wanted.includes(row['وضعیت']),
      );
    },
  );

export const ViewTheProformaList = {
  /**
   * «… لیست پیش‌فاکتورها را مشاهده می کند» — logs in through `/login`, opens «مالی › پیش‌فاکتورها»
   * from the main menu and waits until the list has answered.
   */
  fromTheMainMenu: (): Task =>
    Task.where(
      '#actor views the pro-forma list from the main menu',
      OpenFromTheMainMenu.thePage('پیش‌فاکتورها'),
      WaitUntil(ProformasPage.heading(), isVisible()),
      WaitUntil(TheProformaListHasLoaded(), isTrue()),
    ),

  /**
   * «… لیست پیش‌فاکتورها را با فیلتر وضعیت «…» مشاهده می کند» (area 1) — the list from the main
   * menu, then the «وضعیت» select set to the choice. The filter is the page's own (the API answers
   * every status), so the list has answered once the select shows the choice and every row's
   * «وضعیت» is one the choice admits.
   */
  withTheStatusFilter: (choice: string): Task =>
    Task.where(
      d`#actor views the pro-forma list filtered by status «${choice}»`,
      ViewTheProformaList.fromTheMainMenu(),
      ChooseFromSelect(ProformasPage.statusFilter(), choice),
      WaitUntil(TheProformaListHasLoaded(), isTrue()),
      WaitUntil(EveryRowAnswersTheFilter(choice), isTrue()),
      Ensure.that(
        Text.of(ProformasPage.statusFilter()).as(asTheGherkinWritesIt),
        includes(asTheGherkinWritesIt(choice)),
      ),
    ),

  /**
   * «… تلاش می کند لیست پیش‌فاکتورها را مشاهده کند» — asks for it directly, `GET
   * finance/proformas`, so a role the menu never offers the page to can still be refused by the
   * system itself (like registring-user's «تلاش …» outlines).
   */
  viaApi: (): Task =>
    Task.where(
      '#actor asks for the pro-forma list',
      Send.a(GetRequest.to('finance/proformas')),
    ),
};

/**
 * «لیست پیش‌فاکتورها دقیقاً به صورت زیر باشد» — exactly these rows, in this order (newest first),
 * compared on the columns the Gherkin names.
 */
export const EnsureTheProformaListIs = (
  expected: readonly ProformaListRow[],
): Task => {
  const columns = Object.keys(expected[0] ?? {});
  return Task.where(
    d`#actor ensures the pro-forma list shows exactly ${expected.length} rows`,
    Ensure.that(
      TheProformaRowsIn(columns),
      equals(
        expected.map((row) =>
          Object.fromEntries(
            columns.map((column) => [
              column,
              asTheGherkinWritesIt(row[column]),
            ]),
          ),
        ),
      ),
    ),
  );
};

/** «N پیش‌فاکتور نمایش داده شود» — the list the actor opened shows that many pro-formas. */
export const EnsureTheNumberOfProformasShownIs = (count: number): Task =>
  Task.where(
    d`#actor ensures ${count} pro-formas are shown`,
    Ensure.that(ProformasPage.rows().count(), equals(count)),
  );

/**
 * «لیست پیش‌فاکتورها نمایش داده نشود» — the system refused the request and sent no list back. The
 * refusal itself is judged by «پیغام خطای عدم دسترسی نشان داده شود».
 */
export const EnsureTheProformaListWasWithheld = (): Task =>
  Task.where(
    '#actor ensures the pro-forma list was withheld',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
    Ensure.that(
      Question.about('whether a pro-forma list came back', async (actor) => {
        const body = await actor.answer(
          LastResponse.body<{ items?: unknown } | undefined>(),
        );
        return Array.isArray(body?.items);
      }),
      isFalse(),
    ),
  );

/**
 * «پیش‌فاکتورهای «A, B» نمایش داده شوند» (area 1) — the list the actor viewed shows exactly these
 * numbers, in this order (newest first); «-» is none.
 */
export const EnsureTheProformasShownAre = (numbers: readonly string[]): Task =>
  Task.where(
    d`#actor ensures the pro-formas shown are ${numbers.join(', ') || 'none'}`,
    Ensure.that(
      Question.about('the numbers of the pro-formas shown', async (actor) =>
        (await actor.answer(TheProformaRowsIn(['شماره']))).map(
          (row) => row['شماره'],
        ),
      ),
      equals(numbers.map(asTheGherkinWritesIt)),
    ),
  );
