import { By, PageElement } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';

/**
 * Lean Page Object for a `mat-select`, the same widget wherever the product classification uses one
 * (the product form, a family's page and its dialogs). Locates only; opening it and picking an
 * option is `common/choose-from-select.ts`.
 *
 * Every «select» of the plan's accessible names is a Material `mat-select`, an ARIA `combobox` named by its `mat-label`, which a click opens — not
 * the typed-into `app-searchable-select`. Once it holds a value its name is the label followed by
 * that value, so the name is matched by its start.
 */
export const SelectsPage = {
  selectNamed: (label: string) =>
    PageElement.located(
      By.role('combobox', {
        name: new RegExp(`^${escapedForARegExp(label)}( .*)?$`),
      }),
    ).describedAs(`«${label}» select`),

  /** An option of whichever select is open: its list is drawn outside the dialog or section. */
  option: (text: string | RegExp) =>
    PageElement.located(
      By.role('option', { name: text, exact: true }),
    ).describedAs(`option «${text}»`),

  /** The list of whichever select is open, in the page until its closing animation has ended. */
  openList: () =>
    PageElement.located(By.role('listbox')).describedAs(
      'list of the open select',
    ),
};
