import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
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
import { UndoConversionCommand } from './undo-conversion.command';

/**
 * Undoes one invoice's conversion on a pro-forma (area 3, design §5.4). The
 * sales data's link to the invoice is **not** required — an invoice Nosa
 * no longer links is exactly what an undo repairs; its number, when Nosa
 * still links it, names it in the audit entry. Whether a return of the
 * invoice's part on this pro-forma is decided (area 7) is read under the customer's lock, which every
 * such decision takes. A lost race reads as
 * `ProformaChanged`.
 */
@CommandHandler(UndoConversionCommand)
export class UndoConversionHandler implements ICommandHandler<UndoConversionCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
    private readonly returnDecisions: ReturnDecisionReader,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: UndoConversionCommand): Promise<void> {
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
        const invoices = await this.salesDocuments.invoicesOfProforma(
          context.proforma.reference,
          this.startDates.current(),
        );
        const number =
          invoices.find((each) => each.reference === command.invoiceReference)
            ?.number ?? null;
        record.undoConversion(
          command.invoiceReference,
          command.expectedVersion,
          command.reason,
          number,
          {
            ...context,
            invoicesWithDecidedReturns:
              await this.returnDecisions.invoicesDecided(
                context.proforma.reference,
                [command.invoiceReference],
              ),
          },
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
