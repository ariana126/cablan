import { d, Duration, Question, Task, Wait } from '@serenity-js/core';
import { Ensure, includes, isPresent, not } from '@serenity-js/assertions';
import { Click, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { ProductsPage } from '../ui/products-page';
import { ManufacturingInstructionsPage } from '../ui/manufacturing-instructions-page';

/**
 * The offer `/products` makes once a product is registered — issue #128's, which offers an MI since
 * products lost their composition (plan `2026-12-07-manufacturing-information.md`): what it asks,
 * accepting it (the MI form opens with the product locked), declining it. The offer exists only in
 * the browser.
 */

/** How long «… پیشنهاد نشود» watches for an offer that should never come. */
const NO_OFFER_WATCH = Duration.ofMilliseconds(1_500);

const asRead = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** «از او پرسیده شود «…»» after a product registration. */
export const EnsureTheMiOfferAsks = (question: string): Task =>
  Task.where(
    d`#actor ensures the MI offer asks "${question}"`,
    WaitUntil(ProductsPage.miOffer(), isVisible()),
    Ensure.that(
      Question.about('what the MI offer says', async (actor) =>
        asRead(await actor.answer(Text.of(ProductsPage.miOffer()))),
      ),
      includes(asRead(question)),
    ),
  );

/** «پیشنهاد تعریف روش تولید را می پذیرد» — «بله», then the MI form it opens. */
export const AcceptTheMiOffer = (): Task =>
  Task.where(
    '#actor accepts the offer to define an MI',
    WaitUntil(ProductsPage.acceptMiOfferButton(), isVisible()),
    Click.on(ProductsPage.acceptMiOfferButton()),
    WaitUntil(ManufacturingInstructionsPage.newMiFormHeading(), isVisible()),
  );

/** «پیشنهاد تعریف روش تولید را رد می کند», and every product registration not about the offer. */
export const DeclineTheMiOffer = (): Task =>
  Task.where(
    '#actor declines the offer to define an MI',
    WaitUntil(ProductsPage.declineMiOfferButton(), isVisible()),
    Click.on(ProductsPage.declineMiOfferButton()),
    WaitUntil(ProductsPage.acceptMiOfferButton(), isGone()),
  );

/**
 * «تعریف روش تولید به او پیشنهاد نشود» — follows a form already answered, yet the offer would open
 * only once the product dialog has finished closing; so this lets that moment pass first.
 */
export const EnsureNoMiIsOffered = (): Task =>
  Task.where(
    '#actor ensures no MI is offered',
    Wait.for(NO_OFFER_WATCH),
    Ensure.that(ProductsPage.acceptMiOfferButton(), not(isPresent())),
  );
