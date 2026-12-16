import {
  Check,
  notes,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { equals } from '@serenity-js/assertions';
import { isVisible, Navigate } from '@serenity-js/web';
import { AuthNotes, LogIn } from '../common/login';
import { PersonaCredentialsNotes } from '../common/personas';
import { WaitUntil } from '../common/polling';
import { ProductsPage } from '../ui/products-page';

/**
 * Getting to `/products`. The page keeps its chosen branch, open folders, search and filters in
 * memory, so a full page load starts it afresh: a scenario that builds on what an earlier step chose
 * there must stay on the page it has (`OpenTheProductsPageUnlessOpen`).
 */

interface ProductsPageNotes {
  theProductsPageIsOpen: boolean;
}

/**
 * Logs in through `/login` (the background only authenticates the actor's `CallAnApi`), navigates to
 * the products page afresh and waits for it to have rendered — the "locate task" of the UI-driving
 * product tasks.
 */
export const LocateProductsPage = (): Task =>
  Task.where(
    '#actor locates the products page',
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
    Navigate.to('/products'),
    WaitUntil(ProductsPage.heading(), isVisible()),
    notes<ProductsPageNotes>().set('theProductsPageIsOpen', true),
  );

/** Read off the actor's own notepad, which is per actor and per scenario (`support/hooks.ts`). */
const HasTheProductsPageOpen = (): QuestionAdapter<boolean> =>
  Question.about('whether #actor has the products page open', async (actor) => {
    try {
      return await actor.answer(
        notes<ProductsPageNotes>().get('theProductsPageIsOpen'),
      );
    } catch {
      return false;
    }
  });

/** Stays on the page an earlier step of the scenario opened, with all it chose there. */
export const OpenTheProductsPageUnlessOpen = (): Task =>
  Task.where(
    '#actor opens the products page, unless it is open',
    Check.whether(HasTheProductsPageOpen(), equals(true))
      .andIfSo()
      .otherwise(LocateProductsPage()),
  );
