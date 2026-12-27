import { PostTruncateHook } from '@framework/domain';
import { Injectable } from '@nestjs/common';

import { InMemorySalesDocuments } from './in-memory-sales-documents';
import { SettableFinanceStartDates } from './settable-finance-start-dates';

/**
 * Part of the test stack's clean slate: after `POST /testing/truncate` no
 * pro-forma or line of one, invoice, receipt line, cheque or sales return is
 * held, the lines are available, and the start date is `FINANCE_START_DATE`
 * again.
 */
@Injectable()
export class FinanceTestDataReset extends PostTruncateHook {
  constructor(
    private readonly salesDocuments: InMemorySalesDocuments,
    private readonly startDates: SettableFinanceStartDates,
  ) {
    super();
  }

  run(): Promise<void> {
    this.salesDocuments.clear();
    this.startDates.reset();
    return Promise.resolve();
  }
}
