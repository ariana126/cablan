import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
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

import {
  EndingWriteSources,
  writeEnding,
  writeReopening,
} from '../proforma-ending-write';
import { writeOnProforma } from '../proforma-write';
import { MoveProformaCommand } from './move-proforma.command';

/**
 * Moves a pro-forma's status (design §5.1). First the pro-forma must be in
 * the sales data now (series 20, from the start date on) — else
 * `ProformaNotFound`; then the record (or an untouched one) checks the
 * status the user saw, the move, and its reason or approval date — a step
 * back, holding the customer's lock, also no settled obligation (area 4,
 * design §5.7). A void, a close and a reopening (area 7b) hold it too: they
 * may write the customer's account in the same transaction
 * (`proforma-ending-write.ts`). The save
 * refuses a lost update — someone else's move committed since the record
 * was read — as `ProformaStatusChanged`, and writes the move and its audit
 * entry together.
 */
@CommandHandler(MoveProformaCommand)
export class MoveProformaHandler implements ICommandHandler<MoveProformaCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly settlements: ObligationSettlements,
    private readonly accounts: CustomerAccountRepository,
    private readonly links: ProformaLinkReader,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: MoveProformaCommand): Promise<void> {
    const { reference, actorId, expectedStatus, reason, move } = command;
    const sources: EndingWriteSources = {
      salesDocuments: this.salesDocuments,
      startDates: this.startDates,
      statuses: this.statuses,
      settlements: this.settlements,
      accounts: this.accounts,
      links: this.links,
      displayNames: this.displayNames,
      clock: this.clock,
      unitOfWork: this.unitOfWork,
    };
    switch (move) {
      case 'approve': {
        await writeOnProforma(
          sources,
          reference,
          actorId,
          'none',
          async ({ record, context }) => {
            record.approve(expectedStatus, command.approvalDate, context);
            await this.statuses.save(record);
          },
        );
        return;
      }
      case 'step-back': {
        await writeOnProforma(
          sources,
          reference,
          actorId,
          'customer',
          async ({ record, context }) => {
            record.stepBack(expectedStatus, reason, context);
            await this.statuses.save(record);
          },
        );
        return;
      }
      case 'void':
      case 'close': {
        await writeEnding(sources, reference, actorId, {
          move,
          expectedStatus,
          reason,
          expected: command.expectedEnding,
          replacedBy: null,
        });
        return;
      }
      case 'reopen': {
        await writeReopening(sources, reference, actorId, {
          expectedStatus,
          reason,
        });
        return;
      }
    }
  }
}
