import {
  customerLockKeys,
  exclusively,
} from '@finance/application/service/customer-lock';
import {
  ProformaLinkReader,
  ProformaLinkRow,
} from '@finance/application/service/proforma-link.reader';
import { LinkedProformaNotFound } from '@finance/domain/exceptions/linked-proforma-not-found.exception';
import { LinkedProformaOfAnotherCustomer } from '@finance/domain/exceptions/linked-proforma-of-another-customer.exception';
import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { ProformaLinkCircular } from '@finance/domain/exceptions/proforma-link-circular.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaVoid } from '@finance/domain/exceptions/proforma-void.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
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
import { closesCircle, isReplaced } from '@finance/domain/value/proforma-link';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { UnitOfWork } from '@framework/application';
import { Clock, DisplayNameProvider } from '@framework/domain';
import { Inject } from '@nestjs/common';
import { CommandHandler, ICommandHandler } from '@nestjs/cqrs';

import {
  EndingSources,
  EndingWriteSources,
  endProforma,
  readEndingFacts,
} from '../proforma-ending-write';
import { findProforma, recordForWrite } from '../proforma-write';
import { LinkProformaCommand } from './link-proforma.command';

/**
 * Links a new pro-forma to an old one (area 7b, design §5.4), checked in the
 * contract's order. Before the lock, from the sales data: both pro-formas,
 * and for a replacement what ending the old one depends on. Then, holding
 * the customer's lock — one, both being the same customer's — both records
 * and the links in force. A replacement ends the old one first
 * (`endProforma`: its customer's account, then its record), unless it is
 * void or closed already; then the new one is saved with its link, all in
 * one transaction. An add-on writes the new one alone.
 */
@CommandHandler(LinkProformaCommand)
export class LinkProformaHandler implements ICommandHandler<LinkProformaCommand> {
  private readonly sources: EndingWriteSources;

  constructor(
    @Inject(SALES_DOCUMENTS) salesDocuments: SalesDocuments,
    @Inject(FINANCE_START_DATES) startDates: FinanceStartDates,
    statuses: ProformaStatusRepository,
    settlements: ObligationSettlements,
    accounts: CustomerAccountRepository,
    links: ProformaLinkReader,
    displayNames: DisplayNameProvider,
    clock: Clock,
    unitOfWork: UnitOfWork,
  ) {
    this.sources = {
      salesDocuments,
      startDates,
      statuses,
      settlements,
      accounts,
      links,
      displayNames,
      clock,
      unitOfWork,
    };
  }

  async execute(command: LinkProformaCommand): Promise<void> {
    const { sources } = this;
    const proforma = await findProforma(sources, command.reference);
    const target = await this.targetOf(command.targetReference);
    const facts =
      target !== null && command.kind === 'replacement'
        ? await readEndingFacts(sources, target)
        : null;
    await exclusively(
      sources.unitOfWork,
      customerLockKeys([proforma.customer?.detailCode ?? null]),
      () => this.write(command, proforma, target, facts),
    );
  }

  private async write(
    command: LinkProformaCommand,
    proforma: ProformaSummary,
    target: ProformaSummary | null,
    facts: EndingSources | null,
  ): Promise<void> {
    const { sources } = this;
    const { kind, actorId, expectedVersion, reason } = command;
    const holder = await recordForWrite(sources, proforma, actorId, 'locked');
    holder.record.assertMayLink(expectedVersion, proforma);
    if (target === null) {
      throw new LinkedProformaNotFound(command.targetReference);
    }
    if (target.customer?.detailCode !== proforma.customer?.detailCode) {
      throw new LinkedProformaOfAnotherCustomer(target.reference);
    }
    const old = await recordForWrite(sources, target, actorId, 'locked');
    if (old.record.status() !== command.expectedTargetStatus) {
      throw new ProformaStatusChanged(target.reference);
    }
    assertLinkable(
      command,
      holder.record.reference(),
      old.record,
      await sources.links.inForce(),
    );
    holder.record.linkTo(
      expectedVersion,
      kind,
      target.reference,
      target.number,
      reason,
      holder.context,
    );
    if (facts !== null) {
      const move = old.record.endingWhenReplaced();
      const expected = command.expectedEnding;
      if (move !== null) {
        await endProforma(sources, facts, old.record, old.context, {
          move,
          expectedStatus: command.expectedTargetStatus,
          reason,
          expected,
          replacedBy: proforma,
        });
      } else if (expected.toCredit !== 0n || expected.released !== 0n) {
        throw new ProformaEndingChanged(target.reference);
      }
    }
    await sources.statuses.save(holder.record);
  }

  /** The old one in the sales data now, from the start date on; `null` when it is not there, refused after the new one's own checks. */
  private async targetOf(reference: string): Promise<ProformaSummary | null> {
    const { salesDocuments, startDates } = this.sources;
    const start = startDates.current();
    const target = await salesDocuments.proformaByReference(reference, start);
    return target !== null && start.includes(target.date) ? target : null;
  }
}

/** What the links in force say against this one: no circle, one replacement at a time, no add-on to a void one. */
function assertLinkable(
  { kind }: LinkProformaCommand,
  holder: string,
  old: ProformaStatus,
  inForce: readonly ProformaLinkRow[],
): void {
  const target = old.reference();
  if (closesCircle(inForce, holder, target)) {
    throw new ProformaLinkCircular(holder);
  }
  if (kind === 'replacement' && isReplaced(inForce, target)) {
    throw new ProformaAlreadyReplaced(target);
  }
  if (kind === 'add-on' && old.status() === 'void') {
    throw new ProformaVoid(target);
  }
}
