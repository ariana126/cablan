import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { DomainEventDispatcher } from '@framework/application';
import { PrismaService } from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { Prisma } from '@prisma/client';

import { toDateColumn, toState } from './proforma-status.mapper';

/**
 * Pro-forma status records in `proforma_status` and their moves in
 * `proforma_status_move`. Not a `PrismaEntityRepository`: a save is a
 * conditional write, not an upsert. The row's `version` is its number of
 * moves; a save inserts the row (a first move) or updates it only where the
 * version is still the one loaded, then appends the new moves — so of two
 * moves racing on one pro-forma, the later commit finds the insert taken
 * (unique violation) or the update matching nothing, and is refused as
 * `ProformaStatusChanged`. The write and its events' handlers (the audit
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
      include: { moves: { orderBy: { position: 'asc' } } },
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
          })),
        });
      } catch (error) {
        if (isUniqueViolation(error)) {
          throw new ProformaStatusChanged(status.reference());
        }
        throw error;
      }
      await this.dispatcher.dispatch(status.releaseEvents());
    });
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

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === 'P2002'
  );
}
