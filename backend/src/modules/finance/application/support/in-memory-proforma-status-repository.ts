import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import {
  ProformaLinkReader,
  ProformaLinkRow,
} from '@finance/application/service/proforma-link.reader';
import {
  ProformaObligationReader,
  ProformaObligationRow,
} from '@finance/application/service/proforma-obligation.reader';
import { ProformaStatusRow } from '@finance/application/service/proforma-status.reader';
import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import {
  ProformaStatus,
  ProformaStatusState,
} from '@finance/domain/proforma-status.aggregate';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { InvoiceConversion } from '@finance/domain/value/invoice-conversion';
import { Obligation } from '@finance/domain/value/obligation';
import { DomainEvent } from '@framework/domain';

/**
 * The status records in memory, for unit specs — the write side, the
 * reader, (area 4) the obligation reader, (area 3b) the conversion reader and
 * (area 7b) the link reader in one. A save refuses a lost update as the Prisma one does
 * (`ProformaStatusChanged`): the stored record must have exactly the history
 * the saved one was loaded with; nor does it take a second replacement of one
 * pro-forma (`ProformaAlreadyReplaced`).
 */
export class InMemoryProformaStatusRepository
  extends ProformaStatusRepository
  implements
    ProformaObligationReader,
    InvoiceConversionReader,
    ProformaLinkReader
{
  private readonly records = new Map<string, ProformaStatusState>();
  public readonly dispatched: DomainEvent[] = [];
  public saves = 0;
  private concurrentCommit: (() => ProformaStatus) | null = null;

  /**
   * Before the next save, another write commits the record `commit` makes —
   * a write that read the record at the same state and won the race.
   */
  commitsBeforeNextSave(commit: () => ProformaStatus): void {
    this.concurrentCommit = commit;
  }

  find(reference: string): Promise<ProformaStatus | null> {
    const state = this.records.get(reference);
    return Promise.resolve(
      state ? ProformaStatus.fromPersistence(copied(state)) : null,
    );
  }

  save(status: ProformaStatus): Promise<void> {
    const concurrent = this.concurrentCommit;
    this.concurrentCommit = null;
    if (concurrent !== null) this.keep(concurrent());
    const stored = this.records.get(status.reference())?.moves.length ?? 0;
    if (stored !== status.loadedMoveCount()) {
      return Promise.reject(new ProformaStatusChanged(status.reference()));
    }
    const taken = this.linksInForce().find(
      ({ holder, link }) =>
        holder !== status.reference() &&
        link.kind === 'replacement' &&
        status
          .linksSinceLoad()
          .some(
            (made) =>
              made.kind === 'replacement' &&
              made.removal === null &&
              made.targetReference === link.targetReference,
          ),
    );
    if (taken !== undefined) {
      return Promise.reject(
        new ProformaAlreadyReplaced(taken.link.targetReference),
      );
    }
    this.keep(status);
    this.saves += 1;
    this.dispatched.push(...status.releaseEvents());
    return Promise.resolve();
  }

  obligationsOf(
    proformaReferences: readonly string[],
  ): Promise<ProformaObligationRow[]> {
    return Promise.resolve(
      proformaReferences.flatMap((reference) => {
        const state = this.records.get(reference);
        if (state === undefined) return [];
        const record = ProformaStatus.fromPersistence(copied(state));
        return record.obligationsInReadingOrder().map(
          (obligation, position): ProformaObligationRow => ({
            proformaReference: reference,
            obligationId: obligation.id.asString(),
            termTitle: obligation.termTitle,
            kind: obligation.kind,
            active: obligation.isActive(),
            amount: obligation.amount,
            dueDate: obligation.dueDate,
            methods: obligation.methods,
            invoiceReference: record.invoiceOf(obligation),
            position,
          }),
        );
      }),
    );
  }

  activeAmountOf(invoiceReference: string): Promise<bigint> {
    return Promise.resolve(
      [...this.records.values()]
        .flatMap((state) => state.conversions)
        .filter(
          (conversion) =>
            conversion.undo === null &&
            conversion.invoiceReference === invoiceReference,
        )
        .reduce((total, conversion) => total + conversion.invoiceAmount, 0n),
    );
  }

  inForce(): Promise<ProformaLinkRow[]> {
    return Promise.resolve(this.linksInForce());
  }

  private linksInForce(): ProformaLinkRow[] {
    return [...this.records.values()].flatMap((state) =>
      (state.links ?? [])
        .filter(({ removal }) => removal === null)
        .map((link) => ({
          holder: state.reference,
          holderVersion: state.moves.length,
          link,
        })),
    );
  }

  private keep(status: ProformaStatus): void {
    this.records.set(
      status.reference(),
      copied({
        reference: status.reference(),
        status: status.status(),
        approvalDate: status.approvalDate(),
        statusBeforeClosing: status.statusBeforeClosing(),
        moves: status.moves(),
        terms: status.settlementTerms(),
        deliveries: status.deliveries(),
        obligations: status.obligations(),
        conversions: status.conversions(),
        links: status.links(),
      }),
    );
  }

  currentStatuses(): Promise<ProformaStatusRow[]> {
    return Promise.resolve(
      [...this.records.values()].map((state) => {
        const record = ProformaStatus.fromPersistence(copied(state));
        return {
          reference: state.reference,
          status: state.status,
          version: record.version(),
          approvalDate: state.approvalDate,
          terms: state.terms,
          deliveries: state.deliveries,
          activeObligationsTotal: record.activeObligationsTotal(),
          activeConversionSurplus: record.activeConversionSurplus(),
          returnedTotal: record.returnedTotal(),
          activeConversions: record.activeConversions().map((conversion) => ({
            invoiceReference: conversion.invoiceReference,
            invoiceAmount: conversion.invoiceAmount,
          })),
        };
      }),
    );
  }
}

/**
 * The state with obligations and conversions of its own: a loaded record's
 * writes change them in place, and must not reach the store before it is
 * saved.
 */
function copied(state: ProformaStatusState): ProformaStatusState {
  return {
    ...state,
    obligations: state.obligations.map((obligation) =>
      Obligation.fromPersistence({
        id: obligation.id.asString(),
        termPosition: obligation.termPosition,
        termTitle: obligation.termTitle,
        kind: obligation.kind,
        amount: obligation.amount,
        dueDate: obligation.dueDate,
        methods: obligation.methods,
        state: obligation.state,
        outReason: obligation.outReason,
        outAt: obligation.outAt,
        outVersion: obligation.outVersion,
        conversionId: obligation.conversionId,
        returnDecisionId: obligation.returnDecisionId,
      }),
    ),
    conversions: state.conversions.map((conversion) =>
      InvoiceConversion.fromPersistence({
        id: conversion.id.asString(),
        invoiceReference: conversion.invoiceReference,
        invoiceAmount: conversion.invoiceAmount,
        prepaymentShare: conversion.prepaymentShare,
        surplus: conversion.surplus,
        shrinks: conversion.shrinks,
        reason: conversion.reason,
        by: conversion.by,
        at: conversion.at,
        undo: conversion.undo,
      }),
    ),
  };
}
