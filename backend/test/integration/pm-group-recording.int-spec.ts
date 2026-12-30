import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { Identity, Role } from '@framework/domain';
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
import { AddPmPlanItemCommand } from '@maintenance/application/commands/add-pm-plan-item/add-pm-plan-item.command';
import { DeactivatePmPlanItemCommand } from '@maintenance/application/commands/deactivate-pm-plan-item/deactivate-pm-plan-item.command';
import { RecordMaintenanceExecutionCommand } from '@maintenance/application/commands/record-maintenance-execution/record-maintenance-execution.command';
import { PmExecutionsRecording } from '@maintenance/application/commands/record-maintenance-executions/pm-item-recording-result';
import {
  PmItemToRecord,
  RecordMaintenanceExecutionsCommand,
} from '@maintenance/application/commands/record-maintenance-executions/record-maintenance-executions.command';
import { RegisterEquipmentCommand } from '@maintenance/application/commands/register-equipment/register-equipment.command';
import { RegisterMaintenanceActivityCommand } from '@maintenance/application/commands/register-maintenance-activity/register-maintenance-activity.command';
import { PmPlanItemAlreadyRecordedInSubmission } from '@maintenance/domain/exceptions/pm-plan-item-already-recorded-in-submission.exception';
import { MaintenanceExecution } from '@maintenance/domain/maintenance-execution.aggregate';
import { MaintenanceExecutionRepository } from '@maintenance/domain/service/maintenance-execution.repository';
import { ActivitySpecialty } from '@maintenance/domain/value/activity-specialty.vo';
import { CalendarDate } from '@maintenance/domain/value/calendar-date.vo';
import { EquipmentName } from '@maintenance/domain/value/equipment-name.vo';
import { IntervalUnit } from '@maintenance/domain/value/interval-unit';
import { MaintenanceActivityName } from '@maintenance/domain/value/maintenance-activity-name.vo';
import { OperatingHours } from '@maintenance/domain/value/operating-hours.vo';
import { MaintenanceModule } from '@maintenance/infrastructure/maintenance.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

// Several PM plan items of one equipment recorded in one submission after a
// QR scan (issue #161), against Postgres through the real module graph (no
// HTTP): each item its own transaction with its own audit entry (ADR 0007),
// a refused one rolling back nothing; the submission kept on each execution
// and in no audit line; a resend and two sendings at once recording nothing
// twice (the names lock serialising them, the unique key on
// (submission, plan item) the backstop); executions recorded on their own
// never held to that key. Every case uses fresh ids and names and deletes
// its own rows; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// The test stack's `TunableClock` starts at 2026-01-01; these are due then.
const FIRST_DUE = '2026-01-01';

function ticked(
  planItemId: Identity,
  notes?: string,
  operatingHours?: number,
): PmItemToRecord {
  return {
    planItemId,
    notes,
    operatingHours:
      operatingHours === undefined ? null : OperatingHours.of(operatingHours),
  };
}

describe('PM group recording against Postgres (issue #161)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let executionRepository: MaintenanceExecutionRepository;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  let actorId: string;
  let equipmentIds: string[] = [];
  let activityIds: string[] = [];

  function runAs<T>(userId: string, work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: userId })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  function execute<T>(command: object): Promise<T> {
    return runAs(actorId, () => commandBus.execute<object, T>(command));
  }

  async function registeredEquipment(): Promise<Identity> {
    const { id } = await execute<{ id: string }>(
      new RegisterEquipmentCommand(
        EquipmentName.fromString(`تجهیز ${randomUUID()}`),
      ),
    );
    equipmentIds.push(id);
    return Identity.fromString(id);
  }

  /** A new activity in the plan of `equipmentId`, every 7 days from FIRST_DUE. */
  async function planItemOf(equipmentId: Identity): Promise<Identity> {
    const activity = await execute<{ id: string }>(
      new RegisterMaintenanceActivityCommand(
        MaintenanceActivityName.fromString(`فعالیت ${randomUUID()}`),
        ActivitySpecialty.mechanical(),
      ),
    );
    activityIds.push(activity.id);
    const { id } = await execute<{ id: string }>(
      new AddPmPlanItemCommand(
        equipmentId,
        Identity.fromString(activity.id),
        7,
        IntervalUnit.Days,
        CalendarDate.fromString(FIRST_DUE),
      ),
    );
    return Identity.fromString(id);
  }

  function submissionOf(
    equipmentId: Identity,
    submissionId: Identity,
    items: PmItemToRecord[],
  ): RecordMaintenanceExecutionsCommand {
    return new RecordMaintenanceExecutionsCommand(
      equipmentId,
      Identity.fromString(actorId),
      submissionId,
      items,
    );
  }

  function auditEntriesFor(recordId: string) {
    return prisma.auditLogEntry.findMany({
      where: { recordId },
      include: { changes: { orderBy: { position: 'asc' } } },
      orderBy: [{ occurredAt: 'asc' }, { sequence: 'asc' }],
    });
  }

  function executionsOf(equipmentId: Identity) {
    return prisma.maintenanceExecution.findMany({
      where: { equipmentId: equipmentId.asString() },
      orderBy: { dueDate: 'asc' },
    });
  }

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
        MaintenanceModule,
        ShiftSchedulingModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    commandBus = moduleRef.get(CommandBus, { strict: false });
    executionRepository = moduleRef.get(MaintenanceExecutionRepository, {
      strict: false,
    });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    actorId = randomUUID();
    await prisma.user.create({
      data: {
        id: actorId,
        name: `مسلمی ${actorId}`,
        username: `integration-${actorId}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.PmInspector,
      },
    });
  });

  afterEach(async () => {
    const executions = await prisma.maintenanceExecution.findMany({
      where: { equipmentId: { in: equipmentIds } },
      select: { id: true },
    });
    const planItems = await prisma.pmPlanItem.findMany({
      where: { equipmentId: { in: equipmentIds } },
      select: { id: true },
    });
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: {
          in: [
            ...equipmentIds,
            ...activityIds,
            ...executions.map((row) => row.id),
            ...planItems.map((row) => row.id),
          ],
        },
      },
    });
    await prisma.maintenanceExecution.deleteMany({
      where: { equipmentId: { in: equipmentIds } },
    });
    await prisma.equipment.deleteMany({ where: { id: { in: equipmentIds } } });
    await prisma.maintenanceActivity.deleteMany({
      where: { id: { in: activityIds } },
    });
    equipmentIds = [];
    activityIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  it('records each item with one shared instant and its own notes and hours, an inactive row refused rolling back nothing', async () => {
    const extruder = await registeredEquipment();
    const oilChange = await planItemOf(extruder);
    const inactive = await planItemOf(extruder);
    const greasing = await planItemOf(extruder);
    await execute(new DeactivatePmPlanItemCommand(extruder, inactive));
    const submissionId = Identity.new();

    const { results } = await execute<PmExecutionsRecording>(
      submissionOf(extruder, submissionId, [
        ticked(oilChange, 'فیلتر هم عوض شد', 1250.5),
        ticked(inactive),
        ticked(greasing),
      ]),
    );

    expect(
      results.map(({ outcome, problemType }) => [outcome, problemType]),
    ).toEqual([
      ['recorded', null],
      ['refused', 'pm-plan-item-deactivated'],
      ['recorded', null],
    ]);
    const rows = await executionsOf(extruder);
    expect(rows).toHaveLength(2);
    const oil = rows.find((row) => row.planItemId === oilChange.asString());
    const grease = rows.find((row) => row.planItemId === greasing.asString());
    expect(oil).toMatchObject({
      id: results[0].executionId,
      notes: 'فیلتر هم عوض شد',
      submissionId: submissionId.asString(),
    });
    expect(oil?.operatingHours?.toNumber()).toBe(1250.5);
    expect(grease).toMatchObject({
      id: results[2].executionId,
      notes: null,
      operatingHours: null,
      submissionId: submissionId.asString(),
    });
    expect(oil?.performedAt).toEqual(grease?.performedAt);
    expect(results[0].dueDate).toBe(oil?.dueDate.toISOString().slice(0, 10));
  });

  it('writes one audit entry per recorded item and none mentions the submission id', async () => {
    const extruder = await registeredEquipment();
    const oilChange = await planItemOf(extruder);
    const greasing = await planItemOf(extruder);
    const submissionId = Identity.new();

    const { results } = await execute<PmExecutionsRecording>(
      submissionOf(extruder, submissionId, [
        ticked(oilChange),
        ticked(greasing),
      ]),
    );

    for (const { executionId } of results) {
      const entries = await auditEntriesFor(executionId);
      expect(entries).toHaveLength(1);
      expect(entries[0]).toMatchObject({
        recordType: 'MaintenanceExecution',
        action: 'Registered',
      });
      expect(JSON.stringify(entries)).not.toContain(submissionId.asString());
    }
  });

  it('a resend reports the earlier records and records nothing new', async () => {
    const extruder = await registeredEquipment();
    const oilChange = await planItemOf(extruder);
    const greasing = await planItemOf(extruder);
    const sending = submissionOf(extruder, Identity.new(), [
      ticked(oilChange),
      ticked(greasing),
    ]);
    const first = await execute<PmExecutionsRecording>(sending);

    const again = await execute<PmExecutionsRecording>(sending);

    expect(again).toEqual(first);
    expect(await executionsOf(extruder)).toHaveLength(2);
  });

  it('two concurrent sendings of one submission make one record per item', async () => {
    const extruder = await registeredEquipment();
    const oilChange = await planItemOf(extruder);
    const greasing = await planItemOf(extruder);
    const sending = submissionOf(extruder, Identity.new(), [
      ticked(oilChange),
      ticked(greasing),
    ]);

    const [one, other] = await Promise.all([
      execute<PmExecutionsRecording>(sending),
      execute<PmExecutionsRecording>(sending),
    ]);

    expect(other).toEqual(one);
    const rows = await executionsOf(extruder);
    expect(rows).toHaveLength(2);
    for (const row of rows) {
      expect(await auditEntriesFor(row.id)).toHaveLength(1);
    }
  });

  it('lets one of two saves of a plan item in one submission commit and refuses the other by the unique key', async () => {
    const extruder = await registeredEquipment();
    const oilChange = await planItemOf(extruder);
    const submissionId = Identity.new();
    const sending = (dueDate: string) =>
      MaintenanceExecution.record({
        equipmentId: extruder,
        equipmentName: 'اکسترودر 1',
        planItemId: oilChange,
        activityId: Identity.new(),
        activityName: 'تعویض روغن',
        dueDate: CalendarDate.fromString(dueDate),
        performedAt: new Date('2026-01-01T05:30:00.000Z'),
        performedById: Identity.fromString(actorId),
        performedByName: 'مسلمی',
        notes: null,
        operatingHours: null,
        submissionId,
      });
    // Different due dates, so only the submission's key can refuse one.
    const [one, other] = [sending('2026-01-01'), sending('2026-01-08')];

    const outcomes = await runAs(actorId, () =>
      Promise.allSettled([
        executionRepository.save(one),
        executionRepository.save(other),
      ]),
    );

    expect(
      outcomes.filter((outcome) => outcome.status === 'fulfilled'),
    ).toHaveLength(1);
    const refusal = outcomes.find(
      (outcome): outcome is PromiseRejectedResult =>
        outcome.status === 'rejected',
    );
    expect(refusal?.reason).toBeInstanceOf(
      PmPlanItemAlreadyRecordedInSubmission,
    );
    const rows = await prisma.maintenanceExecution.findMany({
      where: { submissionId: submissionId.asString() },
    });
    expect(rows).toHaveLength(1);
    expect(await auditEntriesFor(one.id.asString())).toHaveLength(
      rows[0].id === one.id.asString() ? 1 : 0,
    );
    expect(await auditEntriesFor(other.id.asString())).toHaveLength(
      rows[0].id === other.id.asString() ? 1 : 0,
    );
  });

  it('never holds executions recorded on their own to the key', async () => {
    const extruder = await registeredEquipment();
    const oilChange = await planItemOf(extruder);
    const single = new RecordMaintenanceExecutionCommand(
      extruder,
      oilChange,
      Identity.fromString(actorId),
      undefined,
      null,
    );

    await execute(single);
    await execute(single);

    const rows = await executionsOf(extruder);
    expect(rows.map((row) => row.submissionId)).toEqual([null, null]);
    const executions = await executionRepository.forPlanItem(oilChange);
    expect(executions.map((execution) => execution.submissionId())).toEqual([
      null,
      null,
    ]);
  });
});
