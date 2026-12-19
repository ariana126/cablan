import {
  Expectation,
  ExpectationDetails,
  ExpectationMet,
  ExpectationNotMet,
  Interaction,
  ListItemNotFoundError,
} from '@serenity-js/core';
import { PlaywrightPage } from '@serenity-js/playwright';
import type { PageElement } from '@serenity-js/web';
import type { Locator } from 'playwright';

/**
 * A phone held upright, for the scenarios that say «… با گوشی …» (issue #160): the width the
 * frontend's accessibility audit grades phones at, so the suite and the audit look at one layout.
 */
export const PHONE_SCREEN = { width: 375, height: 812 } as const;

/**
 * Puts the actor's browser on a phone-sized screen — for this scenario only, since every actor gets
 * a fresh browser context per scenario. Set it before the first page the scenario opens; it holds
 * across navigations, including the `/login` a browser step goes through first.
 *
 * The same narrowly-scoped drop to the native Playwright page as `fake-camera.ts`: Serenity/JS has
 * no viewport interaction.
 */
export const UseAPhoneScreen = (): Interaction =>
  Interaction.where(
    `#actor uses a phone screen (${PHONE_SCREEN.width}×${PHONE_SCREEN.height})`,
    async (actor) => {
      const page = await actor.answer(PlaywrightPage.current());
      const nativePage = await page.nativePage();
      await nativePage.setViewportSize({ ...PHONE_SCREEN });
    },
  );

/**
 * Met when the element is **in view**: its whole box lies inside the viewport, and the element the
 * browser finds at its centre (`document.elementFromPoint`) is the element itself or inside it. The
 * second half is what catches an element that is "visible" by CSS but scrolled out of view inside
 * some scrolling ancestor, or covered by something drawn over it (a bar pinned over the page).
 *
 * Unlike `isVisible()`, the box must fit **whole**, not just its centre: a button half off the
 * bottom of a phone is not within reach. Exactly one element must match; none (not rendered yet)
 * or several is not met, so `WaitUntil` / `Ensure.eventually` keep polling.
 */
export const isInView = (): Expectation<PageElement> => new IsInView();

/** How far a box may poke past the viewport's edge — sub-pixel rounding, nothing a person sees. */
const TOLERANCE_PX = 1;

class IsInView extends Expectation<PageElement> {
  constructor() {
    super('isInView', 'become in view', async (actor, actual) => {
      const inView = await IsInView.isInView(
        await actor.answer(actual),
        TOLERANCE_PX,
      );
      const Outcome = inView ? ExpectationMet : ExpectationNotMet;
      return new Outcome(
        'become in view',
        ExpectationDetails.of('isInView'),
        true,
        inView,
      );
    });
  }

  private static async isInView(
    element: PageElement,
    tolerance: number,
  ): Promise<boolean> {
    let locator: Locator;
    try {
      locator = (await element.nativeElement()) as Locator;
      if ((await locator.count()) !== 1) {
        return false;
      }
    } catch (error) {
      if (error instanceof ListItemNotFoundError) {
        return false;
      }
      throw error;
    }
    return locator.evaluate((node, slack) => {
      const box = node.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) {
        return false;
      }
      const insideTheViewport =
        box.top >= -slack &&
        box.left >= -slack &&
        box.bottom <= window.innerHeight + slack &&
        box.right <= window.innerWidth + slack;
      if (!insideTheViewport) {
        return false;
      }
      const atTheCentre = document.elementFromPoint(
        box.left + box.width / 2,
        box.top + box.height / 2,
      );
      return atTheCentre !== null && node.contains(atTheCentre);
    }, tolerance);
  }
}
