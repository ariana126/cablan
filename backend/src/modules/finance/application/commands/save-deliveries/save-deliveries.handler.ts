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
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeOnProforma } from '../proforma-write';
import { SaveDeliveriesCommand } from './save-deliveries.command';

/**
 * Saves a pro-forma's delivery schedule (area 2, design T3, §5.3): checked
 * as `SaveSettlementTermsHandler` checks terms, then for the deliveries'
 * dates and the deliveries the terms name. Once approved, the obligations of
 * a delivery whose date changed go out and come back re-dated, in the same
 * transaction as the schedule and its audit entry.
 */
@CommandHandler(SaveDeliveriesCommand)
export class SaveDeliveriesHandler implements ICommandHandler<SaveDeliveriesCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: SaveDeliveriesCommand): Promise<void> {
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
      'none',
      async ({ record, context }) => {
        record.saveDeliveries(
          command.expectedVersion,
          DeliverySchedule.of(command.deliveries),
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
