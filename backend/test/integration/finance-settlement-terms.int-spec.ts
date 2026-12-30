import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { GetProformaQuery } from '@finance/application/queries/get-proforma/get-proforma.query';
import { ListProformasQuery } from '@finance/application/queries/list-proformas/list-proformas.query';
import {
  ProformaDetail,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Delivery } from '@finance/domain/value/delivery-schedule';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { SettlementTerm } from '@finance/domain/value/settlement-term';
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

// Finance area 2 against Postgres: a pro-forma's settlement terms, delivery
// schedule and obligations (finance's own tables: terms and deliveries
// replaced whole on each version-guarded save, obligations inserted once and
// then only taken out), each save with its audit entry in one transaction
// (ADR 0007), and the lost-update guard across terms and deliveries. The
// sales data is a stub (no test reaches Nosa); every case uses a fresh
// reference and deletes its own rows.

/** Any obligation id: the domain gives it. */
const ANY_ID: unknown = expect.any(String);

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');

const PREPAYMENT_30 = SettlementTerm.of({
  prepayment: true,
  amount: { kind: 'percentage', percent: 30 },
  methods: ['cash'],
  due: { basis: 'after-approval', days: 3 },
});
const REST_AFTER_INVOICE_1 = SettlementTerm.of({
  prepayment: false,
  amount: { kind: 'remainder' },
  methods: ['goods', 'cheque'],
  due: { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
});
const FIXED_ON_A_DATE = SettlementTerm.of({
  prepayment: false,
  amount: { kind: 'fixed', rials: 50_000_000n },
  methods: ['credit'],
  due: { basis: 'date', date: CalendarDate.fromString('2026-12-11') },
});

function delivery(
  number: number,
  date: string | null,
  note: string | null = null,
): Delivery {
  return {
    number,
    date: date === null ? null : CalendarDate.fromString(date),
    note,
  };
}

interface Actor {
  readonly id: string;
  readonly name: string;
}

describe('settlement terms against Postgres', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let auditLog: AuditLogRepository;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  const salesDocuments = new StubSalesDocuments();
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

  /** A fresh pro-forma in the stubbed sales data: «الکتریک پارس», 165,920,000 Rials. */
  function aProforma(): ProformaSummary {
    const reference = `int-${randomUUID()}`;
    references.push(reference);
    const proforma: ProformaSummary = {
      reference,
      number: '1405090801',
      date: CalendarDate.fromString('2026-11-29'),
      validUntil: CalendarDate.fromString('2026-12-11'),
      customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      finalAmount: 165_920_000n,
      paymentTerms: { method: null, description: null },
    };
    salesDocuments.answers(proforma);
    return proforma;
  }

  function saveTerms(
    reference: string,
    expectedVersion: number,
    terms: SettlementTerm[],
    reason: string | null = null,
  ): Promise<void> {
    return runAs(farhadi.id, () =>
      commandBus.execute(
        new SaveSettlementTermsCommand(
          reference,
          expectedVersion,
          reason,
          terms,
          Identity.fromString(farhadi.id),
        ),
      ),
    );
  }

  function saveDeliveries(
    reference: string,
    expectedVersion: number,
    deliveries: Delivery[],
    reason: string | null = null,
  ): Promise<void> {
    return runAs(farhadi.id, () =>
      commandBus.execute(
        new SaveDeliveriesCommand(
          reference,
          expectedVersion,
          reason,
          deliveries,
          Identity.fromString(farhadi.id),
        ),
      ),
    );
  }

  function approve(reference: string, approvalDate: string): Promise<void> {
    return runAs(farhadi.id, () =>
      commandBus.execute(
        new MoveProformaCommand(
          reference,
          'approve',
          'awaiting',
          null,
          CalendarDate.fromString(approvalDate),
          Identity.fromString(farhadi.id),
        ),
      ),
    );
  }

  function detailOf(reference: string): Promise<ProformaDetail> {
    return queryBus.execute<GetProformaQuery, ProformaDetail>(
      new GetProformaQuery(reference),
    );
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
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        name: `فرهادی ${id}`,
        username: `finance-${id}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SalesAccountant,
      },
    });
    farhadi = { id, name: `فرهادی ${id}` };
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    const where = { reference: { in: references } };
    await prisma.auditLogEntry.deleteMany({
      where: { recordId: { in: references } },
    });
    await prisma.proformaObligation.deleteMany({ where });
    await prisma.proformaSettlementTerm.deleteMany({ where });
    await prisma.proformaDelivery.deleteMany({ where });
    await prisma.proformaStatusMove.deleteMany({ where });
    await prisma.proformaStatusRecord.deleteMany({ where });
    references = [];
  });

  afterAll(async () => {
    if (farhadi) await prisma?.user.deleteMany({ where: { id: farhadi.id } });
    await moduleRef?.close();
  });

  it('stores the schedule, the terms as entered and the obligations an approval derives, each save audited', async () => {
    const { reference } = aProforma();

    await saveDeliveries(reference, 0, [
      delivery(1, '2026-12-26', 'مرحله اول'),
      delivery(2, null),
    ]);
    await saveTerms(reference, 1, [PREPAYMENT_30, REST_AFTER_INVOICE_1]);
    await approve(reference, '2026-12-03');

    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference },
      }),
    ).toEqual(expect.objectContaining({ status: 'approved', version: 3 }));
    expect(
      await prisma.proformaDelivery.findMany({
        where: { reference },
        orderBy: { number: 'asc' },
      }),
    ).toEqual([
      {
        reference,
        number: 1,
        date: new Date('2026-12-26T00:00:00.000Z'),
        note: 'مرحله اول',
      },
      { reference, number: 2, date: null, note: null },
    ]);
    expect(
      await prisma.proformaSettlementTerm.findMany({
        where: { reference },
        orderBy: { position: 'asc' },
      }),
    ).toEqual([
      {
        reference,
        position: 0,
        prepayment: true,
        amountKind: 'percentage',
        amount: 30n,
        methods: ['cash'],
        dueBasis: 'after-approval',
        dueDate: null,
        dueDays: 3,
        deliveryNumber: null,
      },
      {
        reference,
        position: 1,
        prepayment: false,
        amountKind: 'remainder',
        amount: null,
        methods: ['cheque', 'goods'],
        dueBasis: 'after-invoice',
        dueDate: null,
        dueDays: 30,
        deliveryNumber: 1,
      },
    ]);
    // 30% of 165,920,000 is 49,776,000, due 2026-12-03 + 3; the remainder
    // 116,144,000, due 2026-12-26 + 30.
    expect(
      await prisma.proformaObligation.findMany({
        where: { reference },
        orderBy: { position: 'asc' },
      }),
    ).toEqual([
      {
        id: ANY_ID,
        reference,
        position: 0,
        termPosition: 0,
        termTitle: 'پیش‌پرداخت',
        kind: 'firm',
        amount: 49_776_000n,
        dueDate: new Date('2026-12-06T00:00:00.000Z'),
        methods: ['cash'],
        state: 'active',
        outReason: null,
        outAt: null,
        outVersion: null,
        conversionId: null,
        returnDecisionId: null,
      },
      {
        id: ANY_ID,
        reference,
        position: 1,
        termPosition: 1,
        termTitle: 'قسط 1',
        kind: 'forecast',
        amount: 116_144_000n,
        dueDate: new Date('2027-01-25T00:00:00.000Z'),
        methods: ['cheque', 'goods'],
        state: 'active',
        outReason: null,
        outAt: null,
        outVersion: null,
        conversionId: null,
        returnDecisionId: null,
      },
    ]);
    const entries = await auditEntriesFor(reference);
    expect(entries.map((entry) => [entry.recordType, entry.action])).toEqual([
      ['Proforma', 'DeliveriesRegistered'],
      ['Proforma', 'TermsRegistered'],
      ['Proforma', 'Approved'],
    ]);
    expect(
      entries
        .slice(0, 2)
        .map((entry) =>
          entry.changes.map(({ field, previousValue, newValue }) => [
            field,
            previousValue,
            newValue,
          ]),
        ),
    ).toEqual([
      [['deliveries', '', 'تحویل 1: 1405/10/05 (مرحله اول)؛ تحویل 2: نامشخص']],
      [
        [
          'settlementTerms',
          '',
          'پیش‌پرداخت: 30 درصد، نقد/واریز، 3 روز پس از تأیید؛ قسط 1: الباقی، چک، تسویه کالایی، 30 روز پس از فاکتور تحویل 1',
        ],
      ],
    ]);
  });

  it('reads it all back: the version, the terms resolved now, the deliveries, the history and no flag', async () => {
    const { reference } = aProforma();
    await saveDeliveries(reference, 0, [delivery(1, '2026-12-26')]);
    await saveTerms(reference, 1, [PREPAYMENT_30, REST_AFTER_INVOICE_1]);
    await approve(reference, '2026-12-03');

    const detail = await detailOf(reference);
    const list = await queryBus.execute<ListProformasQuery, ProformaListItem[]>(
      new ListProformasQuery(),
    );

    expect(detail.version).toBe(3);
    expect(detail.settlement?.complete).toBe(true);
    expect(detail.settlement?.terms.map((term) => term.resolvedAmount)).toEqual(
      [49_776_000n, 116_144_000n],
    );
    expect(detail.deliveries).toEqual([delivery(1, '2026-12-26')]);
    expect(detail.history.map((entry) => entry.move)).toEqual([
      'approve',
      'register-terms',
      'register-deliveries',
    ]);
    expect(detail.obligations.map((each) => each.state)).toEqual([
      'active',
      'active',
    ]);
    expect(
      list.find((item) => item.proforma.reference === reference)?.flags,
    ).toEqual([]);
  });

  it('takes the obligations of a re-dated delivery out and stores them again re-dated, the others untouched', async () => {
    const { reference } = aProforma();
    await saveDeliveries(reference, 0, [delivery(1, '2026-12-26')]);
    await saveTerms(reference, 1, [PREPAYMENT_30, REST_AFTER_INVOICE_1]);
    await approve(reference, '2026-12-03');
    const derived = await prisma.proformaObligation.findMany({
      where: { reference },
      orderBy: { position: 'asc' },
      select: { id: true },
    });

    await saveDeliveries(
      reference,
      3,
      [delivery(1, '2027-01-05')],
      'تأخیر تولید',
    );

    const rows = await prisma.proformaObligation.findMany({
      where: { reference },
      orderBy: { position: 'asc' },
      select: { id: true },
    });
    // The stored rows kept, the re-dated one inserted beside them.
    expect(rows.slice(0, 2)).toEqual(derived);
    expect(new Set(rows.map(({ id }) => id)).size).toBe(3);
    expect(
      await prisma.proformaObligation.findMany({
        where: { reference },
        orderBy: { position: 'asc' },
        select: {
          termTitle: true,
          dueDate: true,
          state: true,
          outReason: true,
          outAt: true,
          outVersion: true,
        },
      }),
    ).toEqual([
      {
        termTitle: 'پیش‌پرداخت',
        dueDate: new Date('2026-12-06T00:00:00.000Z'),
        state: 'active',
        outReason: null,
        outAt: null,
        outVersion: null,
      },
      {
        termTitle: 'قسط 1',
        dueDate: new Date('2027-01-25T00:00:00.000Z'),
        state: 'out',
        outReason: 'delivery-date-changed',
        outAt: NOW,
        outVersion: 4,
      },
      {
        termTitle: 'قسط 1',
        dueDate: new Date('2027-02-04T00:00:00.000Z'),
        state: 'active',
        outReason: null,
        outAt: null,
        outVersion: null,
      },
    ]);
    const entries = await auditEntriesFor(reference);
    const latest = entries.at(-1)!;
    expect(latest.action).toBe('DeliveriesChanged');
    expect(
      latest.changes.map(({ field, previousValue, newValue }) => [
        field,
        previousValue,
        newValue,
      ]),
    ).toEqual([
      ['deliveries', 'تحویل 1: 1405/10/05', 'تحویل 1: 1405/10/15'],
      ['reason', '', 'تأخیر تولید'],
    ]);
  });

  it('stores a fixed amount and a fixed due date exactly', async () => {
    const { reference } = aProforma();

    await saveTerms(reference, 0, [PREPAYMENT_30, FIXED_ON_A_DATE]);

    expect(
      await prisma.proformaSettlementTerm.findFirstOrThrow({
        where: { reference, position: 1 },
        select: {
          amountKind: true,
          amount: true,
          dueBasis: true,
          dueDate: true,
          dueDays: true,
        },
      }),
    ).toEqual({
      amountKind: 'fixed',
      amount: 50_000_000n,
      dueBasis: 'date',
      dueDate: new Date('2026-12-11T00:00:00.000Z'),
      dueDays: null,
    });
    const detail = await detailOf(reference);
    expect(detail.settlement?.terms[1].term.amount).toEqual({
      kind: 'fixed',
      rials: 50_000_000n,
    });
  });

  it('rolls the save back when its audit entry cannot be written', async () => {
    const { reference } = aProforma();
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(saveTerms(reference, 0, [PREPAYMENT_30])).rejects.toThrow(
      'audit store unavailable',
    );

    expect(
      await prisma.proformaStatusRecord.findUnique({ where: { reference } }),
    ).toBeNull();
    expect(
      await prisma.proformaSettlementTerm.count({ where: { reference } }),
    ).toBe(0);
  });

  it('lets exactly one of two saves at the same version through, refusing the other as proforma-changed', async () => {
    const { reference } = aProforma();
    await saveDeliveries(reference, 0, [delivery(1, null)]);

    const outcomes = await Promise.allSettled([
      saveTerms(reference, 1, [PREPAYMENT_30]),
      saveDeliveries(reference, 1, [delivery(1, '2026-12-26')]),
    ]);

    expect(outcomes.filter((each) => each.status === 'fulfilled')).toHaveLength(
      1,
    );
    const refused = outcomes.find(
      (each): each is PromiseRejectedResult => each.status === 'rejected',
    );
    expect(refused?.reason).toBeInstanceOf(ProformaChanged);
    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference },
      }),
    ).toEqual(expect.objectContaining({ version: 2 }));
    expect(await auditEntriesFor(reference)).toHaveLength(2);
  });
});
