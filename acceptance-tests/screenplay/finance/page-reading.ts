import {
  Actor,
  actorCalled,
  Answerable,
  d,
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
} from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { PageElement, Text } from '@serenity-js/web';
import { LogInAsPersona } from '../common/personas';
import { escapedForARegExp } from '../common/text-patterns';
import { read } from './receipts-and-credit';

/**
 * What finance area 8's three pages (follow-ups, statement, cheque list) are read and refused by, and
 * the receipt triage refused by.
 */

export type Row = Record<string, string>;

export const NOT_A_COLUMN = '(ستون نیست)';

/** Every table of these pages shows this many rows a page. */
const ROWS_PER_PAGE = 10;

/** The rows, unless there may be more on a page nobody turned to: "exactly these" would be a guess. */
export const onOnePage = <T>(rows: T[], description: string): T[] => {
  if (rows.length >= ROWS_PER_PAGE) {
    throw new Error(
      `${description} shows ${rows.length} rows, a full page: the reader must turn the page first.`,
    );
  }
  return rows;
};

/** A column's values; a missing column fails rather than reading as "none". */
export const theColumn = (rows: readonly Row[], column: string): string[] =>
  rows.map((row) => {
    if (row[column] === NOT_A_COLUMN) {
      throw new Error(`The table has no column «${column}».`);
    }
    return row[column];
  });

/**
 * Whether the page's text says this sentence. No longer number may run into it («1 چک» is not «11
 * چک»), and with `unlabelled` no label may stand before it («نزد صندوق: 1 چک، …»).
 */
export const TheTextSays = (
  content: Answerable<PageElement>,
  sentence: string,
  { unlabelled } = { unlabelled: false },
): QuestionAdapter<boolean> =>
  Question.about(d`whether the page says «${sentence}»`, async (actor) =>
    new RegExp(
      `(?<![0-9,]${unlabelled ? '|: ?' : ''})${escapedForARegExp(read(sentence))}`,
    ).test(await actor.answer(Text.of(content).as(read))),
  );

/** «{actor} تلاش می کند … را مشاهده کند» — over the API as the actor, logged in afresh; a 4xx required. */
export const attemptToView = async (
  actor: Actor,
  resource: string,
): Promise<void> => {
  await actor.attemptsTo(
    LogInAsPersona(actor.name),
    Send.a(GetRequest.to(resource)),
    Ensure.that(
      LastResponse.status(),
      and(isGreaterThan(399), isLessThan(500)),
    ),
  );
  actorCalled(actor.name);
};

/** «… نمایش داده نشود» — refused, and no list came back. */
export const EnsureTheListWasWithheld = (): Task =>
  Task.where(
    '#actor ensures the list was withheld',
    Ensure.that(LastResponse.status(), isGreaterThan(399)),
    Ensure.that(
      LastResponse.body<{ items?: unknown; rows?: unknown } | undefined>().as(
        (body) =>
          (body?.items ?? body?.rows) === undefined ? 'no list' : 'a list',
      ),
      equals('no list'),
    ),
  );
