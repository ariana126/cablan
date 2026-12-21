import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { SettlementTerms } from '@finance/domain/value/settlement-terms';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeOnProforma } from '../proforma-write';
import { SaveSettlementTermsCommand } from './save-settlement-terms.command';

/**
 * Saves a pro-forma's settlement terms (area 2, design §5): the pro-forma
 * must be in the sales data now (else `ProformaNotFound`); the record then
 * checks the version, the status, the reason and the terms against the
 * final amount now, and takes its obligations out and derives fresh ones
 * once approved. A save that lost the race to another write on the record
 * is refused as `ProformaChanged`, like a stale version. The terms, the
 * obligations and the audit entry commit together.
 */
@CommandHandler(SaveSettlementTermsCommand)
export class SaveSettlementTermsHandler implements ICommandHandler<SaveSettlementTermsCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: SaveSettlementTermsCommand): Promise<void> {
    await writeOnProforma(
      {
        salesDocuments: this.salesDocuments,
        startDates: this.startDates,
        statuses: this.statuses,
        settlements: this.settlements,
        displayNames: this.displayNames,
        clock: this.clock,
        unitOfWork: this.unitOfWork,
      },
      command.reference,
      command.actorId,
      'customer',
      async ({ record, context }) => {
        record.saveTerms(
          command.expectedVersion,
          SettlementTerms.of(command.terms),
          command.reason,
          context,
        );
        try {
          await this.statuses.save(record);
        } catch (error) {
          if (error instanceof ProformaStatusChanged) {
            throw new ProformaChanged(record.reference());
          }
          throw error;
        }
      },
    );
  }
}
