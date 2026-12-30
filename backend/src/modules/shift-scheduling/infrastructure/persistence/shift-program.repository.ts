import { DomainEventDispatcher } from '@framework/application';
import { Identity } from '@framework/domain';
import {
  ModelDelegate,
  PrismaEntityRepository,
  PrismaService,
} from '@framework/infrastructure';
import { Injectable } from '@nestjs/common';
import { TransactionHost } from '@nestjs-cls/transactional';
import { TransactionalAdapterPrisma } from '@nestjs-cls/transactional-adapter-prisma';
import { ShiftSnapshot } from '@shift-scheduling/domain/events/shift.snapshot';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import {
  ShiftProgram,
  ShiftProgramKind,
} from '@shift-scheduling/domain/shift-program.aggregate';

import { asJsonColumn, storedDayShifts } from './stored-shifts';

// `sequence` is the database's: it is set by the insert and no edit moves it.
interface ShiftProgramRecord {
  id: string;
  name: string;
  kind: string;
  startsAt: Date;
  cycleDays: number;
  days: ReturnType<typeof asJsonColumn>;
}

@Injectable()
export class PrismaShiftProgramRepository
  extends PrismaEntityRepository<ShiftProgram, ShiftProgramRecord>
  implements ShiftProgramRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  async list(): Promise<ShiftProgram[]> {
    const records = await this.txHost.tx.shiftProgram.findMany({
      orderBy: { sequence: 'asc' },
    });
    return records.map((record) =>
      this.toDomain(record as unknown as ShiftProgramRecord),
    );
  }

  protected delegate(): ModelDelegate<ShiftProgramRecord> {
    return this.txHost.tx
      .shiftProgram as unknown as ModelDelegate<ShiftProgramRecord>;
  }

  protected toDomain(record: ShiftProgramRecord): ShiftProgram {
    const days = record.days as unknown as ShiftSnapshot[][];
    return ShiftProgram.fromPersistence({
      id: Identity.fromString(record.id),
      name: record.name,
      kind: record.kind as ShiftProgramKind,
      startsAt: record.startsAt,
      cycleDays: record.cycleDays,
      days: days.map((shifts, index) =>
        storedDayShifts(shifts, record.startsAt, { dayIndex: index + 1 }),
      ),
    });
  }

  protected toPersistence(entity: ShiftProgram): ShiftProgramRecord {
    const { name, kind, startsAt, cycleDays, days } = entity.toSnapshot();
    return {
      id: entity.id.asString(),
      name,
      kind,
      startsAt,
      cycleDays,
      days: asJsonColumn(days),
    };
  }
}
