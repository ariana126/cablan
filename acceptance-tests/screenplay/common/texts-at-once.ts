import { Answerable, Question, QuestionAdapter } from '@serenity-js/core';
import type { PageElement } from '@serenity-js/web';
import type { Locator } from 'playwright';

/** Text as a person reads it: whitespace collapsed, bidi marks dropped. */
export const asRead = (text: string): string =>
  text
    .replace(/[‎‏؜‪-‮⁦-⁩]/g, '')
    .replace(/\s+/g, ' ')
    .trim();

/**
 * The text of every element `element`'s locator matches, read in one browser call and at once: none
 * is an empty list, never a wait.
 *
 * `Text.ofAll(PageElements…)` reads the matches one by one, so a list that shrinks between two reads
 * (a filter taking effect) leaves it waiting for a row that will not come back.
 */
export const TextsAtOnce = (
  element: Answerable<PageElement>,
): QuestionAdapter<string[]> =>
  Question.about(`the texts of the elements`, async (actor) => {
    const locator = (await (
      await actor.answer(element)
    ).nativeElement()) as Locator;
    return (await locator.allInnerTexts()).map(asRead);
  });
