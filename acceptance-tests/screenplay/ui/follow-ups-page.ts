import { By, PageElement } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';
import { selectIn } from './proforma-page';

const FOLLOW_UPS = 'پیگیری‌ها';

/** A group's title, «<label>: <count> مورد، <amount> ریال», whatever its count and amount. */
const titleOf = (label: string) =>
  new RegExp(`^\\s*${escapedForARegExp(label)}: ?[0-9۰-۹]+ مورد،`);

const content = () =>
  PageElement.located(By.role('main')).describedAs('follow-ups page');

/** A group's content, a `region` named by its title and there for role locators only while open. */
const groupContent = (label: string) =>
  PageElement.located(By.role('region', { name: titleOf(label) })).describedAs(
    `content of the group «${label}»`,
  );

const groupTable = (label: string) =>
  PageElement.located(By.role('table', { name: label, exact: true }))
    .of(groupContent(label))
    .describedAs(`«${label}» table`);

/**
 * Lean Page Object for `/finance/follow-ups`, «پیگیری‌ها» under «مالی» (finance area 8). Locates
 * elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/finance/follow-up.ts`.
 *
 * ASSUMPTION — the page is built in parallel to this file: every locator is the contract pinned in
 * `docs/superpowers/plans/2026-12-22-finance-follow-up.md` ("UI"), read the way the existing finance
 * pages' markup turned out, not yet confirmed by a suite run.
 */
export const FollowUpsPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: FOLLOW_UPS, level: 1, exact: true }),
    ).describedAs('follow-ups heading'),

  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'follow-ups loading indicator',
    ),

  alert: () =>
    PageElement.located(By.role('alert')).describedAs('follow-ups alert'),

  /** ASSUMPTION: an `app-searchable-select`, a typed-into `combobox` named by its label. */
  customerField: () =>
    PageElement.located(
      By.role('combobox', { name: 'مشتری', exact: true }),
    ).describedAs('«مشتری» field'),

  /** ASSUMPTION: an option starts with the customer's name; the detail code may follow it. */
  customerOption: (name: string) =>
    PageElement.located(
      By.role('option', {
        name: new RegExp(`^\\s*${escapedForARegExp(name)}(\\s|$)`),
      }),
    ).describedAs(`customer option «${name}»`),

  /** ASSUMPTION: a plain `mat-select`, holding «همه» until a kind is chosen. */
  kindSelect: () => selectIn(content(), 'نوع'),

  /**
   * Every group's title at once, in the page's order (`common/texts-at-once.ts`). ASSUMPTION: each
   * is a `mat-expansion-panel-header`. Structural, ungated.
   */
  everyGroupTitle: () =>
    PageElement.located(By.css('mat-expansion-panel-header'))
      .of(content())
      .describedAs('all group titles'),

  /** The button that opens a group; whether it is open is its `aria-expanded`. */
  groupTitle: (label: string) =>
    PageElement.located(By.role('button', { name: titleOf(label) }))
      .of(content())
      .describedAs(`title of the group «${label}»`),

  groupContent,

  /** Every header and cell of a group's table, to be read at once. Structural, ungated. */
  everyHeaderOf: (label: string) =>
    PageElement.located(By.css('thead th'))
      .of(groupTable(label))
      .describedAs(`all «${label}» column headers`),

  everyCellOf: (label: string) =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(groupTable(label))
      .describedAs(`all «${label}» cells`),

  /** Shown instead of the groups when nothing needs anyone. */
  nothingMessage: () =>
    PageElement.located(
      By.cssContainingText('p', 'موردی برای پیگیری نیست'),
    ).describedAs('no follow-ups message'),
};
