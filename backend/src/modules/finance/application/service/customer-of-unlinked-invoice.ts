import { SalesDocuments } from '@finance/domain/service/sales-documents.port';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

/**
 * An invoice of the customer with a part no pro-forma stands behind, from
 * the start date on, terms or none (area 3b); `undefined` when there is
 * none. One read of the sales data, over every customer: the last resort
 * before `CustomerAccountNotFound`, for a customer nothing else names —
 * the invoice's page links to its account.
 */
export async function unlinkedInvoiceOf(
  salesDocuments: SalesDocuments,
  detailCode: string,
  start: FinanceStartDate,
): Promise<UnlinkedInvoice | undefined> {
  const unlinked = await salesDocuments.invoicesWithoutProformaSince(start);
  return unlinked.find(
    (invoice) =>
      invoice.customer?.detailCode === detailCode &&
      invoice.amount > 0n &&
      start.includes(invoice.date),
  );
}
