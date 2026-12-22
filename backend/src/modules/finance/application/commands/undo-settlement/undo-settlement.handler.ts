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
import { UndoSettlementCommand } from './undo-settlement.command';

/**
 * Undoes one settlement of a customer's account (area 4, design R7),
 * holding the customer's lock (§5.8): version, the settlement, not undone,
 * the reason, and — moving credit back — the balance now. Its receipt and
 * obligation are named in the audit entry as the sales data has them now.
 */
@CommandHandler(UndoSettlementCommand)
export class UndoSettlementHandler implements ICommandHandler<UndoSettlementCommand> {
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

  async execute(command: UndoSettlementCommand): Promise<void> {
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
          account.concernedBy(command.kind, command.settlementId),
      },
      ({ account, context, describer }) => {
        account.undoSettlement(
          command.expectedVersion,
          command.kind,
          command.settlementId,
          command.reason,
          context,
          describer,
        );
      },
    );
  }
}
