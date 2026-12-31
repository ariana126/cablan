import { randomUUID } from 'node:crypto';

import { AuditLogPage } from '@audit-logging/application/queries/list-audit-log/audit-log.read-model';
import { ListAuditLogQuery } from '@audit-logging/application/queries/list-audit-log/list-audit-log.query';
import {
  AuditAction,
  AuditLogFilters,
  AuditLogRepository,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { ShiftRef } from '@framework/application';
import { Identity } from '@framework/domain';
import {
  ActorContextModule,
  AuthModule,
  ClockModule,
  DomainEventsModule,
  EmailModule,
  PrismaModule,
  PrismaService,
  PrismaTransactionsModule,
} from '@framework/infrastructure';
import { IdentityModule } from '@identity/infrastructure/identity.module';
import { ConfigModule } from '@nestjs/config';
import { CqrsModule, QueryBus } from '@nestjs/cqrs';
import { Test, TestingModule } from '@nestjs/testing';
import {
  correctedShifts,
  dey,
  POWER_CUT,
  weeklyProgram,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { ShiftDayCorrectionRepository } from '@shift-scheduling/domain/service/shift-day-correction.repository';
import { ShiftProgramRepository } from '@shift-scheduling/domain/service/shift-program.repository';
import { ShiftDayCorrection } from '@shift-scheduling/domain/shift-day-correction.aggregate';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';

// The audit log's shifts against Postgres: the SQL of the time windows a
// shift filter becomes, and the calendar read through framework's port, as
// the real modules bind it. Each case's entries share a record id of its own,
// which every search names; each case deletes its rows.
describe('audit log shifts', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let queryBus: QueryBus;
  let auditLog: AuditLogRepository;
  let programs: ShiftProgramRepository;
  let corrections: ShiftDayCorrectionRepository;

  let recordId: string;

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({ isGlobal: true, ignoreEnvFile: true }),
        CqrsModule.forRoot(),
        AuthModule,
        ActorContextModule,
        ClockModule,
        EmailModule,
        PrismaModule,
        PrismaTransactionsModule,
        DomainEventsModule,
        IdentityModule,
        ShiftSchedulingModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
    programs = moduleRef.get(ShiftProgramRepository, { strict: false });
    corrections = moduleRef.get(ShiftDayCorrectionRepository, {
      strict: false,
    });
  });

  beforeEach(() => {
    recordId = randomUUID();
  });

  afterEach(async () => {
    await prisma.auditLogEntry.deleteMany({ where: { recordId } });
  });

  afterAll(async () => {
    await moduleRef?.close();
  });

  async function entriesAt(...instants: readonly Date[]): Promise<void> {
    for (const occurredAt of instants) {
      await auditLog.record({
        occurredAt,
        actorId: randomUUID(),
        actorName: 'یاشار',
        recordType: AuditRecordType.User,
        recordId,
        action: AuditAction.Registered,
        changes: [],
        subject: null,
      });
    }
  }

  async function search(filters: AuditLogFilters, pageSize = 20) {
    const { items, total } = await auditLog.search({
      page: 1,
      pageSize,
      filters: { ...filters, recordId },
    });
    return { instants: items.map(({ occurredAt }) => occurredAt), total };
  }

  async function list(shifts?: ShiftRef[]) {
    const page = await queryBus.execute<ListAuditLogQuery, AuditLogPage>(
      new ListAuditLogQuery(1, 20, { recordId, shifts }),
    );
    return page.items.map((item) => item.shift);
  }

  describe('a search within time windows', () => {
    it('takes a window from its start up to, but not including, its end', async () => {
      await entriesAt(
        dey(16, '05:59'),
        dey(16, '06:00'),
        dey(16, '11:59'),
        dey(16, '12:00'),
      );

      expect(
        await search({
          occurredAtWindows: [
            { start: dey(16, '06:00'), end: dey(16, '12:00') },
          ],
        }),
      ).toEqual({ instants: [dey(16, '11:59'), dey(16, '06:00')], total: 2 });
    });

    it('takes what falls in either of two windows, and counts it all beyond the page', async () => {
      await entriesAt(dey(16, '08:00'), dey(16, '13:00'), dey(16, '21:00'));

      expect(
        await search(
          {
            occurredAtWindows: [
              { start: dey(16, '06:00'), end: dey(16, '12:00') },
              { start: dey(16, '20:00'), end: dey(16, '23:00') },
            ],
          },
          1,
        ),
      ).toEqual({ instants: [dey(16, '21:00')], total: 2 });
    });

    it('keeps the bounds of the date range and the other filters', async () => {
      await entriesAt(
        dey(16, '07:00'),
        dey(16, '09:00'),
        dey(16, '11:00'),
        dey(16, '13:00'),
      );
      const filters = {
        occurredAtWindows: [{ start: dey(16, '06:00'), end: dey(16, '12:00') }],
        from: dey(16, '08:00'),
        to: dey(16, '10:00'),
      };

      expect(await search(filters)).toEqual({
        instants: [dey(16, '09:00')],
        total: 1,
      });
      expect(await search({ ...filters, actors: ['سینا'] })).toEqual({
        instants: [],
        total: 0,
      });
    });

    it('finds nothing in no window at all', async () => {
      await entriesAt(dey(16, '08:00'));

      expect(await search({ occurredAtWindows: [] })).toEqual({
        instants: [],
        total: 0,
      });
    });
  });

  // The test stack's clock stands a year before these days, so the entries are
  // ahead of now, too.
  it('an entry is listed and filtered by its shift, by the corrections made since', async () => {
    const program = weeklyProgram();
    const correction = ShiftDayCorrection.fromPersistence({
      id: Identity.new(),
      dayStartsAt: dey(16, '06:00'),
      dayEndsAt: dey(17, '06:00'),
      date: '1405/10/16',
      shifts: correctedShifts('1405/10/16', '06:00', POWER_CUT),
    });
    const morning = { date: '1405/10/16', name: 'صبح' };
    const closed = { date: '1405/10/16', name: 'تعطیل' };

    try {
      await programs.save(program);
      await entriesAt(dey(11, '20:00'), dey(16, '08:00'), dey(16, '13:00'));

      expect(await list()).toEqual([morning, morning, null]);

      await corrections.save(correction);

      expect(await list()).toEqual([closed, morning, null]);
      expect(await list([closed])).toEqual([closed]);
      expect(await list([morning, closed])).toEqual([closed, morning]);
      expect(await list([])).toEqual([]);
    } finally {
      await prisma.shiftDayCorrection.deleteMany({
        where: { id: correction.id.asString() },
      });
      await prisma.shiftProgram.deleteMany({
        where: { id: program.id.asString() },
      });
    }
  });
});
