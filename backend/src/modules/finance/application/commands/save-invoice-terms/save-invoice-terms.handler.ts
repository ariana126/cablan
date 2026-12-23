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
import { InvoiceTerms } from '@finance/domain/value/invoice-terms';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { writeOnInvoice } from '../invoice-write';
import { SaveInvoiceTermsCommand } from './save-invoice-terms.command';

/**
 * Saves the settlement terms of an invoice no pro-forma stands behind (area
 * 3b, design §5.3): they become firm obligations at once, the former ones
 * taken out. The agreement checks, in the contract's order. The terms, the
 * obligations and the audit entry commit together.
 */
@CommandHandler(SaveInvoiceTermsCommand)
export class SaveInvoiceTermsHandler implements ICommandHandler<SaveInvoiceTermsCommand> {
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

  async execute(command: SaveInvoiceTermsCommand): Promise<void> {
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
      ({ agreement, convertedElsewhere, context }) =>
        agreement.saveTerms(
          {
            version: command.expectedVersion,
            amount: command.expectedAmount,
          },
          InvoiceTerms.of(command.terms),
          command.reason,
          convertedElsewhere,
          context,
        ),
    );
  }
}
