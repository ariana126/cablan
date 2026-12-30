import { Answerable, d, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { Click, Key, PageElement, Press } from '@serenity-js/web';
import { SelectsPage } from '../ui/selects';
import { isGone } from './is-gone';
import { WaitUntil } from './polling';

const OpenAndPick = (
  select: Answerable<PageElement>,
  option: string | RegExp,
): Task =>
  Task.where(
    `#actor picks "${option}"`,
    WaitUntil(select, isPresent()),
    Click.on(select),
    // Present, not visible: a long list scrolls, and `isVisible()` never finds an option outside it.
    WaitUntil(SelectsPage.option(option), isPresent()),
    Click.on(SelectsPage.option(option)),
  );

/**
 * Opens a `mat-select`, picks `option` by its exact text (or by a pattern of it), and waits until the list has closed.
 *
 * The list itself is waited for, since neither of the nearer signs proves it closed: a chosen option
 * may leave the choices at once («افزودن ویژگی»), and `aria-expanded` turns false as the closing
 * animation starts. A select clicked during that animation ends up closed, or offers an option that
 * vanishes under the click.
 */
export const ChooseFromSelect = (
  select: Answerable<PageElement>,
  option: string | RegExp,
): Task =>
  Task.where(
    `#actor chooses "${option}"`,
    OpenAndPick(select, option),
    WaitUntil(SelectsPage.openList(), isGone()),
  );

/** The same for a multiple `mat-select`, whose list stays open after a pick: Escape closes it. */
export const ChooseFromMultipleSelect = (
  select: Answerable<PageElement>,
  option: string,
): Task =>
  Task.where(
    d`#actor chooses "${option}", among others`,
    OpenAndPick(select, option),
    Press.the(Key.Escape),
    WaitUntil(SelectsPage.openList(), isGone()),
  );
