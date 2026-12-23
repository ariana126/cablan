import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { DomainEventDispatcher } from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';

import {
  conversionRow,
  conversionUndo,
  deliveryRow,
  linkRemoval,
  linkRow,
  obligationRow,
  obligationState,
  PROFORMA_RECORD_INCLUDE,
  shrinkRows,
  termRow,
  toDateColumn,
  toState,
} from './proforma-status.mapper';
import { isUniqueViolation } from './unique-violation';

/**
 * Pro-forma records in `proforma_status`, their history in
 * `proforma_status_move` and (area 2) their terms, deliveries and
 * obligations in `proforma_settlement_term`, `proforma_delivery` (both
 * replaced whole on each save) and `proforma_obligation` (each inserted once,
 * then only taken out), and (area 3) its conversions in
 * `proforma_invoice_conversion` with their shrinks in
 * `proforma_conversion_shrink` (each inserted once, then only undone), and
 * (area 7b) its links in `proforma_link` (inserted once, then only removed).
 * Not a `PrismaEntityRepository`: a save is a
 * conditional write, not an upsert. The row's `version` is its number of
 * history entries (every write appends one); a save inserts the row (a first move) or updates it only where the
 * version is still the one loaded, then appends the new moves — so of two
 * moves racing on one pro-forma, the later commit finds the insert taken
 * (unique violation) or the update matching nothing, and is refused as
 * `ProformaStatusChanged`. A move and a forecast of a return decision (area
 * 7) name it by a foreign key: a write touching both records saves the
 * customer's account first. The write and its events' handlers (the audit
 * entry) share one transaction (ADR 0007). Everything on `txHost.tx`.
 */
@Injectable()
export class PrismaProformaStatusRepository extends ProformaStatusRepository {
  constructor(
    private readonly txHost: TransactionHost<
      TransactionalAdapterPrisma<PrismaService>
    >,
    private readonly dispatcher: DomainEventDispatcher,
  ) {
    super();
  }

  async find(reference: string): Promise<ProformaStatus | null> {
    const row = await this.txHost.tx.proformaStatusRecord.findUnique({
      where: { reference },
      include: PROFORMA_RECORD_INCLUDE,
    });
    return row ? ProformaStatus.fromPersistence(toState(row)) : null;
  }

  async save(status: ProformaStatus): Promise<void> {
    const newMoves = status.movesSinceLoad();
    if (newMoves.length === 0) return;
    await this.txHost.withTransaction(async () => {
      try {
        await this.writeRecord(status);
        await this.txHost.tx.proformaStatusMove.createMany({
          data: newMoves.map((move, index) => ({
            reference: status.reference(),
            position: status.loadedMoveCount() + index,
            move: move.move,
            fromStatus: move.fromStatus,
            toStatus: move.toStatus,
            byUserId: move.by.userId,
            byName: move.by.name,
            occurredAt: move.at,
            reason: move.reason,
            approvalDate: toDateColumn(move.approvalDate),
            invoiceReference: move.invoiceReference,
            returnDecisionId: move.returnDecisionId ?? null,
            linkedReference: move.linkedReference ?? null,
          })),
        });
        await this.writeLinks(status);
        await this.writeConversions(status);
        await this.writeSettlement(status);
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ProformaStatusChanged(status.reference());
        }
        throw error;
      }
      await this.dispatcher.dispatch(status.releaseEvents());
    });
  }

  /**
   * The terms and deliveries, replaced whole: the row's version guard above
   * already made this save the only one at this version, so nothing else is
   * writing them. Obligations are never deleted: the new ones are inserted
   * after those stored, and those a write took out are updated — only from
   * active, so a row never comes back.
   */
  private async writeSettlement(status: ProformaStatus): Promise<void> {
    const reference = status.reference();
    const where = { reference };
    await this.txHost.tx.proformaSettlementTerm.deleteMany({ where });
    await this.txHost.tx.proformaDelivery.deleteMany({ where });
    const terms = status.settlementTerms()?.list() ?? [];
    await this.txHost.tx.proformaSettlementTerm.createMany({
      data: terms.map((term, position) => termRow(reference, term, position)),
    });
    await this.txHost.tx.proformaDelivery.createMany({
      data: status
        .deliveries()
        .list()
        .map((delivery) => deliveryRow(reference, delivery)),
    });
    for (const obligation of status.obligationsTakenOutSinceLoad()) {
      const { count } = await this.txHost.tx.proformaObligation.updateMany({
        where: { id: obligation.id.asString(), reference, state: 'active' },
        data: obligationState(obligation),
      });
      if (count === 0) {
        throw new Error(
          `Obligation ${obligation.id.asString()} of ${reference} was not active in the store`,
        );
      }
    }
    const stored =
      status.obligations().length - status.obligationsSinceLoad().length;
    await this.txHost.tx.proformaObligation.createMany({
      data: status
        .obligationsSinceLoad()
        .map((obligation, index) =>
          obligationRow(reference, obligation, stored + index),
        ),
    });
  }

  /**
   * (Area 3) the conversions made since the load, inserted after those
   * stored with their shrinks — before the obligations, which name them —
   * and those undone since, updated only while not undone in the store.
   */
  private async writeConversions(status: ProformaStatus): Promise<void> {
    const reference = status.reference();
    const made = status.conversionsSinceLoad();
    const stored = status.conversions().length - made.length;
    await this.txHost.tx.proformaInvoiceConversion.createMany({
      data: made.map((conversion, index) =>
        conversionRow(reference, conversion, stored + index),
      ),
    });
    await this.txHost.tx.proformaConversionShrink.createMany({
      data: made.flatMap((conversion) => shrinkRows(conversion)),
    });
    for (const conversion of status.conversionsUndoneSinceLoad()) {
      const { count } =
        await this.txHost.tx.proformaInvoiceConversion.updateMany({
          where: { id: conversion.id.asString(), reference, undoneAt: null },
          data: conversionUndo(conversion),
        });
      if (count === 0) {
        throw new Error(
          `Conversion ${conversion.id.asString()} of ${reference} was already undone in the store`,
        );
      }
    }
  }

  /**
   * (Area 7b) those removed since the load, only while still in force in the
   * store — first, so a link removed and made again in one save never looks
   * linked twice — then the new ones after those stored. The row's version
   * guard has already refused another write of this record, so a unique
   * violation of a replacement here is the partial index's: the old pro-forma is
   * already replaced by another.
   */
  private async writeLinks(status: ProformaStatus): Promise<void> {
    const reference = status.reference();
    for (const link of status.linksRemovedSinceLoad()) {
      const { count } = await this.txHost.tx.proformaLinkRecord.updateMany({
        where: { id: link.id, reference, removedAt: null },
        data: linkRemoval(link.removal),
      });
      if (count === 0) {
        throw new Error(
          `Link ${link.id} of ${reference} was already removed in the store`,
        );
      }
    }
    const made = status.linksSinceLoad();
    const stored = status.links().length - made.length;
    for (const [index, link] of made.entries()) {
      try {
        await this.txHost.tx.proformaLinkRecord.create({
          data: linkRow(reference, link, stored + index),
        });
      } catch (error) {
        if (link.kind === 'replacement' && isUniqueViolation(error)) {
          throw new ProformaAlreadyReplaced(link.targetReference);
        }
        throw error;
      }
    }
  }

  private async writeRecord(status: ProformaStatus): Promise<void> {
    const data = {
      status: status.status(),
      approvalDate: toDateColumn(status.approvalDate()),
      statusBeforeClosing: status.statusBeforeClosing(),
      version: status.moves().length,
    };
    if (status.loadedMoveCount() === 0) {
      await this.txHost.tx.proformaStatusRecord.create({
        data: { reference: status.reference(), ...data },
      });
      return;
    }
    const { count } = await this.txHost.tx.proformaStatusRecord.updateMany({
      where: {
        reference: status.reference(),
        version: status.loadedMoveCount(),
      },
      data,
    });
    if (count === 0) {
      throw new ProformaStatusChanged(status.reference());
    }
  }
}
