import { ProformaNotFound } from '@finance/application/exceptions';
import {
  ProformaMoveContext,
  ProformaStatus,
} from '@finance/domain/proforma-status.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { MoveProformaCommand } from './move-proforma.command';

/**
 * Moves a pro-forma's status (design §5.1). First the pro-forma must be in
 * the sales data now (series 20, from the start date on) — else
 * `ProformaNotFound`; then the record (or an untouched one) checks the
 * status the user saw, the move, and its reason or approval date. The save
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
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
  ) {}

  async execute(command: MoveProformaCommand): Promise<void> {
    const start = this.startDates.current();
    const proforma = await this.salesDocuments.proformaByReference(
      command.reference,
      start,
    );
    if (proforma === null || !start.includes(proforma.date)) {
      throw new ProformaNotFound(command.reference);
    }
    // The record is keyed by the source's own key, never the value asked
    // for: a source may find one pro-forma under several spellings of its key.
    const status =
      (await this.statuses.find(proforma.reference)) ??
      ProformaStatus.untouched(proforma.reference);
    const context: ProformaMoveContext = {
      proforma,
      by: {
        userId: command.actorId.asString(),
        name: await this.displayNames.getName(command.actorId),
      },
      at: this.clock.now(),
    };
    applyMove(status, command, context);
    await this.statuses.save(status);
  }
}

function applyMove(
  status: ProformaStatus,
  command: MoveProformaCommand,
  context: ProformaMoveContext,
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
