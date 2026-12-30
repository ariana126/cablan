import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { ConvertInvoiceCommand } from '@finance/application/commands/convert-invoice/convert-invoice.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { UndoConversionCommand } from '@finance/application/commands/undo-conversion/undo-conversion.command';
import { GetConversionProposalQuery } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.query';
import { GetProformaQuery } from '@finance/application/queries/get-proforma/get-proforma.query';
import { ListProformasQuery } from '@finance/application/queries/list-proformas/list-proformas.query';
import {
  ConversionProposalReading,
  ProformaDetail,
  ProformaListItem,
} from '@finance/application/queries/proforma.read-model';
import { BRD_TERMS } from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { ProformaChanged } from '@finance/domain/exceptions/proforma-changed.exception';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ConversionRequest } from '@finance/domain/value/conversion-proposal';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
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

// Finance area 3 against Postgres: an invoice's conversion into firm
// obligations (the conversion row, its shrinks, the obligations naming it,
// the history entry naming the invoice) and its undo, each with its audit
// entry in the version-guarded write's transaction (ADR 0007). The BRD's
// example (design §5.2): 100,000,000, a 30,000,000 prepayment, 35,000,000 and
// the rest after the invoice of delivery 1 (2026-12-26), approved 2026-12-03;
// invoice 1405100101 of 2026-12-23 gives it 10,000,000 → s = 3,000,000,
// f = 7,000,000 as 3,500,000 + 3,500,000. The sales data is a stub (no test
// reaches Nosa); every case uses a fresh reference and deletes its own rows.

const ANY_ID: unknown = expect.any(String);
const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');

interface Actor {
  readonly id: string;
  readonly name: string;
}

describe('invoice conversion against Postgres', () => {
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

  function runAs<T>(work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: farhadi.id })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  const actor = () => Identity.fromString(farhadi.id);

  /** A fresh pro-forma of 100,000,000 and its invoice of 10,000,000, in the stubbed sales data. */
  function aProformaWithAnInvoice(): {
    proforma: ProformaSummary;
    invoice: LinkedInvoice;
  } {
    const reference = `int-${randomUUID()}`;
    references.push(reference);
    const proforma: ProformaSummary = {
      reference,
      number: '1405090801',
      date: CalendarDate.fromString('2026-11-29'),
      validUntil: CalendarDate.fromString('2026-12-11'),
      customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      finalAmount: 100_000_000n,
      paymentTerms: { method: null, description: null },
    };
    const invoice: LinkedInvoice = {
      reference: `int-inv-${randomUUID()}`,
      number: '1405100101',
      date: CalendarDate.fromString('2026-12-23'),
      proformaReference: reference,
      amountForProforma: 10_000_000n,
      totalAmount: 12_000_000n,
    };
    salesDocuments.answers(proforma);
    salesDocuments.links(invoice);
    return { proforma, invoice };
  }

  /** Deliveries, the BRD's terms, then the approval: version 3. */
  async function approvedWithBrdTerms(reference: string): Promise<void> {
    await runAs(() =>
      commandBus.execute(
        new SaveDeliveriesCommand(
          reference,
          0,
          null,
          [
            {
              number: 1,
              date: CalendarDate.fromString('2026-12-26'),
              note: null,
            },
          ],
          actor(),
        ),
      ),
    );
    await runAs(() =>
      commandBus.execute(
        new SaveSettlementTermsCommand(
          reference,
          1,
          null,
          [...BRD_TERMS.list()],
          actor(),
        ),
      ),
    );
    await runAs(() =>
      commandBus.execute(
        new MoveProformaCommand(
          reference,
          'approve',
          'awaiting',
          null,
          CalendarDate.fromString('2026-12-03'),
          actor(),
        ),
      ),
    );
  }

  function proposalFor(
    reference: string,
    invoiceReference: string,
  ): Promise<ConversionProposalReading> {
    return queryBus.execute<
      GetConversionProposalQuery,
      ConversionProposalReading
    >(new GetConversionProposalQuery(reference, invoiceReference));
  }

  async function convertAsProposed(
    reference: string,
    invoiceReference: string,
    reading?: ConversionProposalReading,
  ): Promise<void> {
    const shown = reading ?? (await proposalFor(reference, invoiceReference));
    await runAs(() =>
      commandBus.execute(
        new ConvertInvoiceCommand(
          reference,
          invoiceReference,
          shown.version,
          shown.invoice.amountForProforma,
          null,
          asProposed(shown),
          actor(),
        ),
      ),
    );
  }

  function undo(
    reference: string,
    invoiceReference: string,
    expectedVersion: number,
  ): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new UndoConversionCommand(
          reference,
          invoiceReference,
          expectedVersion,
          'اشتباه در تبدیل',
          actor(),
        ),
      ),
    );
  }

  function obligationsOf(reference: string) {
    return prisma.proformaObligation.findMany({
      where: { reference },
      orderBy: { position: 'asc' },
      select: {
        termTitle: true,
        kind: true,
        amount: true,
        dueDate: true,
        state: true,
        outReason: true,
        outVersion: true,
        conversionId: true,
      },
    });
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
    await prisma.proformaConversionShrink.deleteMany({
      where: { conversion: where },
    });
    await prisma.proformaInvoiceConversion.deleteMany({ where });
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

  it('stores a conversion, its shrinks, the obligations naming it and the history entry naming the invoice, with its audit entry', async () => {
    const { proforma, invoice } = aProformaWithAnInvoice();
    const { reference } = proforma;
    await approvedWithBrdTerms(reference);

    await convertAsProposed(reference, invoice.reference);

    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference },
      }),
    ).toEqual(expect.objectContaining({ status: 'approved', version: 4 }));
    const [conversion] = await prisma.proformaInvoiceConversion.findMany({
      where: { reference },
      include: { shrinks: { orderBy: { position: 'asc' } } },
    });
    expect(conversion).toEqual({
      id: ANY_ID,
      reference,
      position: 0,
      invoiceReference: invoice.reference,
      invoiceAmount: 10_000_000n,
      prepaymentShare: 3_000_000n,
      surplus: 0n,
      reason: null,
      byUserId: farhadi.id,
      byName: farhadi.name,
      convertedAt: NOW,
      undoneByUserId: null,
      undoneByName: null,
      undoneAt: null,
      undoReason: null,
      undoneVersion: null,
      shrinks: [
        expect.objectContaining({
          position: 0,
          forecastId: ANY_ID,
          shrink: 3_500_000n,
          returnedId: ANY_ID,
          deliveryDate: new Date('2026-12-26T00:00:00.000Z'),
        }),
        expect.objectContaining({
          position: 1,
          forecastId: ANY_ID,
          shrink: 3_500_000n,
          returnedId: ANY_ID,
          deliveryDate: new Date('2026-12-26T00:00:00.000Z'),
        }),
      ],
    });
    expect(await obligationsOf(reference)).toEqual([
      // The approval's: the prepayment, firm; the two installments, forecasts.
      {
        termTitle: 'پیش‌پرداخت',
        kind: 'firm',
        amount: 30_000_000n,
        dueDate: day('2026-12-06'),
        state: 'active',
        outReason: null,
        outVersion: null,
        conversionId: null,
      },
      {
        termTitle: 'قسط 1',
        kind: 'forecast',
        amount: 35_000_000n,
        dueDate: day('2027-01-25'),
        state: 'out',
        outReason: 'converted',
        outVersion: 4,
        conversionId: null,
      },
      {
        termTitle: 'قسط 2',
        kind: 'forecast',
        amount: 35_000_000n,
        dueDate: day('2027-02-24'),
        state: 'out',
        outReason: 'converted',
        outVersion: 4,
        conversionId: null,
      },
      // The conversion's firm obligations, then the forecasts' remainders.
      {
        termTitle: 'قسط 1',
        kind: 'firm',
        amount: 3_500_000n,
        dueDate: day('2027-01-22'),
        state: 'active',
        outReason: null,
        outVersion: null,
        conversionId: conversion.id,
      },
      {
        termTitle: 'قسط 2',
        kind: 'firm',
        amount: 3_500_000n,
        dueDate: day('2027-02-21'),
        state: 'active',
        outReason: null,
        outVersion: null,
        conversionId: conversion.id,
      },
      {
        termTitle: 'قسط 1',
        kind: 'forecast',
        amount: 31_500_000n,
        dueDate: day('2027-01-25'),
        state: 'active',
        outReason: null,
        outVersion: null,
        conversionId: null,
      },
      {
        termTitle: 'قسط 2',
        kind: 'forecast',
        amount: 31_500_000n,
        dueDate: day('2027-02-24'),
        state: 'active',
        outReason: null,
        outVersion: null,
        conversionId: null,
      },
    ]);
    expect(
      await prisma.proformaStatusMove.findFirstOrThrow({
        where: { reference, position: 3 },
      }),
    ).toEqual(
      expect.objectContaining({
        move: 'convert-invoice',
        fromStatus: 'approved',
        toStatus: 'approved',
        reason: null,
        approvalDate: null,
        invoiceReference: invoice.reference,
      }),
    );
    const entries = await auditEntriesFor(reference);
    expect(entries.map((entry) => [entry.recordType, entry.action])).toEqual([
      ['Proforma', 'DeliveriesRegistered'],
      ['Proforma', 'TermsRegistered'],
      ['Proforma', 'Approved'],
      ['Proforma', 'InvoiceConverted'],
    ]);
    expect(linesOf(entries[3])).toEqual([
      ['invoice', '', '1405100101'],
      ['invoiceAmount', '', '10,000,000'],
      ['prepaymentShare', '', '3,000,000'],
      [
        'firmObligations',
        '',
        'قسط 1: 3,500,000، 1405/11/02؛ قسط 2: 3,500,000، 1405/12/02',
      ],
      [
        'forecastShrinks',
        '',
        'قسط 1: 35,000,000 → 31,500,000، 1405/11/05؛ قسط 2: 35,000,000 → 31,500,000، 1405/12/05',
      ],
    ]);
  });

  it('reads it back: the invoice converted, the obligations naming it, the list without the unconverted flag', async () => {
    const { proforma, invoice } = aProformaWithAnInvoice();
    const { reference } = proforma;
    await approvedWithBrdTerms(reference);
    const before = await queryBus.execute<
      ListProformasQuery,
      ProformaListItem[]
    >(new ListProformasQuery());
    expect(before[0].flags).toContain('invoice-to-convert');

    await convertAsProposed(reference, invoice.reference);

    const detail = await queryBus.execute<GetProformaQuery, ProformaDetail>(
      new GetProformaQuery(reference),
    );
    expect(detail.version).toBe(4);
    expect(detail.invoices).toEqual([
      expect.objectContaining({
        reference: invoice.reference,
        status: 'converted',
        canUndo: true,
      }),
    ]);
    expect(
      detail.obligations
        .filter((each) => each.conversionId !== null)
        .map(
          (each) => detail.obligationInvoices.get(each.id.asString())?.invoice,
        ),
    ).toEqual([invoice.reference, invoice.reference]);
    expect(detail.history[0]).toEqual(
      expect.objectContaining({
        move: 'convert-invoice',
        invoiceReference: invoice.reference,
      }),
    );
    const after = await queryBus.execute<
      ListProformasQuery,
      ProformaListItem[]
    >(new ListProformasQuery());
    expect(after[0].flags).not.toContain('invoice-to-convert');
    expect(after[0].flags).not.toContain('obligations-mismatch');
  });

  it('stores an undo: the conversion marked undone and kept, its firms out, the forecasts back whole, audited', async () => {
    const { proforma, invoice } = aProformaWithAnInvoice();
    const { reference } = proforma;
    await approvedWithBrdTerms(reference);
    await convertAsProposed(reference, invoice.reference);

    await undo(reference, invoice.reference, 4);

    expect(
      await prisma.proformaInvoiceConversion.findFirstOrThrow({
        where: { reference },
      }),
    ).toEqual(
      expect.objectContaining({
        undoneByUserId: farhadi.id,
        undoneByName: farhadi.name,
        undoneAt: NOW,
        undoReason: 'اشتباه در تبدیل',
        undoneVersion: 5,
      }),
    );
    const rows = await obligationsOf(reference);
    const active = rows.filter((each) => each.state === 'active');
    expect(
      active.map(({ termTitle, kind, amount }) => [termTitle, kind, amount]),
    ).toEqual([
      ['پیش‌پرداخت', 'firm', 30_000_000n],
      ['قسط 1', 'forecast', 35_000_000n],
      ['قسط 2', 'forecast', 35_000_000n],
    ]);
    expect(
      rows
        .filter((each) => each.outReason === 'conversion-undone')
        .map(({ termTitle, kind, outVersion }) => [
          termTitle,
          kind,
          outVersion,
        ]),
    ).toEqual([
      ['قسط 1', 'firm', 5],
      ['قسط 2', 'firm', 5],
      ['قسط 1', 'forecast', 5],
      ['قسط 2', 'forecast', 5],
    ]);
    const entries = await auditEntriesFor(reference);
    expect(entries.at(-1)?.action).toBe('ConversionUndone');
    expect(linesOf(entries.at(-1)!)).toEqual([
      ['invoice', '', '1405100101'],
      ['reason', '', 'اشتباه در تبدیل'],
    ]);
  });

  it('rolls the conversion back when its audit entry cannot be written', async () => {
    const { proforma, invoice } = aProformaWithAnInvoice();
    const { reference } = proforma;
    await approvedWithBrdTerms(reference);
    const obligationsBefore = await obligationsOf(reference);
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(
      convertAsProposed(reference, invoice.reference),
    ).rejects.toThrow('audit store unavailable');

    expect(
      await prisma.proformaStatusRecord.findUniqueOrThrow({
        where: { reference },
      }),
    ).toEqual(expect.objectContaining({ version: 3 }));
    expect(
      await prisma.proformaInvoiceConversion.count({ where: { reference } }),
    ).toBe(0);
    expect(await obligationsOf(reference)).toEqual(obligationsBefore);
  });

  it('lets exactly one of two conversions of the same invoice at one version through, refusing the other as proforma-changed', async () => {
    const { proforma, invoice } = aProformaWithAnInvoice();
    const { reference } = proforma;
    await approvedWithBrdTerms(reference);
    const shown = await proposalFor(reference, invoice.reference);

    const outcomes = await Promise.allSettled([
      convertAsProposed(reference, invoice.reference, shown),
      convertAsProposed(reference, invoice.reference, shown),
    ]);

    expect(outcomes.filter((each) => each.status === 'fulfilled')).toHaveLength(
      1,
    );
    const refused = outcomes.find(
      (each): each is PromiseRejectedResult => each.status === 'rejected',
    );
    expect(refused?.reason).toBeInstanceOf(ProformaChanged);
    expect(
      await prisma.proformaInvoiceConversion.count({ where: { reference } }),
    ).toBe(1);
    const entries = await auditEntriesFor(reference);
    expect(
      entries.filter((entry) => entry.action === 'InvoiceConverted'),
    ).toHaveLength(1);
  });
});

/** A `@db.Date` column's value for an ISO day. */
function day(iso: string): Date {
  return new Date(`${iso}T00:00:00.000Z`);
}

/** The proposal's rows, sent back unchanged. */
function asProposed(reading: ConversionProposalReading): ConversionRequest {
  return {
    firm: reading.proposal.firm.map(({ termPosition, amount, dueDate }) => ({
      termPosition,
      amount,
      dueDate,
    })),
    shrinks: reading.proposal.shrinks.map(
      ({ obligationId, shrink, remainderDueDate }) => ({
        obligationId,
        shrink,
        remainderDueDate,
      }),
    ),
  };
}

/** An audit entry's lines as [field, before, after]. */
function linesOf(entry: {
  changes: { field: string; previousValue: string; newValue: string }[];
}) {
  return entry.changes.map(({ field, previousValue, newValue }) => [
    field,
    previousValue,
    newValue,
  ]);
}
