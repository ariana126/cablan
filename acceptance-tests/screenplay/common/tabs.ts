import { Answerable, Task } from '@serenity-js/core';
import { equals, isPresent } from '@serenity-js/assertions';
import { Attribute, Click, PageElement } from '@serenity-js/web';
import { WaitUntil } from './polling';

/**
 * The two moves a Material `mat-tab-group` asks of a visitor (issue #157's equipment folders): open
 * a tab, and see which one is open. A tab is open when its `aria-selected` is `"true"`. Only the
 * open tab's content is in the page (Material detaches the others' elements), so whatever a task
 * reads after opening a tab it still waits for, as it would after a navigation.
 */

/**
 * Clicks `tab` once it is drawn, and waits until it is the open one. Present, not visible: an
 * action further down the page (a row of a long sheet) can leave the tab bar scrolled out of view,
 * where `isVisible()`'s hit-test never passes; `Click.on` scrolls it back.
 */
export const OpenTheTab = (
  description: string,
  tab: Answerable<PageElement>,
): Task =>
  Task.where(
    description,
    WaitUntil(tab, isPresent()),
    Click.on(tab),
    WaitUntil(Attribute.called('aria-selected').of(tab), equals('true')),
  );

/** Waits until `tab` is drawn and is the open one — clicking nothing. */
export const EnsureTheTabIsOpen = (
  description: string,
  tab: Answerable<PageElement>,
): Task =>
  Task.where(
    description,
    WaitUntil(tab, isPresent()),
    WaitUntil(Attribute.called('aria-selected').of(tab), equals('true')),
  );
