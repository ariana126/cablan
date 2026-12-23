import { By, PageElement } from '@serenity-js/web';
import { escapedForARegExp } from '../common/text-patterns';
import {
  JalaliDateTimeField,
  JalaliDateTimeFieldElements,
} from './jalali-datetime-field';
import { selectIn } from './proforma-page';

const CHEQUES = 'چک‌های دریافتی';

const content = () =>
  PageElement.located(By.role('main')).describedAs('cheque list page');

const table = () =>
  PageElement.located(
    By.role('table', { name: CHEQUES, exact: true }),
  ).describedAs('cheque list table');

/** ASSUMPTION: an `app-jalali-datetime-field` without a time, bound name = label. */
const dateField = (label: string): JalaliDateTimeFieldElements =>
  JalaliDateTimeField.labelled({
    dateLabel: label,
    timeLabel: `ساعت ${label}`,
    boundName: label,
  });

/**
 * Lean Page Object for `/finance/cheques`, «چک‌های دریافتی» under «مالی» (finance area 8). Locates
 * elements and reports what they say — nothing else; the behaviour lives in
 * `screenplay/finance/cheque-list.ts`.
 *
 * ASSUMPTION — the page is built in parallel to this file: every locator is the contract pinned in
 * `docs/superpowers/plans/2026-12-22-finance-follow-up.md` ("UI"), read the way the existing finance
 * pages' markup turned out, not yet confirmed by a suite run.
 */
export const ChequesPage = {
  heading: () =>
    PageElement.located(
      By.role('heading', { name: CHEQUES, level: 1, exact: true }),
    ).describedAs('cheque list heading'),

  loadingIndicator: () =>
    PageElement.located(By.css('[role="progressbar"]')).describedAs(
      'cheque list loading indicator',
    ),

  alert: () =>
    PageElement.located(By.role('alert')).describedAs('cheque list alert'),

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

  dueFromField: () => dateField('سررسید از'),
  dueToField: () => dateField('سررسید تا'),

  /**
   * «پاک کردن بازه».
   */
  clearRangeButton: () =>
    PageElement.located(
      By.role('button', { name: 'پاک کردن بازه', exact: true }),
    )
      .of(content())
      .describedAs('clear range button'),

  /** ASSUMPTION: a plain `mat-select`, holding «همه» until a state is chosen. */
  stateSelect: () => selectIn(content(), 'وضعیت چک'),

  /** Every header and cell of the list, to be read at once. Structural, ungated. */
  everyHeader: () =>
    PageElement.located(By.css('thead th'))
      .of(table())
      .describedAs('all cheque list column headers'),

  everyCell: () =>
    PageElement.located(By.css('tbody td, tbody th'))
      .of(table())
      .describedAs('all cheque list cells'),

  /** Shown when no cheque answers the filters. */
  noChequesMessage: () =>
    PageElement.located(
      By.cssContainingText('p', 'چکی با این مشخصات یافت نشد'),
    ).describedAs('no cheques message'),

  /** Everything the page says — for its totals and its sentences, which have no name. */
  content,
};
