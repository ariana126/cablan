import { ProformaInvoiceNotFound } from '@finance/application/exceptions';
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
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeOnProforma } from '../proforma-write';
import { ConvertInvoiceCommand } from './convert-invoice.command';

/**
 * Converts one invoice of a pro-forma into firm obligations (area 3, design
 * §5.3–§5.4): the pro-forma in the sales data now, then the invoice among
 * those it links now (else `ProformaInvoiceNotFound`), then the record's
 * checks in the contract's order. The conversion, its obligations, the
 * version bump and its audit entry commit together; a lost race reads as
 * `ProformaChanged`.
 */
@CommandHandler(ConvertInvoiceCommand)
export class ConvertInvoiceHandler implements ICommandHandler<ConvertInvoiceCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: ConvertInvoiceCommand): Promise<void> {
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
        const invoices = await this.salesDocuments.invoicesOfProforma(
          context.proforma.reference,
          this.startDates.current(),
        );
        const invoice = invoices.find(
          (each) => each.reference === command.invoiceReference,
        );
        if (invoice === undefined) {
          throw new ProformaInvoiceNotFound(
            command.reference,
            command.invoiceReference,
          );
        }
        record.convertInvoice(
          command.expectedVersion,
          invoice,
          command.expectedInvoiceAmount,
          command.request,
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
