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
import { ReturnDecisionView } from '@finance/domain/value/return-decision';
import { ReturnPart } from '@finance/domain/value/return-part';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import {
  AccountFollowUp,
  AccountWriteScope,
  writeOnAccount,
} from '../account-write';
import { saveReturnedProforma } from '../save-returned-proforma';
import { UndoReturnCommand } from './undo-return.command';

/**
 * Undoes a return decision whole, with a reason (area 7, design §5.4),
 * holding the lock of the customer and of the returned invoice. Nothing of
 * the sales data is required: the return and its pro-forma may both be gone
 * from it, and the pro-forma is loaded by the reference the decision kept —
 * only when the decision put goods back into its forecast.
 */
@CommandHandler(UndoReturnCommand)
export class UndoReturnHandler implements ICommandHandler<UndoReturnCommand> {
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

  async execute(command: UndoReturnCommand): Promise<void> {
    const stored = await this.accounts.find(command.detailCode);
    const decision =
      stored
        ?.returnDecisions()
        .find((each) => each.id === command.decisionId) ?? null;
    const part = await this.partOf(decision);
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
        returnedInvoice: decision?.invoiceReference,
        knownAs:
          part?.customer?.detailCode === command.detailCode
            ? part.customer.name
            : undefined,
      },
      (scope) => this.undo(command, decision, part, scope),
    );
  }

  /** The return as the sales data has it now, to name it. */
  private async partOf(
    decision: ReturnDecisionView | null,
  ): Promise<ReturnPart | null> {
    if (decision === null) return null;
    const { partReference } = decision;
    const found = await this.salesDocuments.returnsByReferences(
      [partReference],
      this.startDates.current(),
    );
    return found.find((each) => each.reference === partReference) ?? null;
  }

  private async undo(
    command: UndoReturnCommand,
    decision: ReturnDecisionView | null,
    part: ReturnPart | null,
    { account, context }: AccountWriteScope,
  ): Promise<AccountFollowUp | undefined> {
    const { decisionId, expectedProformaVersion } = command;
    const proformaReference =
      decision === null || decision.forecast === null
        ? null
        : decision.proformaReference;
    const record =
      proformaReference === null
        ? null
        : await this.statuses.find(proformaReference);
    const undone = account.undoReturn(
      command.expectedVersion,
      decisionId,
      command.reason,
      {
        part,
        proforma:
          record === null
            ? null
            : {
                expectedVersion: expectedProformaVersion,
                version: record.version(),
              },
        forecastConverted:
          record?.returnedForecastConverted(decisionId) ?? false,
      },
      context,
    );
    if (record === null) return undefined;
    return async () => {
      record.takeBackFromForecast(
        record.version(),
        decisionId,
        undone.undo!.reason,
        context,
      );
      await saveReturnedProforma(this.statuses, record);
    };
  }
}
