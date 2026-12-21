/**
 * Which finance page the scenario last opened: a pro-forma's page (areas 1–3) or a customer's
 * account page (area 4). «سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد» is said of both —
 * proforma-status.feature after «… پیش‌فاکتور … را مشاهده می کند» or a move, receipts-and-credit.feature
 * after «… حساب مشتری … را مشاهده می کند» — so it reads the history table of the page the context
 * names. Every step that opens either page sets it: `proforma-status.ts#OpenTheProforma` `proforma`,
 * `receipts-and-credit.ts#OpenTheCustomerAccount` `customer-account`; the finance `Before` hook
 * resets it to `proforma`.
 */
export type FinancePage = 'proforma' | 'customer-account';

let page: FinancePage = 'proforma';

export const theFinancePageOpenedIs = (value: FinancePage): void => {
  page = value;
};

export const theFinancePageOpened = (): FinancePage => page;
