import { ProformaStatusRow } from '@finance/application/service/proforma-status.reader';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import {
  ProformaStatus,
  ProformaStatusState,
} from '@finance/domain/proforma-status.aggregate';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { DomainEvent } from '@framework/domain';

/**
 * The status records in memory, for unit specs — the write side and the
 * reader in one. A save refuses a lost update as the Prisma one does: the
 * stored record must have exactly the moves the saved one was loaded with.
 */
export class InMemoryProformaStatusRepository extends ProformaStatusRepository {
  private readonly records = new Map<string, ProformaStatusState>();
  public readonly dispatched: DomainEvent[] = [];
  public saves = 0;

  find(reference: string): Promise<ProformaStatus | null> {
    const state = this.records.get(reference);
    return Promise.resolve(
      state ? ProformaStatus.fromPersistence(state) : null,
    );
  }

  save(status: ProformaStatus): Promise<void> {
    const stored = this.records.get(status.reference())?.moves.length ?? 0;
    if (stored !== status.loadedMoveCount()) {
      return Promise.reject(new ProformaStatusChanged(status.reference()));
    }
    this.records.set(status.reference(), {
      reference: status.reference(),
      status: status.status(),
      approvalDate: status.approvalDate(),
      statusBeforeClosing: status.statusBeforeClosing(),
      moves: status.moves(),
    });
    this.saves += 1;
    this.dispatched.push(...status.releaseEvents());
    return Promise.resolve();
  }

  currentStatuses(): Promise<ProformaStatusRow[]> {
    return Promise.resolve(
      [...this.records.values()].map((state) => ({
        reference: state.reference,
        status: state.status,
        approvalDate: state.approvalDate,
      })),
    );
  }
}
