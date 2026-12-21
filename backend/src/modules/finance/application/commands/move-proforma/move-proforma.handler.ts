import {
  ProformaStatus,
  ProformaWriteContext,
  takesEveryObligationOut,
} from '@finance/domain/proforma-status.aggregate';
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
import { ProformaMoveName } from '@finance/domain/value/proforma-status-name';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { ProformaWriteLock, writeOnProforma } from '../proforma-write';
import { MoveProformaCommand } from './move-proforma.command';

/**
 * Moves a pro-forma's status (design §5.1). First the pro-forma must be in
 * the sales data now (series 20, from the start date on) — else
 * `ProformaNotFound`; then the record (or an untouched one) checks the
 * status the user saw, the move, and its reason or approval date — a step
 * back or a void, holding the customer's lock, also no settled obligation
 * (area 4, design §5.7). The save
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
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: MoveProformaCommand): Promise<void> {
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
      lockFor(command.move),
      async ({ record, context }) => {
        applyMove(record, command, context);
        await this.statuses.save(record);
      },
    );
  }
}

/**
 * A move taking every obligation out holds the pro-forma customer's lock
 * (area 4, design §5.8), so it decides on settlements read under it; the
 * other moves create obligations or leave firm ones owed, and need none.
 */
function lockFor(move: ProformaMoveName): ProformaWriteLock {
  return takesEveryObligationOut(move) ? 'customer' : 'none';
}

function applyMove(
  status: ProformaStatus,
  command: MoveProformaCommand,
  context: ProformaWriteContext,
): void {
  const { expectedStatus, reason } = command;
  switch (command.move) {
    case 'approve': {
      status.approve(expectedStatus, command.approvalDate, context);
      return;
    }
    case 'step-back': {
      status.stepBack(expectedStatus, reason, context);
      return;
    }
    case 'void': {
      status.voidProforma(expectedStatus, reason, context);
      return;
    }
    case 'close': {
      status.close(expectedStatus, reason, context);
      return;
    }
    case 'reopen': {
      status.reopen(expectedStatus, reason, context);
      return;
    }
  }
}
