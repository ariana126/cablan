import {
  customerLockKeys,
  exclusively,
} from '@finance/application/service/customer-lock';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import {
  FINANCE_START_DATES,
  type FinanceStartDates,
} from '@finance/domain/service/finance-start-dates.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import {
  SALES_DOCUMENTS,
  type SalesDocuments,
} from '@finance/domain/service/sales-documents.port';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import { RemoveProformaLinkCommand } from './remove-proforma-link.command';

/**
 * Removes the link a pro-forma holds (area 7b, design §5.4), changing
 * neither one's status. Neither has to be in the sales data still: they are
 * read, before the lock, only to name them in the audit log and to take the
 * lock of the customer it knows them by, so a reopening of the old one
 * waits for the removal or is refused before it. With neither there, the
 * save's own version check is what guards the record.
 */
@CommandHandler(RemoveProformaLinkCommand)
export class RemoveProformaLinkHandler implements ICommandHandler<RemoveProformaLinkCommand> {
  constructor(
    @Inject(SALES_DOCUMENTS) private readonly salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) private readonly startDates: FinanceStartDates,
    private readonly statuses: ProformaStatusRepository,
    private readonly displayNames: DisplayNameProvider,
    private readonly clock: Clock,
    private readonly unitOfWork: UnitOfWork,
  ) {}

  async execute(command: RemoveProformaLinkCommand): Promise<void> {
    const { actorId, expectedVersion, reason } = command;
    const proforma = await this.held(command.reference);
    // By the source's own key, as the link was saved; as asked once it is gone.
    const reference = proforma?.reference ?? command.reference;
    const before = await this.statuses.find(reference);
    const targetReference = before?.link()?.targetReference;
    const target =
      targetReference === undefined ? null : await this.held(targetReference);
    await exclusively(
      this.unitOfWork,
      customerLockKeys(
        [proforma, target].map((each) => each?.customer?.detailCode ?? null),
      ),
      async () => {
        const record =
          (await this.statuses.find(reference)) ??
          ProformaStatus.untouched(reference);
        const linked = record.link()?.targetReference;
        record.removeLink(
          expectedVersion,
          reason,
          {
            by: {
              userId: actorId.asString(),
              name: await this.displayNames.getName(actorId),
            },
            at: this.clock.now(),
          },
          {
            number: proforma?.number ?? null,
            customerName: proforma?.customer?.name ?? null,
            targetNumber:
              linked === targetReference ? (target?.number ?? null) : null,
          },
        );
        await this.statuses.save(record);
      },
    );
  }

  /** The pro-forma in the sales data now, from the start date on; `null` when it is not there. */
  private async held(reference: string): Promise<ProformaSummary | null> {
    const start = this.startDates.current();
    const proforma = await this.salesDocuments.proformaByReference(
      reference,
      start,
    );
    return proforma !== null && start.includes(proforma.date) ? proforma : null;
  }
}
