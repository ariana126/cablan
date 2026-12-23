import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';
import { CustomerAccountPage } from './customer-account-page';
import { jalaliDateIn } from './proforma-page';

/**
 * Lean Page Objects for what finance area 7 adds: the account page's decision dialog and what the
 * pro-forma's and the invoice's pages say of a return. The table «مرجوعی‌ها», its buttons and the
 * undo dialog are read through `CustomerAccountPage`, by name.
 *
 * ASSUMPTION: the pages are built in parallel to this file, so every locator is the contract pinned
 * in `docs/superpowers/plans/2026-12-22-finance-sales-returns.md` ("UI names"), not yet confirmed by
 * a suite run.
 */
const FORECAST_AMOUNT = 'مبلغ پیش‌بینی (ریال)';

/** The decision dialog, named as the button that opens it. */
export const ReturnDecisionDialog = {
  /**
   * ASSUMPTION: the obligations are the dialog's one native table, with the columns «تعهد»,
   * «سررسید», «باقی‌مانده» and «کسر», this last holding the input. The contract names only the
   * inputs. Structural, ungated.
   */
  headers: (dialog: Answerable<PageElement>) =>
    PageElements.located(By.css('thead th'))
      .of(dialog)
      .describedAs('proposed reduction headers'),

  rows: (dialog: Answerable<PageElement>) =>
    PageElements.located(By.css('tbody tr'))
      .of(dialog)
      .describedAs('proposed reduction rows'),

  /** «کسر از <obligation title>». */
  reductionField: (dialog: Answerable<PageElement>, obligation: string) =>
    CustomerAccountPage.amountField(dialog, `کسر از ${obligation}`),

  /** Not there when the goods can't go back to forecast. */
  forecastCheckbox: (dialog: Answerable<PageElement>) =>
    PageElement.located(
      By.role('checkbox', {
        name: 'کالا دوباره فروخته می‌شود؛ به پیش‌بینی برگردد',
        exact: true,
      }),
    )
      .of(dialog)
      .describedAs('back to forecast checkbox'),

  forecastAmountField: (dialog: Answerable<PageElement>) =>
    CustomerAccountPage.amountField(dialog, FORECAST_AMOUNT),

  forecastDateField: (dialog: Answerable<PageElement>) =>
    jalaliDateIn(dialog, 'تاریخ پیش‌بینی'),
};

/** Every «تعیین تکلیف مرجوعی …» button of the account page, to be read at once. */
export const everyDecideButton = () =>
  PageElement.located(
    By.role('button', { name: /^تعیین تکلیف مرجوعی/ }),
  ).describedAs('decide buttons');

/**
 * ASSUMPTION: the sentence «مرجوعی: …» is itself the link to the customer's account. It is found by
 * its address and first word, since the page may write its digits in Persian. Structural, ungated.
 */
export const returnLink = () =>
  PageElement.located(
    By.cssContainingText('a[href*="/finance/customer-accounts/"]', 'مرجوعی'),
  ).describedAs('link of the return');
