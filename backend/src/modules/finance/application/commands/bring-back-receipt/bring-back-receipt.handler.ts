import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeOnAccount } from '../account-write';
import { BringBackReceiptCommand } from './bring-back-receipt.command';

/**
 * Brings a receipt set aside back (area 4, design R6), holding the
 * customer's lock: version, set aside now, the reason. The sales data need
 * not hold the receipt any more.
 */
@CommandHandler(BringBackReceiptCommand)
export class BringBackReceiptHandler implements ICommandHandler<BringBackReceiptCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly accounts: CustomerAccountRepository,
    private readonly statuses: ProformaStatusRepository,
    private readonly agreements: InvoiceAgreementRepository,
    private readonly agreementRows: InvoiceAgreementReader,
    private readonly settlements: ObligationSettlements,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: BringBackReceiptCommand): Promise<void> {
    await writeOnAccount(
      {
        salesDocuments: this.salesDocuments,
        startDates: this.startDates,
        accounts: this.accounts,
        statuses: this.statuses,
        agreements: this.agreements,
        agreementRows: this.agreementRows,
        settlements: this.settlements,
        displayNames: this.displayNames,
        clock: this.clock,
        unitOfWork: this.unitOfWork,
      },
      command.detailCode,
      command.actorId,
      {
        sources: [],
        concerns: () => ({
          receipts: [command.receiptReference],
          obligations: [],
        }),
      },
      ({ account, context, describer }) => {
        account.bringBack(
          command.expectedVersion,
          command.receiptReference,
          command.reason,
          context,
          describer,
        );
      },
    );
  }
}
