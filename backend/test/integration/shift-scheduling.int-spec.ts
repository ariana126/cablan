import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { EntityNotFound, Identity, Role } from '@framework/domain';
import {
  ActorContextMiddleware,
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
import { CommandBus, CqrsModule, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { CancelShiftProgramCommand } from '@shift-scheduling/application/commands/cancel-shift-program/cancel-shift-program.command';
import { CorrectShiftDayCommand } from '@shift-scheduling/application/commands/correct-shift-day/correct-shift-day.command';
import { DefineShiftProgramCommand } from '@shift-scheduling/application/commands/define-shift-program/define-shift-program.command';
import { EditShiftProgramCommand } from '@shift-scheduling/application/commands/edit-shift-program/edit-shift-program.command';
import { GetShiftDaysQuery } from '@shift-scheduling/application/queries/get-shift-days/get-shift-days.query';
import { ShiftDayReadModel } from '@shift-scheduling/application/queries/get-shift-days/shift-day.read-model';
import { ListShiftProgramsQuery } from '@shift-scheduling/application/queries/list-shift-programs/list-shift-programs.query';
import { ShiftProgramReadModel } from '@shift-scheduling/application/queries/list-shift-programs/shift-program.read-model';
import { PlannedShiftProgram } from '@shift-scheduling/application/service/planned-shift-program';
import {
  dey,
  shiftSpecs,
  WORKDAY,
} from '@shift-scheduling/application/support/shift-program.fixtures';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

// Shift programs against Postgres, through the real modules (no HTTP): a
// change and its audit entry commit or roll back together, the lock on the
// calendar, the unique day of a correction, and the JSON and order columns.
// The test stack's clock stands at 2026-01-01, a year before every program
// here, so none has started. A definition is checked against every stored
// program, so each case deletes all it made; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
const DAY_16 = '2027-01-06';

const everyDay = (
  changes: Partial<PlannedShiftProgram> = {},
): PlannedShiftProgram => ({
  name: 'روزانه',
  kind: 'repeating',
  startsAt: dey(12, '06:00'),
  cycleDays: 2,
  days: [shiftSpecs(WORKDAY), []],
  ...changes,
});

const PROGRAM_READING = 'صبح 06:00 تا 18:00، شب 18:00 تا 06:00';
const reading = (name: string) =>
  `${name} 06:00 تا 12:00، تعطیل 12:00 تا 06:00`;

describe('shift scheduling', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  let actorId: string;

  let programIds: string[] = [];

  // As a request does: through the real ActorContextMiddleware.
  function execute<T = void>(command: object, as = actorId): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: as })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        commandBus.execute<object, T>(command).then(resolve, reject);
      });
    });
  }

  async function define(program: PlannedShiftProgram): Promise<string> {
    const { id } = await execute<{ id: string }>(
      new DefineShiftProgramCommand(program),
    );
    programIds.push(id);
    return id;
  }

  /** 1405/10/16 as one shift from 06:00 to 12:00. */
  const correct = (name: string) =>
    execute(
      new CorrectShiftDayCommand(
        DAY_16,
        null,
        shiftSpecs([[name, '06:00', '12:00']]),
      ),
    );

  const listed = (): Promise<ShiftProgramReadModel[]> =>
    queryBus.execute(new ListShiftProgramsQuery());

  async function entriesOf(recordId: string) {
    const entries = await prisma.auditLogEntry.findMany({
      where: { recordId },
      orderBy: { sequence: 'asc' },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    return entries.map((entry) => ({
      recordType: entry.recordType,
      action: entry.action,
      subject: [entry.subjectField, entry.subjectValue],
      changes: entry.changes.map(({ field, previousValue, newValue }) => [
        field,
        previousValue,
        newValue,
      ]),
    }));
  }

  beforeAll(async () => {
    moduleRef = await Test.createTestingModule({
      imports: [
        // The container's environment (.env.test via Compose) is the config.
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
    commandBus = moduleRef.get(CommandBus, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    actorId = randomUUID();
    await prisma.user.create({
      data: {
        id: actorId,
        name: `Integration actor ${actorId}`,
        username: `integration-${actorId}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.FactoryManager,
      },
    });
  });

  afterEach(async () => {
    const corrections = await prisma.shiftDayCorrection.findMany({
      select: { id: true },
    });
    const correctionIds = corrections.map(({ id }) => id);
    await prisma.auditLogEntry.deleteMany({
      where: { recordId: { in: [...programIds, ...correctionIds] } },
    });
    await prisma.shiftDayCorrection.deleteMany({
      where: { id: { in: correctionIds } },
    });
    await prisma.shiftProgram.deleteMany({ where: { id: { in: programIds } } });
    programIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  it('a definition is stored as given, with its entry', async () => {
    const id = await define(everyDay());

    expect(await listed()).toEqual([
      {
        id,
        name: 'روزانه',
        kind: 'repeating',
        startsAt: dey(12, '06:00'),
        cycleDays: 2,
        status: 'not_started',
        days: [
          {
            shifts: [
              { name: 'صبح', from: '06:00', to: '18:00' },
              { name: 'شب', from: '18:00', to: '06:00' },
            ],
          },
          { shifts: [] },
        ],
      },
    ]);
    expect(await entriesOf(id)).toEqual([
      {
        recordType: 'ShiftProgram',
        action: 'Registered',
        subject: [null, null],
        changes: [
          ['name', '', 'روزانه'],
          ['kind', '', 'تکرارشونده'],
          ['startsAt', '', '1405/10/12 06:00'],
          ['cycleDays', '', '2'],
          ['day:1', '', 'صبح 06:00 تا 18:00، شب 18:00 تا 06:00'],
          ['day:2', '', 'تعطیل'],
        ],
      },
    ]);
  });

  it('a definition whose entry fails is not stored', async () => {
    // Nobody has this id, so the entry can't name who did it.
    await expect(
      execute(new DefineShiftProgramCommand(everyDay()), randomUUID()),
    ).rejects.toBeInstanceOf(EntityNotFound);

    expect(await listed()).toEqual([]);
  });

  it('a cancelled program is gone, its entry stays', async () => {
    const id = await define(everyDay());

    await execute(new CancelShiftProgramCommand(Identity.fromString(id)));

    expect(await listed()).toEqual([]);
    const entries = await entriesOf(id);
    expect(entries.map(({ action }) => action)).toEqual([
      'Registered',
      'Cancelled',
    ]);
  });

  it('programs keep the order they were defined in when one is edited', async () => {
    const first = await define(everyDay());
    const second = await define(
      everyDay({ name: 'دوم', startsAt: dey(14, '06:00') }),
    );

    await execute(
      new EditShiftProgramCommand(
        Identity.fromString(first),
        everyDay({ name: 'اول' }),
      ),
    );

    const programs = await listed();
    expect(programs.map(({ id, name }) => [id, name])).toEqual([
      [first, 'اول'],
      [second, 'دوم'],
    ]);
  });

  describe('a correction of a day', () => {
    it('is stored with its entry: the day, and its shifts before and after', async () => {
      await define(everyDay());

      await correct('صبح');

      const [day] = await queryBus.execute<
        GetShiftDaysQuery,
        ShiftDayReadModel[]
      >(new GetShiftDaysQuery(DAY_16, DAY_16, null));
      expect(day).toMatchObject({
        date: '1405/10/16',
        startsAt: dey(16, '06:00'),
        endsAt: dey(17, '06:00'),
        corrected: true,
      });
      const stored = await prisma.shiftDayCorrection.findUniqueOrThrow({
        where: { dayStartsAt: dey(16, '06:00') },
      });
      expect(await entriesOf(stored.id)).toEqual([
        {
          recordType: 'ShiftProgram',
          action: 'DayCorrected',
          subject: ['day', '1405/10/16'],
          changes: [['shifts', PROGRAM_READING, reading('صبح')]],
        },
      ]);
    });

    it('made twice at once leaves one, the later told from the earlier', async () => {
      await define(everyDay());

      await Promise.all([correct('عصر'), correct('شب')]);

      const stored = await prisma.shiftDayCorrection.findMany();
      expect(stored).toHaveLength(1);
      const entries = await entriesOf(stored[0].id);
      const lines = entries.map(({ changes }) => changes[0]);
      // Either may come first; the second starts from what the first left.
      const [[, before, between], [, continued, after]] = lines;
      expect(lines).toHaveLength(2);
      expect(before).toBe(PROGRAM_READING);
      expect(continued).toBe(between);
      expect(new Set([between, after])).toEqual(
        new Set([reading('عصر'), reading('شب')]),
      );
    });

    it('can’t be stored twice for one day, whatever writes it', async () => {
      await define(everyDay());
      await correct('صبح');
      const { dayStartsAt, dayEndsAt, day } =
        await prisma.shiftDayCorrection.findFirstOrThrow();

      await expect(
        prisma.shiftDayCorrection.create({
          data: { id: randomUUID(), dayStartsAt, dayEndsAt, day, shifts: [] },
        }),
      ).rejects.toMatchObject({ code: 'P2002' });
    });
  });
});
