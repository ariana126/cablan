import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { AllocateReceiptCommand } from '@finance/application/commands/allocate-receipt/allocate-receipt.command';
import { AwaitChequeCommand } from '@finance/application/commands/await-cheque/await-cheque.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { MoveToCreditCommand } from '@finance/application/commands/move-to-credit/move-to-credit.command';
import { ReturnChequeCommand } from '@finance/application/commands/return-cheque/return-cheque.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { CustomerAccountDetail } from '@finance/application/queries/customer-account.read-model';
import { GetCustomerAccountQuery } from '@finance/application/queries/get-customer-account/get-customer-account.query';
import { GetProformaQuery } from '@finance/application/queries/get-proforma/get-proforma.query';
import { ProformaDetail } from '@finance/application/queries/proforma.read-model';
import {
  customerLockKey,
  exclusively,
} from '@finance/application/service/customer-lock';
import { bounced } from '@finance/application/support/account-fixtures';
import { BRD_TERMS } from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { CustomerAccountChanged } from '@finance/domain/exceptions/customer-account-changed.exception';
import { ObligationNotFirm } from '@finance/domain/exceptions/obligation-not-firm.exception';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { FinanceModule } from '@finance/infrastructure/finance.module';
import { FinanceSettings } from '@finance/infrastructure/finance-settings';
import { UnitOfWork } from '@framework/application';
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

// Finance area 4 against Postgres: a customer account's allocation stored as
// its row, settlement and history entry with one `CustomerAccount` audit
// entry in the version-guarded write's transaction (ADR 0007); its rollback;
// two writes at one version leaving one; and the customer lock of design
// §5.8 — an allocation and a void of the same customer's pro-forma that
// did not see it never both committing; the treasurer's decisions on a receipt; an opening obligation's round trip; and (area 5) the two decisions on a bounced cheque. The BRD's pro-forma of 100,000,000 approved 2026-12-03:
// a firm prepayment of 30,000,000 (due 2026-12-06), forecasts after the
// invoice of delivery 1. The sales data is a stub (no test reaches Nosa);
// every case uses a fresh customer code and pro-forma reference and deletes
// its own rows.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 1405/09/16 (2026-12-07) in Tehran.
const NOW = new Date('2026-12-07T06:30:00.000Z');
const NAME = 'الکتریک پارس';

interface Actor {
  readonly id: string;
  readonly name: string;
}

describe('customer accounts against Postgres (finance area 4)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let auditLog: AuditLogRepository;
  let accounts: CustomerAccountRepository;
  let settlements: ObligationSettlements;
  let unitOfWork: UnitOfWork;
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

  /** A fresh customer with a pro-forma of 100,000,000 and a deposit of 30,000,000 in voucher 520, in the stubbed sales data. */
  function aCustomer(): {
    code: string;
    proforma: ProformaSummary;
    receipt: Receipt;
  } {
    const code = `int-${randomUUID()}`;
    const reference = `int-${randomUUID()}`;
    codes.push(code);
    references.push(reference);
    const proforma: ProformaSummary = {
      reference,
      number: '1405090801',
      date: CalendarDate.fromString('2026-11-29'),
      validUntil: CalendarDate.fromString('2026-12-11'),
      customer: { detailCode: code, name: NAME },
      finalAmount: 100_000_000n,
      paymentTerms: { method: null, description: null },
    };
    const receipt: Receipt = {
      reference: `rcp-${randomUUID()}`,
      kind: 'cash',
      customer: { detailCode: code, name: NAME },
      date: CalendarDate.fromString('2026-12-05'),
      voucherNumber: '520',
      lineInVoucher: null,
      description: 'واریز به ملی 6007',
      cheque: null,
      amount: 30_000_000n,
      chequeMismatch: false,
    };
    salesDocuments.answers(proforma);
    salesDocuments.links();
    salesDocuments.receives(receipt);
    return { code, proforma, receipt };
  }

  /** Deliveries, the BRD's terms, then the approval: version 3, a firm prepayment of 30,000,000. */
  async function approvedWithBrdTerms(reference: string): Promise<string> {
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
    const prepayment = await prisma.proformaObligation.findFirstOrThrow({
      where: { reference, kind: 'firm', state: 'active' },
    });
    return prepayment.id;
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

  function allocate(
    code: string,
    receipt: Receipt,
    reference: string,
    obligationId: string,
    amount: bigint,
    expectedVersion = 1,
  ): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new AllocateReceiptCommand(
          code,
          expectedVersion,
          receipt.reference,
          [
            {
              source: { document: 'proforma', reference },
              obligationId,
              amount,
            },
          ],
          actor(),
        ),
      ),
    );
  }

  /** The treasurer's set-aside of the customer's receipt, made on the account shown at `expectedVersion`. */
  async function setAside(
    receipt: Receipt,
    expectedVersion: number,
  ): Promise<void> {
    const account = (await loadAccount(receipt.customer.detailCode))!;
    account.setAsideReceipt(
      expectedVersion,
      receipt.reference,
      receipt,
      'تعدیل مس',
      {
        by: { userId: karimi.id, name: karimi.name },
        at: NOW,
        customerName: NAME,
      },
    );
    await accounts.save(account);
  }

  function voidProforma(reference: string): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new MoveProformaCommand(
          reference,
          'void',
          'approved',
          'دلیل',
          null,
          actor(),
        ),
      ),
    );
  }

  /**
   * A customer whose cheque 594227 of 8,000,000 settled 5,000,000 of the
   * prepayment and brought 3,000,000 of credit (version 3), then bounced as
   * `mv-3` on 2026-12-06.
   */
  async function aBouncedCheque() {
    const { code, proforma, receipt } = aCustomer();
    const held: Receipt = {
      ...receipt,
      kind: 'cheque',
      description: null,
      amount: 8_000_000n,
      cheque: {
        number: '594227',
        bank: null,
        dueDate: CalendarDate.fromString('2026-12-19'),
        standing: { state: 'in-hand', bounce: null },
      },
    };
    salesDocuments.receives(held);
    const prepayment = await approvedWithBrdTerms(proforma.reference);
    await toSales(held);
    await allocate(code, held, proforma.reference, prepayment, 5_000_000n);
    await runAs(() =>
      commandBus.execute(
        new MoveToCreditCommand(code, 2, held.reference, 3_000_000n, actor()),
      ),
    );
    salesDocuments.receives(bounced(held, 'mv-3', '2026-12-06'));
    return { code, proforma, prepayment, cheque: held.reference };
  }

  function returnToUnpaid(code: string, cheque: string): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new ReturnChequeCommand(code, 3, cheque, 'برگشت خورد', actor()),
      ),
    );
  }

  function awaitCollection(code: string, cheque: string): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new AwaitChequeCommand(
          code,
          3,
          cheque,
          'دوباره واگذار می‌شود',
          actor(),
        ),
      ),
    );
  }

  function activeSettlements(detailCode: string): Promise<number> {
    return prisma.customerAccountSettlement.count({
      where: { detailCode, undoneAt: null },
    });
  }

  /** The account as the write side loads it (the repository's `find`, not an array's). */
  function loadAccount(detailCode: string): Promise<CustomerAccount | null> {
    // eslint-disable-next-line unicorn/no-array-callback-reference -- a repository's find, not Array#find
    return accounts.find(detailCode);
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
    accounts = moduleRef.get(CustomerAccountRepository, { strict: false });
    settlements = moduleRef.get(ObligationSettlements, { strict: false });
    unitOfWork = moduleRef.get(UnitOfWork, { strict: false });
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
    await prisma.customerAccountChequeWait.deleteMany({ where: byCode });
    await prisma.customerAccountReceiptDecision.deleteMany({ where: byCode });
    await prisma.customerAccountSettlement.deleteMany({ where: byCode });
    await prisma.customerAccountOpeningObligation.deleteMany({ where: byCode });
    await prisma.customerAccountRecord.deleteMany({ where: byCode });
    await prisma.proformaObligation.deleteMany({ where: byReference });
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

  it('stores an allocation as the account row, its settlement and its history entry, with one CustomerAccount audit entry', async () => {
    const { code, proforma, receipt } = aCustomer();
    const prepayment = await approvedWithBrdTerms(proforma.reference);
    await toSales(receipt);

    await allocate(code, receipt, proforma.reference, prepayment, 13_000_000n);

    expect(
      await prisma.customerAccountRecord.findUniqueOrThrow({
        where: { detailCode: code },
      }),
    ).toEqual({ detailCode: code, openingCredit: 0n, version: 2 });
    expect(
      await prisma.customerAccountSettlement.findMany({
        where: { detailCode: code },
      }),
    ).toEqual([
      expect.objectContaining({
        detailCode: code,
        position: 0,
        kind: 'allocation',
        receiptReference: receipt.reference,
        proformaReference: proforma.reference,
        obligationId: prepayment,
        amount: 13_000_000n,
        byUserId: karimi.id,
        byName: karimi.name,
        madeAt: NOW,
        version: 2,
        undoneAt: null,
      }),
    ]);
    expect(
      await prisma.customerAccountEntry.findMany({
        where: { detailCode: code },
        orderBy: { position: 'asc' },
      }),
    ).toEqual([
      expect.objectContaining({
        position: 0,
        action: 'to-sales',
        version: 1,
        reason: null,
        amount: null,
        receiptReference: receipt.reference,
      }),
      expect.objectContaining({
        position: 1,
        action: 'allocate',
        byName: karimi.name,
        occurredAt: NOW,
        version: 2,
        reason: null,
        amount: 13_000_000n,
        receiptReference: receipt.reference,
        proformaReference: proforma.reference,
        obligationId: prepayment,
      }),
    ]);
    const entries = await auditEntriesFor(code);
    expect(
      entries.map((entry) => [
        entry.recordType,
        entry.action,
        entry.subjectField,
        entry.subjectValue,
      ]),
    ).toEqual([
      [
        'CustomerAccount',
        'ReceiptAllocatedToSales',
        'customerAccount',
        `${NAME} (${code})`,
      ],
      [
        'CustomerAccount',
        'ReceiptAllocated',
        'customerAccount',
        `${NAME} (${code})`,
      ],
    ]);
    expect(linesOf(entries[0])).toEqual([
      ['receipt', '', 'دریافت سند 520 (واریز به ملی 6007)'],
    ]);
    expect(linesOf(entries[1])).toEqual([
      ['receipt', '', 'دریافت سند 520 (واریز به ملی 6007)'],
      ['allocations', '', 'پیش‌پرداخت پیش‌فاکتور 1405090801: 13,000,000'],
    ]);
  });

  it('reads it back: the account’s page and the pro-forma’s obligation', async () => {
    const { code, proforma, receipt } = aCustomer();
    const prepayment = await approvedWithBrdTerms(proforma.reference);
    await toSales(receipt);
    await allocate(code, receipt, proforma.reference, prepayment, 13_000_000n);

    const page = await queryBus.execute<
      GetCustomerAccountQuery,
      CustomerAccountDetail
    >(new GetCustomerAccountQuery(code));
    const detail = await queryBus.execute<GetProformaQuery, ProformaDetail>(
      new GetProformaQuery(proforma.reference),
    );

    expect(page).toEqual(
      expect.objectContaining({
        version: 2,
        unallocated: 17_000_000n,
        creditBalance: 0n,
        firmOutstanding: 17_000_000n,
      }),
    );
    expect(page.history.map((entry) => entry.action)).toEqual(['allocate']);
    expect(detail.obligationSettlements.get(prepayment)).toEqual(
      expect.objectContaining({ settled: 13_000_000n, stillOwed: 17_000_000n }),
    );
  });

  it('rolls the allocation back when its audit entry cannot be written', async () => {
    const { code, proforma, receipt } = aCustomer();
    const prepayment = await approvedWithBrdTerms(proforma.reference);
    await toSales(receipt);
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(
      allocate(code, receipt, proforma.reference, prepayment, 13_000_000n),
    ).rejects.toThrow('audit store unavailable');

    const kept = await loadAccount(code);
    expect(kept?.version()).toBe(1);
    expect(
      await prisma.customerAccountSettlement.count({
        where: { detailCode: code },
      }),
    ).toBe(0);
    expect(
      await prisma.customerAccountEntry.count({ where: { detailCode: code } }),
    ).toBe(1);
  });

  it('lets exactly one of two allocations at one version through, refusing the other as customer-account-changed', async () => {
    const { code, proforma, receipt } = aCustomer();
    const prepayment = await approvedWithBrdTerms(proforma.reference);
    await toSales(receipt);

    const outcomes = await Promise.allSettled([
      allocate(code, receipt, proforma.reference, prepayment, 10_000_000n),
      allocate(code, receipt, proforma.reference, prepayment, 5_000_000n),
    ]);

    expect(outcomes.filter((each) => each.status === 'fulfilled')).toHaveLength(
      1,
    );
    const refused = outcomes.find(
      (each): each is PromiseRejectedResult => each.status === 'rejected',
    );
    expect(refused?.reason).toBeInstanceOf(CustomerAccountChanged);
    expect(
      await prisma.customerAccountSettlement.count({
        where: { detailCode: code },
      }),
    ).toBe(1);
    const entries = await auditEntriesFor(code);
    expect(entries.map((entry) => entry.action)).toEqual([
      'ReceiptAllocatedToSales',
      'ReceiptAllocated',
    ]);
  });

  it('refuses, by its conditional write alone, the later save of two accounts loaded at one version', async () => {
    const { code: detailCode } = aCustomer();
    const context = {
      by: { userId: karimi.id, name: karimi.name },
      at: NOW,
      customerName: NAME,
    };
    const first = CustomerAccount.opened(detailCode);
    first.setOpeningCredit(0, 1_000_000n, 'مانده از دفاتر قبلی', context);
    const second = CustomerAccount.opened(detailCode);
    second.setOpeningCredit(0, 2_000_000n, 'مانده از دفاتر قبلی', context);
    await runAs(() => accounts.save(first));

    await expect(runAs(() => accounts.save(second))).rejects.toBeInstanceOf(
      CustomerAccountChanged,
    );

    const third = (await runAs(() => loadAccount(detailCode)))!;
    third.setOpeningCredit(1, 3_000_000n, 'اصلاح', context);
    const stale = (await runAs(() => loadAccount(detailCode)))!;
    stale.setOpeningCredit(1, 4_000_000n, 'اصلاح', context);
    await runAs(() => accounts.save(third));
    await expect(runAs(() => accounts.save(stale))).rejects.toBeInstanceOf(
      CustomerAccountChanged,
    );
    expect(
      await prisma.customerAccountRecord.findUniqueOrThrow({
        where: { detailCode: detailCode },
      }),
    ).toEqual({ detailCode, openingCredit: 3_000_000n, version: 2 });
  });

  it('never lets an allocation and a void that did not see it both commit: one always sees the other (the customer lock)', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { code, proforma, receipt } = aCustomer();
      const { reference } = proforma;
      const prepayment = await approvedWithBrdTerms(reference);
      await toSales(receipt);

      const [allocation, voiding] = await Promise.allSettled([
        allocate(code, receipt, reference, prepayment, 13_000_000n),
        voidProforma(reference),
      ]);

      const { status, version } =
        await prisma.proformaStatusRecord.findUniqueOrThrow({
          where: { reference },
        });
      const { state, outReason } =
        await prisma.proformaObligation.findUniqueOrThrow({
          where: { id: prepayment },
        });
      const account = await loadAccount(code);
      const onAccount = await auditEntriesFor(code);
      const onProforma = await auditEntriesFor(reference);
      const audited = {
        account: onAccount.map(({ action }) => action),
        proforma: onProforma.map(({ action }) => action),
      };
      if (allocation.status === 'fulfilled') {
        // The allocation committed first: a paid pro-forma may be voided
        // (area 7b), but not by a user shown it would free nothing.
        expect(voiding.status).toBe('rejected');
        expect((voiding as PromiseRejectedResult).reason).toBeInstanceOf(
          ProformaEndingChanged,
        );
        expect([status, version]).toEqual(['approved', 3]);
        expect([state, outReason]).toEqual(['active', null]);
        expect([account?.version(), account?.creditBalance()]).toEqual([2, 0n]);
        expect(
          account
            ?.settlements()
            .map(({ kind, amount, active }) => [kind, amount, active]),
        ).toEqual([['allocation', 13_000_000n, true]]);
        expect(audited.account).toEqual([
          'ReceiptAllocatedToSales',
          'ReceiptAllocated',
        ]);
        expect(audited.proforma).not.toContain('Voided');
      } else {
        // The void committed first: the allocation saw the obligation out.
        expect(voiding.status).toBe('fulfilled');
        expect(allocation.reason).toBeInstanceOf(ObligationNotFirm);
        expect([status, version]).toEqual(['void', 4]);
        expect([state, outReason]).toEqual(['out', 'voided']);
        expect([account?.version(), account?.settlements()]).toEqual([1, []]);
        expect(audited.account).toEqual(['ReceiptAllocatedToSales']);
        expect(audited.proforma.at(-1)).toBe('Voided');
      }
    }
  });

  it('stores what the treasurer decided of a receipt, oldest first, and reads its state back', async () => {
    const { code, receipt } = aCustomer();
    await toSales(receipt);

    await runAs(() => setAside(receipt, 1));

    expect(
      await prisma.customerAccountReceiptDecision.findMany({
        where: { detailCode: code },
        orderBy: { position: 'asc' },
      }),
    ).toEqual(
      [
        { position: 0, kind: 'to-sales', reason: null, version: 1 },
        { position: 1, kind: 'set-aside', reason: 'تعدیل مس', version: 2 },
      ].map((decision) => ({
        id: expect.any(String) as unknown,
        detailCode: code,
        receiptReference: receipt.reference,
        byUserId: karimi.id,
        byName: karimi.name,
        madeAt: NOW,
        ...decision,
      })),
    );
    const stored = await loadAccount(code);
    expect(stored?.receiptStateOf(receipt.reference)).toBe('set-aside');
    const entries = await auditEntriesFor(code);
    expect(entries.map((entry) => entry.action)).toEqual([
      'ReceiptAllocatedToSales',
      'ReceiptSetAside',
    ]);
  });

  it('two writes racing on one receipt (sales allocation, treasurer set-aside) leave exactly one committed and refuse the other with customer-account-changed', async () => {
    for (let round = 0; round < 3; round += 1) {
      const { code, proforma, receipt } = aCustomer();
      const prepayment = await approvedWithBrdTerms(proforma.reference);
      await toSales(receipt);

      const [allocation, settingAside] = await Promise.allSettled([
        allocate(code, receipt, proforma.reference, prepayment, 13_000_000n),
        runAs(() =>
          exclusively(unitOfWork, [customerLockKey(code)], () =>
            setAside(receipt, 1),
          ),
        ),
      ]);

      const refused = [allocation, settingAside].flatMap((each) =>
        each.status === 'rejected' ? [each.reason as unknown] : [],
      );
      expect(refused).toEqual([expect.any(CustomerAccountChanged)]);
      const stored = await loadAccount(code);
      const allocated = allocation.status === 'fulfilled';
      expect([
        stored?.version(),
        stored?.receiptStateOf(receipt.reference),
        stored?.activeSettlements().length,
      ]).toEqual([2, ...(allocated ? ['to-sales', 1] : ['set-aside', 0])]);
    }
  });

  describe('opening obligations', () => {
    it('stores one recorded, settled and undone, and reads each step back', async () => {
      const { code, receipt } = aCustomer();
      const by = { userId: karimi.id, name: karimi.name };
      const context = { by, at: NOW, customerName: NAME };
      const dueDate = CalendarDate.fromString('2026-11-01');
      const opened = CustomerAccount.opened(code);
      opened.recordOpeningObligations(
        0,
        [{ amount: 5_000_000n, dueDate }],
        'مانده از دفاتر قبلی',
        context,
      );
      await accounts.save(opened);
      const [made] = opened.openingObligations();
      const source = { document: 'opening', reference: code } as const;

      await toSales(receipt);
      const settling = (await loadAccount(code))!;
      settling.allocate(
        2,
        receipt.reference,
        receipt,
        [
          {
            target: {
              found: 'obligation',
              obligation: settling.openingTarget(made.id)!,
            },
            amount: 2_000_000n,
          },
        ],
        context,
      );
      await accounts.save(settling);

      const settled = await settlements.activeOn([source]);
      expect(
        settled.map((each) => [each.source, each.obligationId, each.amount]),
      ).toEqual([[source, made.id, 2_000_000n]]);
      const rows = await prisma.customerAccountSettlement.findMany({
        where: { detailCode: code },
      });
      expect(rows).toEqual([
        expect.objectContaining({
          openingObligationId: made.id,
          proformaReference: null,
          obligationId: null,
          invoiceReference: null,
          invoiceObligationId: null,
        }),
      ]);
      // A settlement names one obligation at most: the CHECK.
      await expect(
        prisma.customerAccountSettlement.update({
          where: { id: rows[0].id },
          data: { proformaReference: 'pf', obligationId: null },
        }),
      ).rejects.toThrow('customer_account_settlement_one_obligation_check');

      const undoing = (await loadAccount(code))!;
      undoing.undoSettlement(3, 'allocation', rows[0].id, 'اشتباه', context, {
        receipt: (reference) => ({
          reference,
          label: reference,
          description: null,
        }),
        obligation: (ref) => ({
          source: ref.source,
          documentNumber: null,
          title: 'تعهد اولیه',
        }),
      });
      undoing.undoOpeningObligation(4, made.id, 'دو بار ثبت شد', context);
      await accounts.save(undoing);

      const stored = (await loadAccount(code))!;
      expect(stored.activeOpeningObligations()).toEqual([]);
      expect(stored.openingObligations()).toEqual([
        {
          id: made.id,
          amount: 5_000_000n,
          dueDate,
          active: false,
          recorded: {
            by,
            at: NOW,
            reason: 'مانده از دفاتر قبلی',
            version: 1,
          },
          undo: { by, at: NOW, reason: 'دو بار ثبت شد', version: 5 },
        },
      ]);
      expect(
        stored.entries().map((each) => [each.action, each.obligation]),
      ).toEqual([
        ['record-opening-obligation', { source, obligationId: made.id }],
        ['to-sales', null],
        ['allocate', { source, obligationId: made.id }],
        ['undo-allocation', { source, obligationId: made.id }],
        ['undo-opening-obligation', { source, obligationId: made.id }],
      ]);
    });
  });

  describe('a bounced cheque (area 5)', () => {
    it('stores a wait with its audit entry, and reads it back on the account and the pro-forma', async () => {
      const { code, proforma, cheque } = await aBouncedCheque();

      await awaitCollection(code, cheque);

      expect(
        await prisma.customerAccountChequeWait.findMany({
          where: { detailCode: code },
        }),
      ).toEqual([
        {
          id: expect.any(String) as unknown,
          detailCode: code,
          position: 0,
          receiptReference: cheque,
          bounceReference: 'mv-3',
          byUserId: karimi.id,
          byName: karimi.name,
          awaitedAt: NOW,
          reason: 'دوباره واگذار می‌شود',
          version: 4,
        },
      ]);
      const entries = await auditEntriesFor(code);
      expect(entries.map((entry) => entry.action)).toEqual([
        'ReceiptAllocatedToSales',
        'ReceiptAllocated',
        'MovedToCredit',
        'ChequeAwaitingCollection',
      ]);
      expect(linesOf(entries[3])).toEqual([
        ['receipt', '', 'چک 594227'],
        ['reason', '', 'دوباره واگذار می‌شود'],
      ]);
      const page = await queryBus.execute<
        GetCustomerAccountQuery,
        CustomerAccountDetail
      >(new GetCustomerAccountQuery(code));
      const detail = await queryBus.execute<GetProformaQuery, ProformaDetail>(
        new GetProformaQuery(proforma.reference),
      );
      expect(page.flags).toEqual(['bounced-cheque-awaiting']);
      expect(detail.flags).toContain('bounced-cheque-awaiting');
    });

    it('rolls a wait back when its audit entry cannot be written', async () => {
      const { code, cheque } = await aBouncedCheque();
      jest
        .spyOn(auditLog, 'record')
        .mockRejectedValueOnce(new Error('audit store unavailable'));

      await expect(awaitCollection(code, cheque)).rejects.toThrow(
        'audit store unavailable',
      );

      expect(
        await prisma.customerAccountChequeWait.count({
          where: { detailCode: code },
        }),
      ).toBe(0);
      const account = await runAs(() => loadAccount(code));
      expect(account?.version()).toBe(3);
    });

    it('returns a cheque to unpaid: both settlements undone with one audit entry', async () => {
      const { code, cheque } = await aBouncedCheque();

      await returnToUnpaid(code, cheque);

      expect(await activeSettlements(code)).toBe(0);
      const undone = await prisma.customerAccountSettlement.findMany({
        where: { detailCode: code },
        orderBy: { position: 'asc' },
      });
      expect(
        undone.map((each) => [each.kind, each.undoReason, each.undoneVersion]),
      ).toEqual([
        ['allocation', 'برگشت خورد', 4],
        ['credit-move', 'برگشت خورد', 4],
      ]);
      const entries = await auditEntriesFor(code);
      expect(entries.map((entry) => entry.action)).toEqual([
        'ReceiptAllocatedToSales',
        'ReceiptAllocated',
        'MovedToCredit',
        'ChequeReturnedToUnpaid',
      ]);
      expect(linesOf(entries[3])).toEqual([
        ['receipt', '', 'چک 594227'],
        ['allocations', '', 'پیش‌پرداخت پیش‌فاکتور 1405090801: 5,000,000'],
        ['amount', '', '3,000,000'],
        ['reason', '', 'برگشت خورد'],
      ]);
    });

    it('lets exactly one of two returns at one version through, refusing the other as customer-account-changed', async () => {
      const { code, cheque } = await aBouncedCheque();

      const outcomes = await Promise.allSettled([
        returnToUnpaid(code, cheque),
        returnToUnpaid(code, cheque),
      ]);

      expect(
        outcomes.filter((each) => each.status === 'fulfilled'),
      ).toHaveLength(1);
      const refused = outcomes.find(
        (each): each is PromiseRejectedResult => each.status === 'rejected',
      );
      expect(refused?.reason).toBeInstanceOf(CustomerAccountChanged);
      const entries = await auditEntriesFor(code);
      expect(
        entries.filter((entry) => entry.action === 'ChequeReturnedToUnpaid'),
      ).toHaveLength(1);
    });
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
