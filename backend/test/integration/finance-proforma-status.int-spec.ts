import { randomUUID } from 'node:crypto';

import { AuditLogFilterOptionsQuery } from '@audit-logging/application/queries/audit-log-filter-options/audit-log-filter-options.query';
import { AuditLogFilterOptions } from '@audit-logging/application/queries/audit-log-filter-options/audit-log-filter-options.read-model';
import { AuditLogChanges } from '@audit-logging/application/queries/get-audit-log-changes/audit-log-changes.read-model';
import { GetAuditLogChangesQuery } from '@audit-logging/application/queries/get-audit-log-changes/get-audit-log-changes.query';
import { AuditLogPage } from '@audit-logging/application/queries/list-audit-log/audit-log.read-model';
import { ListAuditLogQuery } from '@audit-logging/application/queries/list-audit-log/list-audit-log.query';
import {
  AuditLogRepository,
  AuditRecordType,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { GetProformaQuery } from '@finance/application/queries/get-proforma/get-proforma.query';
import { ListProformasQuery } from '@finance/application/queries/list-proformas/list-proformas.query';
import {
  ProformaDetail,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { NOTHING_FREED } from '@finance/domain/value/proforma-ending';
import {
  ProformaMoveName,
  ProformaStatusName,
} from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { FinanceModule } from '@finance/infrastructure/finance.module';
import { FinanceSettings } from '@finance/infrastructure/finance-settings';
import { Clock, Identity, Role } from '@framework/domain';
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
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

// Finance area 1 against Postgres: a pro-forma's status record and its moves
// (finance's own tables), each move with its audit entry in one transaction
// (ADR 0007), the lost-update guard, and the audit log hiding `Proforma`
// entries from every reader but the System Admin. The sales data is a stub
// (no test reaches Nosa); every case uses a fresh reference and deletes its
// own rows.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 2026-12-20 in Tehran.
const NOW = new Date('2026-12-20T06:30:00.000Z');

interface Actor {
  readonly id: string;
  readonly name: string;
}

describe('pro-forma status against Postgres', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let statuses: ProformaStatusRepository;
  let auditLog: AuditLogRepository;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  const salesDocuments = new StubSalesDocuments();
  let karimi: Actor;
  let farhadi: Actor;
  let references: string[] = [];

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

  async function createActor(name: string): Promise<Actor> {
    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        name: `${name} ${id}`,
        username: `finance-${id}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SalesAccountant,
      },
    });
    return { id, name: `${name} ${id}` };
  }

  /** A fresh pro-forma in the stubbed sales data. */
  function aProforma(
    overrides: Partial<ProformaSummary> = {},
  ): ProformaSummary {
    const reference = `int-${randomUUID()}`;
    references.push(reference);
    const proforma: ProformaSummary = {
      reference,
      number: '1405091401',
      date: CalendarDate.fromString('2026-12-05'),
      validUntil: CalendarDate.fromString('2026-12-31'),
      customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
      finalAmount: 168_520_000n,
      paymentTerms: { method: null, description: null },
      ...overrides,
    };
    salesDocuments.answers(proforma);
    return proforma;
  }

  function move(
    actor: Actor,
    reference: string,
    kind: ProformaMoveName,
    expectedStatus: ProformaStatusName,
    options: { reason?: string; approvalDate?: string } = {},
  ): Promise<void> {
    return runAs(actor.id, () =>
      commandBus.execute(
        new MoveProformaCommand(
          reference,
          kind,
          expectedStatus,
          options.reason ?? null,
          options.approvalDate === undefined
            ? null
            : CalendarDate.fromString(options.approvalDate),
          Identity.fromString(actor.id),
        ),
      ),
    );
  }

  async function auditActionsFor(reference: string): Promise<string[]> {
    const entries = await auditEntriesFor(reference);
    return entries.map((entry) => entry.action);
  }

  /** Who moves a pro-forma, at what instant, from the sales data's copy. */
  function moveContext(proforma: ProformaSummary, actor: Actor) {
    return {
      proforma,
      by: { userId: actor.id, name: actor.name },
      at: NOW,
      settled: SettledObligations.none(),
      invoicesWithDecidedReturns: new Set<string>(),
    };
  }

  function auditEntriesFor(reference: string) {
    return prisma.auditLogEntry.findMany({
      where: { recordId: reference },
      orderBy: { sequence: 'asc' },
      include: { changes: { orderBy: { position: 'asc' } } },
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
        ShiftSchedulingModule,
        AuditLoggingModule,
        FinanceModule.register(
          FinanceSettings.fromEnvironment({
            NODE_ENV: 'test',
            FINANCE_START_DATE: '2026-10-23',
          }),
        ),
      ],
    })
      .overrideProvider(SALES_DOCUMENTS)
      .useValue(salesDocuments)
      .overrideProvider(Clock)
      .useValue(new FixedClock(NOW))
      .compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    commandBus = moduleRef.get(CommandBus, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
    statuses = moduleRef.get(ProformaStatusRepository, { strict: false });
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    karimi = await createActor('کریمی');
    farhadi = await createActor('فرهادی');
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await prisma.auditLogEntry.deleteMany({
      where: { recordId: { in: references } },
    });
    await prisma.proformaStatusMove.deleteMany({
      where: { reference: { in: references } },
    });
    await prisma.proformaStatusRecord.deleteMany({
      where: { reference: { in: references } },
    });
    references = [];
  });

  afterAll(async () => {
    const ids = [karimi, farhadi].flatMap((actor) => (actor ? [actor.id] : []));
    await prisma?.user.deleteMany({ where: { id: { in: ids } } });
    await moduleRef?.close();
  });

  it('commits an approval: the record, its move by the actor as named, and one Proforma Approved entry', async () => {
    const { reference } = aProforma();

    await move(karimi, reference, 'approve', 'awaiting', {
      approvalDate: '2026-12-18',
    });

    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference },
      }),
    ).toEqual({
      reference,
      status: 'approved',
      approvalDate: new Date('2026-12-18T00:00:00.000Z'),
      statusBeforeClosing: null,
      version: 1,
    });
    expect(
      await prisma.proformaStatusMove.findMany({ where: { reference } }),
    ).toEqual([
      expect.objectContaining({
        position: 0,
        move: 'approve',
        fromStatus: 'awaiting',
        toStatus: 'approved',
        byUserId: karimi.id,
        byName: karimi.name,
        occurredAt: NOW,
        reason: null,
        approvalDate: new Date('2026-12-18T00:00:00.000Z'),
      }),
    ]);
    const entries = await auditEntriesFor(reference);
    expect(entries).toEqual([
      expect.objectContaining({
        recordType: 'Proforma',
        action: 'Approved',
        actorId: karimi.id,
        actorName: karimi.name,
        subjectField: 'proforma',
        subjectValue: '1405091401 — بازرگانی آرین سیم',
      }),
    ]);
    expect(
      entries[0].changes.map(({ field, previousValue, newValue }) => ({
        field,
        previousValue,
        newValue,
      })),
    ).toEqual([
      {
        field: 'status',
        previousValue: 'در انتظار تأیید',
        newValue: 'تأییدشده',
      },
      { field: 'approvalDate', previousValue: '', newValue: '1405/09/27' },
    ]);
  });

  it('reads the moves back: the page newest first, the list matched by reference, the dates as they were', async () => {
    const { reference } = aProforma();
    await move(karimi, reference, 'approve', 'awaiting', {
      approvalDate: '2026-12-18',
    });
    await move(farhadi, reference, 'void', 'approved', { reason: 'انصراف' });
    await move(karimi, reference, 'reopen', 'void', { reason: 'اشتباه' });

    const detail = await queryBus.execute<GetProformaQuery, ProformaDetail>(
      new GetProformaQuery(reference),
    );
    const list = await queryBus.execute<ListProformasQuery, ProformaListItem[]>(
      new ListProformasQuery(),
    );

    expect(detail.status).toBe('approved');
    expect(detail.approvalDate?.asString()).toBe('2026-12-18');
    expect(detail.allowedMoves).toEqual(['step-back', 'void', 'close']);
    expect(
      detail.history.map((each) => [each.move, each.by.name, each.reason]),
    ).toEqual([
      ['reopen', karimi.name, 'اشتباه'],
      ['void', farhadi.name, 'انصراف'],
      ['approve', karimi.name, null],
    ]);
    expect(detail.history[2].approvalDate?.asString()).toBe('2026-12-18');
    expect(
      list.map((item) => [
        item.proforma.reference,
        item.status,
        item.approvalDate?.asString() ?? null,
      ]),
    ).toEqual([[reference, 'approved', '2026-12-18']]);
    expect(await auditActionsFor(reference)).toEqual([
      'Approved',
      'Voided',
      'Reopened',
    ]);
  });

  it('rolls the move back when its audit entry cannot be written', async () => {
    const { reference } = aProforma();
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(
      move(karimi, reference, 'void', 'awaiting', { reason: 'دلیل' }),
    ).rejects.toThrow('audit store unavailable');

    expect(
      await prisma.proformaStatusRecord.findUnique({ where: { reference } }),
    ).toBeNull();
    expect(
      await prisma.proformaStatusMove.count({ where: { reference } }),
    ).toBe(0);
  });

  it('refuses the later of two first moves read untouched, writing nothing for it', async () => {
    const proforma = aProforma();
    // Both read the pro-forma untouched, before either saved.
    const first = await statuses.find(proforma.reference);
    const second = await statuses.find(proforma.reference);
    expect([first, second]).toEqual([null, null]);
    const byKarimi = ProformaStatus.untouched(proforma.reference);
    byKarimi.approve('awaiting', null, moveContext(proforma, karimi));
    const byFarhadi = ProformaStatus.untouched(proforma.reference);
    byFarhadi.voidProforma(
      'awaiting',
      'دلیل',
      moveContext(proforma, farhadi),
      NOTHING_FREED,
    );

    await runAs(karimi.id, () => statuses.save(byKarimi));
    await expect(
      runAs(farhadi.id, () => statuses.save(byFarhadi)),
    ).rejects.toBeInstanceOf(ProformaStatusChanged);

    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference: proforma.reference },
      }),
    ).toEqual(expect.objectContaining({ status: 'approved', version: 1 }));
    expect(
      await prisma.proformaStatusMove.count({
        where: { reference: proforma.reference },
      }),
    ).toBe(1);
    expect(await auditActionsFor(proforma.reference)).toEqual(['Approved']);
  });

  it('refuses the later of two moves read at the same version, writing nothing for it', async () => {
    const proforma = aProforma();
    await move(karimi, proforma.reference, 'approve', 'awaiting');
    const readByKarimi = (await statuses.find(proforma.reference))!;
    const readByFarhadi = (await statuses.find(proforma.reference))!;
    readByKarimi.stepBack('approved', 'دلیل', moveContext(proforma, karimi));
    readByFarhadi.voidProforma(
      'approved',
      'دلیل',
      moveContext(proforma, farhadi),
      NOTHING_FREED,
    );

    await runAs(karimi.id, () => statuses.save(readByKarimi));
    await expect(
      runAs(farhadi.id, () => statuses.save(readByFarhadi)),
    ).rejects.toBeInstanceOf(ProformaStatusChanged);

    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference: proforma.reference },
      }),
    ).toEqual(expect.objectContaining({ status: 'awaiting', version: 2 }));
    expect(await auditActionsFor(proforma.reference)).toEqual([
      'Approved',
      'ReturnedToPending',
    ]);
  });

  it('lets exactly one of two simultaneous moves through', async () => {
    const { reference } = aProforma();

    const outcomes = await Promise.allSettled([
      move(karimi, reference, 'approve', 'awaiting'),
      move(farhadi, reference, 'void', 'awaiting', { reason: 'دلیل' }),
    ]);

    expect(outcomes.filter((each) => each.status === 'fulfilled')).toHaveLength(
      1,
    );
    const refused = outcomes.find(
      (each): each is PromiseRejectedResult => each.status === 'rejected',
    );
    expect(refused?.reason).toBeInstanceOf(ProformaStatusChanged);
    expect(
      await prisma.proformaStatusMove.count({ where: { reference } }),
    ).toBe(1);
    expect(await auditEntriesFor(reference)).toHaveLength(1);
  });

  it('shows Proforma entries to the System Admin only: the list, the filter options and the details', async () => {
    const { reference } = aProforma();
    await move(karimi, reference, 'void', 'awaiting', { reason: 'دلیل' });
    const [entry] = await auditEntriesFor(reference);

    const listFor = (role: Role) =>
      queryBus.execute<ListAuditLogQuery, AuditLogPage>(
        new ListAuditLogQuery(1, 10, { recordId: reference }, role),
      );
    const optionsFor = (role: Role) =>
      queryBus.execute<AuditLogFilterOptionsQuery, AuditLogFilterOptions>(
        new AuditLogFilterOptionsQuery(role),
      );
    const detailsFor = (role: Role) =>
      queryBus.execute<GetAuditLogChangesQuery, AuditLogChanges>(
        new GetAuditLogChangesQuery(Identity.fromString(entry.id), role),
      );

    const adminPage = await listFor(Role.SystemAdmin);
    const adminOptions = await optionsFor(Role.SystemAdmin);
    const factoryManagerOptions = await optionsFor(Role.FactoryManager);
    const adminDetails = await detailsFor(Role.SystemAdmin);

    expect(adminPage.items).toEqual([
      expect.objectContaining({
        recordType: AuditRecordType.Proforma,
        action: 'Voided',
      }),
    ]);
    expect(await listFor(Role.FactoryManager)).toEqual({ items: [], total: 0 });
    expect(adminOptions.recordTypes).toContain(AuditRecordType.Proforma);
    expect(factoryManagerOptions.recordTypes).not.toContain(
      AuditRecordType.Proforma,
    );
    expect(factoryManagerOptions.actors).not.toContain(karimi.name);
    expect(adminDetails.subject).toEqual({
      field: 'proforma',
      value: '1405091401 — بازرگانی آرین سیم',
    });
    await expect(detailsFor(Role.FactoryManager)).rejects.toThrow();
  });
});
