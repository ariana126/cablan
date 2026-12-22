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
import { ReturnChequeCommand } from './return-cheque.command';

/**
 * Returns a bounced cheque to unpaid (area 5), holding the customer's lock:
 * version, receipt, its bounce in force, something active from it, the
 * reason, the credit it brought not spent — then every settlement from it
 * undone together. The obligations are named in the audit entry as the
 * sales data has them now.
 */
@CommandHandler(ReturnChequeCommand)
export class ReturnChequeHandler implements ICommandHandler<ReturnChequeCommand> {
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

  async execute(command: ReturnChequeCommand): Promise<void> {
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
        concerns: (account) =>
          account.concernedByReturnOf(command.receiptReference),
      },
      ({ account, context, receipt, describer }) => {
        account.returnChequeToUnpaid(
          command.expectedVersion,
          command.receiptReference,
          receipt(command.receiptReference),
          command.reason,
          describer,
          context,
        );
      },
    );
  }
}
