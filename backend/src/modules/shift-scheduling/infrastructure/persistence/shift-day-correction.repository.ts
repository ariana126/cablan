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
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';

import { asJsonColumn, storedDayShifts } from './stored-shifts';

interface ShiftDayCorrectionRecord {
  id: string;
  dayStartsAt: Date;
  dayEndsAt: Date;
  day: string;
  shifts: ReturnType<typeof asJsonColumn>;
}

/**
 * The unique index on `day_starts_at` is only a backstop: the calendar's lock
 * keeps two corrections of one day from being written at once.
 */
@Injectable()
export class PrismaShiftDayCorrectionRepository
  extends PrismaEntityRepository<ShiftDayCorrection, ShiftDayCorrectionRecord>
  implements ShiftDayCorrectionRepository
{
  constructor(
    txHost: TransactionHost<TransactionalAdapterPrisma<PrismaService>>,
    dispatcher: DomainEventDispatcher,
  ) {
    super(txHost, dispatcher);
  }

  async findByDayStart(dayStartsAt: Date): Promise<ShiftDayCorrection | null> {
    const record = await this.txHost.tx.shiftDayCorrection.findUnique({
      where: { dayStartsAt },
    });
    return record
      ? this.toDomain(record as unknown as ShiftDayCorrectionRecord)
      : null;
  }

  async list(): Promise<ShiftDayCorrection[]> {
    const records = await this.txHost.tx.shiftDayCorrection.findMany();
    return records.map((record) =>
      this.toDomain(record as unknown as ShiftDayCorrectionRecord),
    );
  }

  protected delegate(): ModelDelegate<ShiftDayCorrectionRecord> {
    return this.txHost.tx
      .shiftDayCorrection as unknown as ModelDelegate<ShiftDayCorrectionRecord>;
  }

  protected toDomain(record: ShiftDayCorrectionRecord): ShiftDayCorrection {
    return ShiftDayCorrection.fromPersistence({
      id: Identity.fromString(record.id),
      dayStartsAt: record.dayStartsAt,
      dayEndsAt: record.dayEndsAt,
      date: record.day,
      shifts: storedDayShifts(
        record.shifts as unknown as ShiftSnapshot[],
        record.dayStartsAt,
        { date: record.day },
      ),
    });
  }

  protected toPersistence(
    entity: ShiftDayCorrection,
  ): ShiftDayCorrectionRecord {
    return {
      id: entity.id.asString(),
      dayStartsAt: entity.dayStartsAt(),
      dayEndsAt: entity.dayEndsAt(),
      day: entity.date(),
      shifts: asJsonColumn(entity.shifts().toSnapshot()),
    };
  }
}
