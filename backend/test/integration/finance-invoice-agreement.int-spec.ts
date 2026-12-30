import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { AllocateReceiptCommand } from '@finance/application/commands/allocate-receipt/allocate-receipt.command';
import { ConvertInvoiceCommand } from '@finance/application/commands/convert-invoice/convert-invoice.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { RemoveInvoiceTermsCommand } from '@finance/application/commands/remove-invoice-terms/remove-invoice-terms.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveInvoiceTermsCommand } from '@finance/application/commands/save-invoice-terms/save-invoice-terms.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { CustomerAccountDetail } from '@finance/application/queries/customer-account.read-model';
import { GetConversionProposalQuery } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.query';
import { GetCustomerAccountQuery } from '@finance/application/queries/get-customer-account/get-customer-account.query';
import { GetInvoiceQuery } from '@finance/application/queries/get-invoice/get-invoice.query';
import { InvoiceDetail } from '@finance/application/queries/invoice.read-model';
import { ConversionProposalReading } from '@finance/application/queries/proforma.read-model';
import { InvoiceConversionReader } from '@finance/application/service/invoice-conversion.reader';
import { BRD_TERMS } from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import {
  TWO_INSTALMENTS,
  WHOLE_ON_INVOICE_DAY,
} from '@finance/application/support/invoice-fixtures';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { InvoiceAgreementChanged } from '@finance/domain/exceptions/invoice-agreement-changed.exception';
import { InvoiceHasOwnTerms } from '@finance/domain/exceptions/invoice-has-own-terms.exception';
import { InvoiceStillConverted } from '@finance/domain/exceptions/invoice-still-converted.exception';
import { ObligationNotFirm } from '@finance/domain/exceptions/obligation-not-firm.exception';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { InvoiceAgreement } from '@finance/domain/invoice-agreement.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { InvoiceAgreementRepository } from '@finance/domain/service/invoice-agreement.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { InvoiceTerms } from '@finance/domain/value/invoice-terms';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
import { UnlinkedInvoice } from '@finance/domain/value/unlinked-invoice';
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

import { allocateToSales } from './support/receipt-decisions';

// Finance area 3b against Postgres: an invoice's own terms stored as its row,
// instalments, obligations and history with one `SalesInvoice` audit entry in
// the version-guarded write's transaction (ADR 0007); their rollback; the
// invoice's lock — a payment of it, or its conversion, and a change of its
// terms never both committing; and a settlement naming one obligation. The
// invoice of 50,000,000 is dated 2026-12-24. The sales data is a stub (no
// test reaches Nosa); every case uses fresh references and codes and deletes
// its own rows.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const NAME = 'پناهنده';

interface Actor {
  readonly id: string;
  readonly name: string;
}

describe('invoices’ own terms against Postgres (finance area 3b)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let auditLog: AuditLogRepository;
  let agreements: InvoiceAgreementRepository;
  let accounts: CustomerAccountRepository;
  let conversions: InvoiceConversionReader;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  const salesDocuments = new StubSalesDocuments();
  let karimi: Actor;
  let references: string[] = [];
  let codes: string[] = [];

  function runAs<T>(work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: karimi.id })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  const actor = () => Identity.fromString(karimi.id);

  /** A fresh customer's invoice 10800 of 50,000,000 no pro-forma stands behind, and its deposit of 30,000,000 in voucher 520, in the stubbed sales data. */
  function anInvoice() {
    const code = `int-${randomUUID()}`;
    const reference = `int-${randomUUID()}`;
    codes.push(code);
    references.push(reference);
    const customer = { detailCode: code, name: NAME };
    const invoice: UnlinkedInvoice = {
      reference,
      number: '10800',
      date: CalendarDate.fromString('2026-12-24'),
      customer,
      amount: 50_000_000n,
      totalAmount: 50_000_000n,
    };
    const receipt: Receipt = {
      reference: `rcp-${randomUUID()}`,
      kind: 'cash',
      customer,
      date: CalendarDate.fromString('2026-12-05'),
      voucherNumber: '520',
      lineInVoucher: null,
      description: null,
      cheque: null,
      amount: 30_000_000n,
      chequeMismatch: false,
    };
    salesDocuments.answers();
    salesDocuments.links();
    salesDocuments.leavesUnlinked(invoice);
    salesDocuments.receives(receipt);
    return { code, reference, invoice, receipt };
  }

  function saveTerms(
    reference: string,
    expectedVersion = 0,
    terms: InvoiceTerms = TWO_INSTALMENTS,
  ): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new SaveInvoiceTermsCommand(
          reference,
          expectedVersion,
          50_000_000n,
          expectedVersion === 0 ? null : 'توافق جدید',
          terms.list(),
          actor(),
        ),
      ),
    );
  }

  /** The treasurer's decision on the customer's receipt: the account's version 1. */
  function toSales(receipt: Receipt): Promise<void> {
    return runAs(() =>
      allocateToSales(
        accounts,
        receipt,
        { userId: karimi.id, name: karimi.name },
        NOW,
      ),
    );
  }

  function pay(
    code: string,
    receipt: Receipt,
    reference: string,
    obligationId: string,
  ): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new AllocateReceiptCommand(
          code,
          1,
          receipt.reference,
          [
            {
              source: { document: 'invoice', reference },
              obligationId,
              amount: 5_000_000n,
            },
          ],
          actor(),
        ),
      ),
    );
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

  /** The first instalment of the terms in force. */
  async function firstInstalment(reference: string): Promise<string> {
    const row = await prisma.invoiceObligation.findFirstOrThrow({
      where: { reference, state: 'active', termPosition: 0 },
    });
    return row.id;
  }

  /** The agreement as the write side loads it (the repository's `find`, not an array's). */
  function loadAgreement(reference: string): Promise<InvoiceAgreement | null> {
    // eslint-disable-next-line unicorn/no-array-callback-reference -- a repository's find, not Array#find
    return agreements.find(reference);
  }

  function auditEntriesFor(recordId: string) {
    return prisma.auditLogEntry.findMany({
      where: { recordId },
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
    agreements = moduleRef.get(InvoiceAgreementRepository, { strict: false });
    accounts = moduleRef.get(CustomerAccountRepository, { strict: false });
    conversions = moduleRef.get(InvoiceConversionReader, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    const id = randomUUID();
    await prisma.user.create({
      data: {
        id,
        name: `کریمی ${id}`,
        username: `finance-${id}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SalesAccountant,
      },
    });
    karimi = { id, name: `کریمی ${id}` };
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    const byCode = { detailCode: { in: codes } };
    const byReference = { reference: { in: references } };
    await prisma.auditLogEntry.deleteMany({
      where: { recordId: { in: [...codes, ...references] } },
    });
    await prisma.customerAccountEntry.deleteMany({ where: byCode });
    await prisma.customerAccountSettlement.deleteMany({ where: byCode });
    await prisma.customerAccountReceiptDecision.deleteMany({ where: byCode });
    await prisma.customerAccountRecord.deleteMany({ where: byCode });
    await prisma.invoiceAgreementEntry.deleteMany({ where: byReference });
    await prisma.invoiceObligation.deleteMany({ where: byReference });
    await prisma.invoiceTermRecord.deleteMany({ where: byReference });
    await prisma.invoiceAgreementRecord.deleteMany({ where: byReference });
    await prisma.proformaConversionShrink.deleteMany({
      where: { conversion: byReference },
    });
    await prisma.proformaObligation.deleteMany({ where: byReference });
    await prisma.proformaInvoiceConversion.deleteMany({ where: byReference });
    await prisma.proformaSettlementTerm.deleteMany({ where: byReference });
    await prisma.proformaDelivery.deleteMany({ where: byReference });
    await prisma.proformaStatusMove.deleteMany({ where: byReference });
    await prisma.proformaStatusRecord.deleteMany({ where: byReference });
    references = [];
    codes = [];
  });

  afterAll(async () => {
    if (karimi) await prisma?.user.deleteMany({ where: { id: karimi.id } });
    await moduleRef?.close();
  });

  it('stores the terms, their firm obligations and the history, reads them back equal, with one SalesInvoice audit entry', async () => {
    const { reference } = anInvoice();

    await saveTerms(reference);

    const stored = await runAs(() => loadAgreement(reference));
    expect(stored?.version()).toBe(1);
    expect(stored?.terms()?.list()).toEqual(TWO_INSTALMENTS.list());
    expect(
      stored
        ?.obligations()
        .map((each) => [
          each.termTitle,
          each.kind,
          each.amount,
          each.dueDate.asString(),
          each.methods,
          each.state,
        ]),
    ).toEqual([
      ['قسط 1', 'firm', 20_000_000n, '2026-12-24', ['cash'], 'active'],
      ['قسط 2', 'firm', 30_000_000n, '2027-02-22', ['cheque'], 'active'],
    ]);
    expect(stored?.history()).toEqual([
      {
        action: 'register-terms',
        by: { userId: karimi.id, name: karimi.name },
        at: NOW,
        reason: null,
      },
    ]);
    const entries = await auditEntriesFor(reference);
    expect(
      entries.map((entry) => [
        entry.recordType,
        entry.action,
        entry.subjectField,
        entry.subjectValue,
      ]),
    ).toEqual([
      [
        'SalesInvoice',
        'InvoiceTermsRegistered',
        'salesInvoice',
        'فاکتور 10800',
      ],
    ]);
    expect(linesOf(entries[0])).toEqual([
      [
        'settlementTerms',
        '',
        'قسط 1: 40 درصد، نقد/واریز، 0 روز پس از فاکتور؛ قسط 2: الباقی، چک، 60 روز پس از فاکتور',
      ],
    ]);
  });

  it('keeps the obligations a change and a removal take out, and leaves no terms after the removal', async () => {
    const { reference } = anInvoice();
    await saveTerms(reference);
    await saveTerms(reference, 1, WHOLE_ON_INVOICE_DAY);

    await runAs(() =>
      commandBus.execute(
        new RemoveInvoiceTermsCommand(reference, 2, 'اشتباه ثبت شد', actor()),
      ),
    );

    const stored = await runAs(() => loadAgreement(reference));
    expect(stored?.terms()).toBeNull();
    expect(
      stored
        ?.obligations()
        .map((each) => [each.amount, each.state, each.outVersion]),
    ).toEqual([
      [20_000_000n, 'out', 2],
      [30_000_000n, 'out', 2],
      [50_000_000n, 'out', 3],
    ]);
    const entries = await auditEntriesFor(reference);
    expect(entries.map((entry) => entry.action)).toEqual([
      'InvoiceTermsRegistered',
      'InvoiceTermsChanged',
      'InvoiceTermsRemoved',
    ]);
    expect(linesOf(entries[2])).toEqual([['reason', '', 'اشتباه ثبت شد']]);
  });

  it('rolls the terms back when their audit entry cannot be written', async () => {
    const { reference } = anInvoice();
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(saveTerms(reference)).rejects.toThrow(
      'audit store unavailable',
    );

    expect(await runAs(() => loadAgreement(reference))).toBeNull();
    expect(await prisma.invoiceObligation.count({ where: { reference } })).toBe(
      0,
    );
  });

  it('refuses, by its conditional write alone, the later save of two agreements loaded at one version', async () => {
    const { reference, invoice } = anInvoice();
    const context = {
      invoice,
      by: { userId: karimi.id, name: karimi.name },
      at: NOW,
      settled: SettledObligations.none(),
      returnDecided: false,
    };
    const entered = () => {
      const agreement = InvoiceAgreement.untouched(reference);
      agreement.saveTerms(
        { version: 0, amount: 50_000_000n },
        TWO_INSTALMENTS,
        null,
        0n,
        context,
      );
      return agreement;
    };
    const first = entered();
    const second = entered();
    await runAs(() => agreements.save(first));

    await expect(runAs(() => agreements.save(second))).rejects.toBeInstanceOf(
      InvoiceAgreementChanged,
    );

    const third = (await runAs(() => loadAgreement(reference)))!;
    const stale = (await runAs(() => loadAgreement(reference)))!;
    third.removeTerms(1, 'اشتباه', context);
    stale.removeTerms(1, 'اشتباه', context);
    await runAs(() => agreements.save(third));
    await expect(runAs(() => agreements.save(stale))).rejects.toBeInstanceOf(
      InvoiceAgreementChanged,
    );
    expect(
      await prisma.invoiceAgreementEntry.count({ where: { reference } }),
    ).toBe(2);
  });

  it('stores a payment of its obligation under the invoice’s pair alone, and reads it back on the account and the invoice', async () => {
    const { code, reference, receipt } = anInvoice();
    await saveTerms(reference);
    const obligation = await firstInstalment(reference);

    await toSales(receipt);
    await pay(code, receipt, reference, obligation);

    const pair = {
      proformaReference: null,
      obligationId: null,
      invoiceReference: reference,
      invoiceObligationId: obligation,
    };
    expect(
      await prisma.customerAccountSettlement.findMany({
        where: { detailCode: code },
      }),
    ).toEqual([expect.objectContaining({ ...pair, amount: 5_000_000n })]);
    expect(
      await prisma.customerAccountEntry.findMany({
        where: { detailCode: code, action: 'allocate' },
      }),
    ).toEqual([expect.objectContaining(pair)]);
    const page = await queryBus.execute<
      GetCustomerAccountQuery,
      CustomerAccountDetail
    >(new GetCustomerAccountQuery(code));
    const detail = await queryBus.execute<GetInvoiceQuery, InvoiceDetail>(
      new GetInvoiceQuery(reference),
    );
    expect(page.firmOutstanding).toBe(45_000_000n);
    expect(page.settlements[0].obligation).toEqual({
      proformaReference: null,
      proformaNumber: null,
      invoiceReference: reference,
      invoiceNumber: '10800',
      obligationId: obligation,
      title: 'قسط 1 فاکتور 10800',
      opening: false,
      openingDueDate: null,
    });
    expect([detail.stillOwed, detail.canRemoveTerms]).toEqual([
      45_000_000n,
      false,
    ]);
  });

  it('refuses, by its CHECK, a settlement naming both a pro-forma’s and an invoice’s obligation', async () => {
    const { code, reference, receipt } = anInvoice();
    await saveTerms(reference);
    await toSales(receipt);
    await pay(code, receipt, reference, await firstInstalment(reference));

    await expect(
      prisma.customerAccountSettlement.updateMany({
        where: { detailCode: code },
        data: { proformaReference: 'ref-1' },
      }),
    ).rejects.toThrow('customer_account_settlement_one_obligation_check');
  });

  it('never lets a payment and a change of the terms both commit: no paid obligation goes out (the invoice’s lock)', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { code, reference, receipt } = anInvoice();
      await saveTerms(reference);
      const obligation = await firstInstalment(reference);

      await toSales(receipt);

      const [payment, change] = await Promise.allSettled([
        pay(code, receipt, reference, obligation),
        saveTerms(reference, 1, WHOLE_ON_INVOICE_DAY),
      ]);

      const { state } = await prisma.invoiceObligation.findUniqueOrThrow({
        where: { id: obligation },
      });
      const settlements = await prisma.customerAccountSettlement.count({
        where: { detailCode: code, undoneAt: null },
      });
      if (payment.status === 'fulfilled') {
        // The payment committed first: the change saw it settled.
        expect(change.status).toBe('rejected');
        expect((change as PromiseRejectedResult).reason).toBeInstanceOf(
          ObligationSettled,
        );
        expect([state, settlements]).toEqual(['active', 1]);
      } else {
        // The change committed first: the payment saw the obligation out.
        expect(change.status).toBe('fulfilled');
        expect(payment.reason).toBeInstanceOf(ObligationNotFirm);
        expect([state, settlements]).toEqual(['out', 0]);
      }
    }
  });

  it('never lets its terms and its conversion on a pro-forma both commit: the sale is owed once (the invoice’s lock)', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { code, reference, invoice } = anInvoice();
      const proforma = `int-${randomUUID()}`;
      references.push(proforma);
      salesDocuments.answers({
        reference: proforma,
        number: '1405090801',
        date: CalendarDate.fromString('2026-11-29'),
        validUntil: CalendarDate.fromString('2026-12-11'),
        customer: { detailCode: code, name: NAME },
        finalAmount: 100_000_000n,
        paymentTerms: { method: null, description: null },
      });
      // Each request read the invoice at another moment: unlinked, then linked.
      salesDocuments.links({
        reference,
        number: invoice.number,
        date: invoice.date,
        proformaReference: proforma,
        amountForProforma: 50_000_000n,
        totalAmount: 50_000_000n,
      });
      await approvedWithBrdTerms(proforma);
      const { proposal } = await queryBus.execute<
        GetConversionProposalQuery,
        ConversionProposalReading
      >(new GetConversionProposalQuery(proforma, reference));

      const [terms, conversion] = await Promise.allSettled([
        saveTerms(reference),
        runAs(() =>
          commandBus.execute(
            new ConvertInvoiceCommand(
              proforma,
              reference,
              3,
              50_000_000n,
              null,
              { firm: proposal.firm, shrinks: proposal.shrinks },
              actor(),
            ),
          ),
        ),
      ]);

      const converted = await conversions.activeAmountOf(reference);
      const stored = await runAs(() => loadAgreement(reference));
      if (terms.status === 'fulfilled') {
        expect(conversion.status).toBe('rejected');
        expect((conversion as PromiseRejectedResult).reason).toBeInstanceOf(
          InvoiceHasOwnTerms,
        );
        expect([stored?.activeTotal(), converted]).toEqual([50_000_000n, 0n]);
      } else {
        expect(conversion.status).toBe('fulfilled');
        expect(terms.reason).toBeInstanceOf(InvoiceStillConverted);
        expect([stored, converted]).toEqual([null, 50_000_000n]);
      }
    }
  });

  it('adds up an invoice’s active conversions on every pro-forma, an undone one left out', async () => {
    const { reference } = anInvoice();
    const made = {
      invoiceReference: reference,
      prepaymentShare: 0n,
      surplus: 0n,
      byUserId: karimi.id,
      byName: karimi.name,
      convertedAt: NOW,
    };
    for (const [amount, undoneAt] of [
      [10_000_000n, null],
      [15_000_000n, null],
      [20_000_000n, NOW],
    ] as const) {
      const proforma = `int-${randomUUID()}`;
      references.push(proforma);
      await prisma.proformaStatusRecord.create({
        data: {
          reference: proforma,
          status: 'approved',
          version: 0,
        },
      });
      await prisma.proformaInvoiceConversion.create({
        data: {
          ...made,
          id: randomUUID(),
          reference: proforma,
          position: 0,
          invoiceAmount: amount,
          undoneAt,
        },
      });
    }

    expect(await conversions.activeAmountOf(reference)).toBe(25_000_000n);
    expect(await conversions.activeAmountOf(`int-${randomUUID()}`)).toBe(0n);
  });
});

function linesOf(entry: {
  changes: { field: string; previousValue: string; newValue: string }[];
}) {
  return entry.changes.map(({ field, previousValue, newValue }) => [
    field,
    previousValue,
    newValue,
  ]);
}
