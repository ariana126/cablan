import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import {
  statementState,
  statementTotals,
} from '@finance/domain/value/customer-statement';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';

import {
  CustomerStatementReading,
  StatementRowReading,
} from './customer-account.read-model';

/** A customer's statement on `today` (area 8), its `rows` in the order given, and its invoices with an unlinked part and no terms in force. */
export function customerStatement(
  rows: readonly Omit<StatementRowReading, 'state'>[],
  invoicesWithoutTerms: readonly UnlinkedInvoice[],
  today: CalendarDate,
): CustomerStatementReading {
  return {
    rows: rows.map((row) => ({ ...row, state: statementState(row, today) })),
    ...statementTotals(rows, today),
    invoicesWithoutTerms: {
      count: invoicesWithoutTerms.length,
      amount: invoicesWithoutTerms.reduce(
        (total, invoice) => total + invoice.amount,
        0n,
      ),
    },
  };
}
