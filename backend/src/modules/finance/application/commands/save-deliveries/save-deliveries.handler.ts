import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { DeliverySchedule } from '@finance/domain/value/delivery-schedule';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { loadProformaForWrite } from '../proforma-write';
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
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
  ) {}

  async execute(command: SaveDeliveriesCommand): Promise<void> {
    const { record, context } = await loadProformaForWrite(
      {
        salesDocuments: this.salesDocuments,
        startDates: this.startDates,
        statuses: this.statuses,
        displayNames: this.displayNames,
        clock: this.clock,
      },
      command.reference,
      command.actorId,
    );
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
  }
}
