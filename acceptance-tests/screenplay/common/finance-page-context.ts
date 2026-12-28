/**
 * Which finance page the scenario last opened: a pro-forma's page (areas 1–3), a customer's
 * account page (area 4), a sales invoice's page (area 3b) or a receipt's history on «دریافت
 * پرداخت». «سابقه آن از جدیدترین به قدیمی ترین به صورت زیر باشد» is said of each —
 * proforma-status.feature after «… پیش‌فاکتور … را مشاهده می کند» or a move, receipts-and-credit.feature
 * after «… حساب مشتری … را مشاهده می کند», invoices-without-proforma.feature after «… فاکتور … را
 * مشاهده می کند» — so it reads the history table of the page the context
 * names. Every step that opens such a page sets it: `proforma-status.ts#OpenTheProforma` `proforma`,
 * `receipts-and-credit.ts#OpenTheCustomerAccount` `customer-account`,
 * `invoices-without-proforma.ts#OpenTheInvoice` `invoice`,
 * `receipt-triage.ts#viewTheReceiptHistory` `receipt-triage`; the finance `Before` hook
 * resets it to `proforma`.
 */
export type FinancePage =
  'proforma' | 'customer-account' | 'invoice' | 'receipt-triage';

let page: FinancePage = 'proforma';

export const theFinancePageOpenedIs = (value: FinancePage): void => {
  page = value;
};

export const theFinancePageOpened = (): FinancePage => page;
