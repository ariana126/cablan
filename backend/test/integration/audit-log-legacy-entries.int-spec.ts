import { randomUUID } from 'node:crypto';

import { GetAuditLogChangesQuery } from '@audit-logging/application/queries/get-audit-log-changes/get-audit-log-changes.query';
import { AuditLogPage } from '@audit-logging/application/queries/list-audit-log/audit-log.read-model';
import { ListAuditLogQuery } from '@audit-logging/application/queries/list-audit-log/list-audit-log.query';
import {
  AuditAction,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { AuditLoggingTestFixtures } from '@audit-logging/infrastructure/testing/audit-logging-test-fixtures';
import { AuditLoggingTestingModule } from '@audit-logging/infrastructure/testing/audit-logging-testing.module';
import { Identity, Role } from '@framework/domain';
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
import { NotFoundException } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { CqrsModule, QueryBus } from '@nestjs/cqrs';
import { Test, TestingModule } from '@nestjs/testing';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';

// The test stack's `POST /testing/audit-log/legacy-entries` (issue #142): an
// audit entry as an earlier version of the app wrote it — a standard BOM's
// edit with a `brand` line, which no edit can produce any more — stored so
// that the audit log's list and details read it like any projected entry.
// Each case deletes its own rows.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

describe('legacy audit entries for the test stack', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let queryBus: QueryBus;
  let fixtures: AuditLoggingTestFixtures;
  let userId: string;
  let username: string;
  let entryIds: string[] = [];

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
        AuditLoggingTestingModule,
      ],
    }).compile();
    await moduleRef.init();
    prisma = moduleRef.get(PrismaService, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
    fixtures = moduleRef.get(AuditLoggingTestFixtures, { strict: false });

    userId = randomUUID();
    username = `mostafa-${userId}`;
    await prisma.user.create({
      data: {
        id: userId,
        name: `مصطفی ${userId}`,
        username,
        passwordHash: UNUSABLE_HASH,
        role: Role.Management,
      },
    });
  });

  afterEach(async () => {
    await prisma.auditLogEntry.deleteMany({ where: { id: { in: entryIds } } });
    entryIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: userId } });
    await moduleRef?.close();
  });

  it('is read back by the details like a projected entry, its lines in the order given and no subject', async () => {
    const id = await fixtures.legacyEntry({
      occurredAt: '2025-01-15T08:30:00.000Z',
      actorUsername: username,
      recordType: AuditRecordType.StandardBom,
      recordId: randomUUID(),
      action: AuditAction.Edited,
      changes: [
        { field: 'standardLength', previousValue: '305', newValue: '310' },
        { field: 'brand', previousValue: 'لگراند', newValue: 'نگزنس' },
      ],
    });
    entryIds.push(id);

    expect(
      await queryBus.execute(
        new GetAuditLogChangesQuery(Identity.fromString(id)),
      ),
    ).toEqual({
      changes: [
        { field: 'standardLength', previousValue: '305', newValue: '310' },
        { field: 'brand', previousValue: 'لگراند', newValue: 'نگزنس' },
      ],
      subject: null,
    });
  });

  it('is listed under its record, by the actor the username names, at the instant given', async () => {
    const recordId = randomUUID();
    const id = await fixtures.legacyEntry({
      occurredAt: '2025-01-15T08:30:00.000Z',
      actorUsername: username,
      recordType: AuditRecordType.StandardBom,
      recordId,
      action: AuditAction.Edited,
      changes: [{ field: 'brand', previousValue: 'لگراند', newValue: 'نگزنس' }],
    });
    entryIds.push(id);

    const page = await queryBus.execute<ListAuditLogQuery, AuditLogPage>(
      new ListAuditLogQuery(1, 10, { recordId }),
    );

    expect(page.items).toEqual([
      expect.objectContaining({
        id,
        occurredAt: '2025-01-15T08:30:00.000Z',
        actorName: `مصطفی ${userId}`,
        recordType: AuditRecordType.StandardBom,
        recordId,
        action: AuditAction.Edited,
      }),
    ]);
    expect(
      await prisma.auditLogEntry.findUniqueOrThrow({
        where: { id },
        select: { actorId: true },
      }),
    ).toEqual({ actorId: userId });
  });

  it('is refused for a username no user has, writing nothing', async () => {
    const recordId = randomUUID();

    await expect(
      fixtures.legacyEntry({
        occurredAt: '2025-01-15T08:30:00.000Z',
        actorUsername: `nobody-${randomUUID()}`,
        recordType: AuditRecordType.StandardBom,
        recordId,
        action: AuditAction.Edited,
        changes: [],
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(await prisma.auditLogEntry.count({ where: { recordId } })).toBe(0);
  });
});
