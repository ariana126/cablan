import { d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import {
  Ensure,
  equals,
  isFalse,
  isGreaterThan,
  isTrue,
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { OpenFromTheMainMenu } from '../home/main-menu-access';
import { ProformasPage } from '../ui/proformas-page';

/** One row of the pro-forma list as the Gherkin states it, keyed by column header. */
export type ProformaListRow = Record<string, string>;

/**
 * A cell as the Gherkin writes it: bidi marks dropped, whitespace collapsed, Persian digits made
 * Latin and the Persian thousands separator «٬» a comma — the page renders «۱۶۸٬۵۲۰٬۰۰۰» where the
 * Gherkin writes «168,520,000» — and a Jalali date zero-padded, so «۱۴۰۵/۹/۱۴» reads «1405/09/14».
 */
const asTheGherkinWritesIt = (text: string): string =>
  text
    .replace(/[‎‏؜‪-‮⁦-⁩]/g, '')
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

/** Every row of the list, in the order shown, each keyed by its column's header. */
const TheProformaRows = (): QuestionAdapter<ProformaListRow[]> =>
  Question.about('the rows of the pro-forma list', async (actor) => {
    const headers = (
      await actor.answer(Text.ofAll(ProformasPage.columnHeaders()))
    ).map(asTheGherkinWritesIt);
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
          columns.map((column) => [column, row[column] ?? '(ستون نیست)']),
        ),
      ),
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
