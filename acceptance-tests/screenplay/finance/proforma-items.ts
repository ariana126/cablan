import { d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import { Ensure, equals, includes, isPresent } from '@serenity-js/assertions';
import { isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { ProformaItemsSection, ProformaPage } from '../ui/proforma-page';
import { asTheGherkinWritesIt } from './proforma-list';

/**
 * Domain layer for proforma-items.feature (finance, «اقلام» on a pro-forma's page; design
 * `docs/superpowers/specs/2026-12-27-finance-proforma-items-design.md`, HTTP and markup contract pinned in
 * `docs/superpowers/plans/2026-12-27-finance-proforma-items.md`).
 *
 * Doors: the checks are read through the pro-forma's page in the browser, since the section loads its
 * lines on its own request and each check waits for what it reads. The givens go over HTTP: Nosa's
 * lines are set through the test stack's `testing/finance/*` endpoints in `sales-documents.ts`, the
 * only place that touches them.
 */

const TOTAL_LABEL = 'جمع اقلام';

/** The table as shown: its header row, then its body rows. */
const TheItemsTable = (): QuestionAdapter<string[][]> =>
  Question.about("the pro-forma's lines", async (actor) => {
    const table = [
      (await actor.answer(Text.ofAll(ProformaItemsSection.headers()))).map(
        asTheGherkinWritesIt,
      ),
    ];
    for (const row of await actor.answer(ProformaItemsSection.rows())) {
      table.push(
        (
          await actor.answer(Text.ofAll(ProformaItemsSection.cells().of(row)))
        ).map(asTheGherkinWritesIt),
      );
    }
    return table;
  });

/** The footer's first and last cells: its label and the total. */
const TheItemsFooter = (): QuestionAdapter<string[]> =>
  Question.about("the footer of the pro-forma's lines", async (actor) => {
    const cells = (
      await actor.answer(Text.ofAll(ProformaItemsSection.footerCells()))
    ).map(asTheGherkinWritesIt);
    return [cells[0] ?? '', cells[cells.length - 1] ?? ''];
  });

/** Exactly these columns and rows, the header first, as the Gherkin's table writes them. */
export const EnsureTheProformaItemsAre = (
  table: readonly (readonly string[])[],
): Task =>
  Task.where(
    '#actor ensures the lines of the pro-forma',
    WaitUntil(ProformaItemsSection.table(), isPresent()),
    Ensure.that(
      TheItemsTable(),
      equals(table.map((row) => row.map(asTheGherkinWritesIt))),
    ),
  );

export const EnsureTheProformaItemsTotalIs = (total: string): Task =>
  Task.where(
    d`#actor ensures the lines of the pro-forma total ${total}`,
    WaitUntil(ProformaItemsSection.table(), isPresent()),
    Ensure.that(
      TheItemsFooter(),
      equals([TOTAL_LABEL, asTheGherkinWritesIt(total)]),
    ),
  );

/** The page is this pro-forma's, and its facts are shown. */
export const EnsureTheProformaFactsAreShown = (number: string): Task =>
  Task.where(
    d`#actor ensures the facts of pro-forma ${number} are shown`,
    Ensure.that(ProformaPage.heading(number), isVisible()),
    Ensure.that(
      Text.ofAll(ProformaPage.factTerms()).as((terms) =>
        terms.map(asTheGherkinWritesIt).join(' | '),
      ),
      includes(asTheGherkinWritesIt('مبلغ نهایی (ریال)')),
    ),
  );

export const EnsureTheProformaItemsAlertSays = (message: string): Task =>
  Task.where(
    d`#actor ensures the lines of the pro-forma say ${message}`,
    WaitUntil(ProformaItemsSection.alert(), isPresent()),
    Ensure.that(
      Text.of(ProformaItemsSection.alert()).as(asTheGherkinWritesIt),
      includes(asTheGherkinWritesIt(message)),
    ),
  );
