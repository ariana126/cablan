import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeReceiptDecision } from '../receipt-decision-write';
import { AllocateReceiptToSalesCommand } from './allocate-receipt-to-sales.command';

/**
 * Allocates a receipt to sales, holding the customer's lock: version, receipt,
 * not to sales already, then the reason when it was set aside.
 */
@CommandHandler(AllocateReceiptToSalesCommand)
export class AllocateReceiptToSalesHandler implements ICommandHandler<AllocateReceiptToSalesCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountRepository,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: AllocateReceiptToSalesCommand): Promise<void> {
    await writeReceiptDecision(
      {
        salesDocuments: this.salesDocuments,
        startDates: this.startDates,
        accounts: this.accounts,
        displayNames: this.displayNames,
        clock: this.clock,
        unitOfWork: this.unitOfWork,
      },
      command,
      (account, receipt, context) => {
        account.allocateToSales(
          command.expectedVersion,
          command.receiptReference,
          receipt,
          command.reason,
          context,
        );
      },
    );
  }
}
