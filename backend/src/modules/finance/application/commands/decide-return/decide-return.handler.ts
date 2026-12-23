import { InvoiceAgreementReader } from '@finance/application/service/invoice-agreement.reader';
import {
  returnableOnInvoice,
  returnableOnProforma,
  sourceOfReturn,
} from '@finance/application/service/return-document';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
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
import {
  ObligationSource,
  sameSource,
} from '@finance/domain/value/account-amounts';
import { ReturnDocument } from '@finance/domain/value/return-decision';
import { ReturnPart } from '@finance/domain/value/return-part';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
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
import { DecideReturnCommand } from './decide-return.command';

/**
 * Decides what a sales return does (area 7, design §5.3), holding the lock
 * of the customer and of the returned invoice — the one its conversion, its
 * terms and its payments take. The return, its document and the receipts are
 * read from the sales data first; every check is the account's. The account
 * is stored before the pro-forma, whose new forecast and history entry name
 * the decision, in the one transaction.
 */
@CommandHandler(DecideReturnCommand)
export class DecideReturnHandler implements ICommandHandler<DecideReturnCommand> {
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

  async execute(command: DecideReturnCommand): Promise<void> {
    const { detailCode, request } = command;
    const found = await this.salesDocuments.returnsByReferences(
      [request.partReference],
      this.startDates.current(),
    );
    const part =
      found.find((each) => each.reference === request.partReference) ?? null;
    const own = part?.customer?.detailCode === detailCode;
    const source = part !== null && own ? sourceOfReturn(part) : null;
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
      detailCode,
      command.actorId,
      {
        sources: source === null ? [] : [source],
        returnedInvoice: own ? part.invoice?.reference : null,
        knownAs: own ? part.customer?.name : undefined,
        // A cheque that paid the document may be another customer's by now.
        concerns: (account) => ({
          receipts: account
            .activeSettlements()
            .flatMap(({ obligation, receiptReference }) =>
              source !== null &&
              obligation !== null &&
              receiptReference !== null &&
              sameSource(obligation.source, source)
                ? [receiptReference]
                : [],
            ),
          obligations: [],
        }),
      },
      (scope) => this.decide(command, part, source, scope),
    );
  }

  private async decide(
    { expectedVersion, request }: DecideReturnCommand,
    part: ReturnPart | null,
    source: ObligationSource | null,
    scope: AccountWriteScope,
  ): Promise<AccountFollowUp | undefined> {
    const { account, context } = scope;
    const record =
      source?.document === 'proforma'
        ? await this.statuses.find(source.reference)
        : null;
    const decision = account.decideReturn(
      expectedVersion,
      request,
      {
        part,
        start: this.startDates.current(),
        document:
          part === null || source === null
            ? null
            : await this.documentOf(part, source, record, scope),
        proforma:
          record === null
            ? null
            : {
                approved: record.status() === 'approved',
                version: record.version(),
              },
      },
      context,
    );
    const { forecast } = decision;
    if (forecast === null || record === null || part === null) return undefined;
    return async () => {
      record.putBackIntoForecast(
        record.version(),
        {
          decisionId: decision.id,
          returnNumber: part.number,
          amount: forecast.amount,
          dueDate: forecast.date,
        },
        context,
      );
      await saveReturnedProforma(this.statuses, record);
    };
  }

  private async documentOf(
    part: ReturnPart,
    source: ObligationSource,
    record: ProformaStatus | null,
    { documentOf, bounceOf }: AccountWriteScope,
  ): Promise<ReturnDocument | null> {
    const invoice = part.invoice!;
    const obligations =
      source.document === 'proforma'
        ? returnableOnProforma(record, invoice)
        : returnableOnInvoice(
            await this.agreements.find(invoice.reference),
            invoice,
          );
    if (obligations === null) return null;
    const document = documentOf(source);
    return {
      source,
      documentNumber: document?.number ?? null,
      customerDetailCode: document?.customerDetailCode ?? null,
      obligations,
      settled: SettledObligations.underLock(
        await this.settlements.activeOn([source]),
      ),
      bounceOf,
    };
  }
}
