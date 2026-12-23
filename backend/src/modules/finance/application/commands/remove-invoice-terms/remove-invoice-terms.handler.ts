import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeOnInvoice } from '../invoice-write';
import { RemoveInvoiceTermsCommand } from './remove-invoice-terms.command';

/**
 * Removes an invoice's settlement terms, with a reason (area 3b, design
 * §5.3) — also of an invoice the sales data no longer holds: its obligations
 * go out of the totals, kept.
 */
@CommandHandler(RemoveInvoiceTermsCommand)
export class RemoveInvoiceTermsHandler implements ICommandHandler<RemoveInvoiceTermsCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly agreements: InvoiceAgreementRepository,
    private readonly settlements: ObligationSettlements,
    private readonly conversions: InvoiceConversionReader,
    private readonly returnDecisions: ReturnDecisionReader,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: RemoveInvoiceTermsCommand): Promise<void> {
    await writeOnInvoice(
      {
        salesDocuments: this.salesDocuments,
        startDates: this.startDates,
        agreements: this.agreements,
        settlements: this.settlements,
        conversions: this.conversions,
        returnDecisions: this.returnDecisions,
        displayNames: this.displayNames,
        clock: this.clock,
        unitOfWork: this.unitOfWork,
      },
      command.reference,
      command.actorId,
      ({ agreement, context }) =>
        agreement.removeTerms(command.expectedVersion, command.reason, context),
    );
  }
}
