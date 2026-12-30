import { randomUUID } from 'node:crypto';

import {
  AuditAction,
  AuditLogRepository,
} from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { AllocateReceiptCommand } from '@finance/application/commands/allocate-receipt/allocate-receipt.command';
import { ConvertInvoiceCommand } from '@finance/application/commands/convert-invoice/convert-invoice.command';
import { LinkProformaCommand } from '@finance/application/commands/link-proforma/link-proforma.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { RemoveProformaLinkCommand } from '@finance/application/commands/remove-proforma-link/remove-proforma-link.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { GetConversionProposalQuery } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.query';
import { ConversionProposalReading } from '@finance/application/queries/proforma.read-model';
import {
  customerLockKey,
  exclusively,
} from '@finance/application/service/customer-lock';
import { ProformaLinkReader } from '@finance/application/service/proforma-link.reader';
import { prepaymentOf } from '@finance/application/support/account-fixtures';
import { BRD_TERMS } from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ObligationNotFirm } from '@finance/domain/exceptions/obligation-not-firm.exception';
import { ProformaAlreadyReplaced } from '@finance/domain/exceptions/proforma-already-replaced.exception';
import { ProformaEndingChanged } from '@finance/domain/exceptions/proforma-ending-changed.exception';
import { ProformaReplaced } from '@finance/domain/exceptions/proforma-replaced.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaLinkView } from '@finance/domain/value/proforma-link';
import { ProformaStatusName } from '@finance/domain/value/proforma-status-name';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { SettledObligations } from '@finance/domain/value/settled-obligations';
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

// Finance area 7b against Postgres: a replacement written on three records at
// once (the old pro-forma ended, its customer's account, the new pro-forma's
// link), all or none; its races with another replacement, a payment and a
// reopen; and a removed link kept. The writes are the real commands'.
// Design §5.2's figures: the BRD's
// pro-forma of 100,000,000 with a prepayment of 30,000,000, paid 20,000,000
// by receipt 520; invoice 10347 of 20,000,000 uses 6,000,000 of it. The
// sales data is a stub (no test reaches Nosa); every case uses fresh
// references and deletes its own rows.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 1405/10/21 (2027-01-11) in Tehran.
const NOW = new Date('2027-01-11T06:30:00.000Z');
const NAME = 'الکتریک پارس';
const START = '2026-10-23';
const PAID = 20_000_000n;
const REASON = 'تغییر سایز کابل';

/** One customer's old pro-forma, two new ones, and receipt 520. */
interface Deal {
  readonly code: string;
  readonly old: ProformaSummary;
  readonly next: ProformaSummary;
  readonly rival: ProformaSummary;
  readonly receipt: Receipt;
}

describe('agreement changes against Postgres (finance area 7b)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let unitOfWork: UnitOfWork;
  let accounts: CustomerAccountRepository;
  let proformas: ProformaStatusRepository;
  let settlements: ObligationSettlements;
  let links: ProformaLinkReader;
  let auditLog: AuditLogRepository;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  const salesDocuments = new StubSalesDocuments();
  let karimi: { readonly id: string; readonly name: string };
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
  const by = () => ({ userId: karimi.id, name: karimi.name });

  function proformaOf(
    code: string,
    number: string,
    finalAmount: bigint,
  ): ProformaSummary {
    const reference = `int-${randomUUID()}`;
    references.push(reference);
    return {
      reference,
      number,
      date: CalendarDate.fromString('2026-11-29'),
      validUntil: CalendarDate.fromString('2026-12-11'),
      customer: { detailCode: code, name: NAME },
      finalAmount,
      paymentTerms: { method: null, description: null },
    };
  }

  /** The old one approved with the BRD's terms (version 3), nothing paid; the receipt allocated to sales (the account's version 1). */
  async function aDeal(): Promise<Deal> {
    const code = `int-${randomUUID()}`;
    codes.push(code);
    const deal: Deal = {
      code,
      old: proformaOf(code, '1405090801', 100_000_000n),
      next: proformaOf(code, '1405100501', 80_000_000n),
      rival: proformaOf(code, '1405100502', 80_000_000n),
      receipt: {
        reference: `rcp-${randomUUID()}`,
        kind: 'cash',
        customer: { detailCode: code, name: NAME },
        date: CalendarDate.fromString('2026-12-15'),
        voucherNumber: '520',
        lineInVoucher: null,
        description: 'واریز به ملی 6007',
        cheque: null,
        amount: PAID,
        chequeMismatch: false,
      },
    };
    salesDocuments.answers(deal.old, deal.next, deal.rival);
    salesDocuments.links();
    salesDocuments.receives(deal.receipt);
    const { reference } = deal.old;
    const delivery = {
      number: 1,
      date: CalendarDate.fromString('2026-12-26'),
      note: null,
    };
    for (const command of [
      new SaveDeliveriesCommand(reference, 0, null, [delivery], actor()),
      new SaveSettlementTermsCommand(
        reference,
        1,
        null,
        [...BRD_TERMS.list()],
        actor(),
      ),
      new MoveProformaCommand(
        reference,
        'approve',
        'awaiting',
        null,
        CalendarDate.fromString('2026-12-03'),
        actor(),
      ),
    ]) {
      await runAs(() => commandBus.execute(command));
    }
    await runAs(() => allocateToSales(accounts, deal.receipt, by(), NOW));
    return deal;
  }

  async function prepaymentIdOf({ old }: Deal): Promise<string> {
    return prepaymentOf(await load(old)).id.asString();
  }

  /** Receipt 520 whole on the prepayment: the account's version 2. */
  async function pay(deal: Deal): Promise<void> {
    await payOn(await prepaymentIdOf(deal), deal);
  }

  async function payOn(
    obligationId: string,
    { code, old, receipt }: Deal,
  ): Promise<void> {
    await runAs(() =>
      commandBus.execute(
        new AllocateReceiptCommand(
          code,
          1,
          receipt.reference,
          [
            {
              source: { document: 'proforma', reference: old.reference },
              obligationId,
              amount: PAID,
            },
          ],
          actor(),
        ),
      ),
    );
  }

  /** Invoice 10347 of 20,000,000, converted as proposed (version 4). */
  async function convert({ old }: Deal): Promise<LinkedInvoice> {
    const invoice: LinkedInvoice = {
      reference: `int-inv-${randomUUID()}`,
      number: '10347',
      date: CalendarDate.fromString('2026-12-23'),
      proformaReference: old.reference,
      amountForProforma: 20_000_000n,
      totalAmount: 20_000_000n,
    };
    salesDocuments.links(invoice);
    const { version, proposal } = await queryBus.execute<
      GetConversionProposalQuery,
      ConversionProposalReading
    >(new GetConversionProposalQuery(old.reference, invoice.reference));
    await runAs(() =>
      commandBus.execute(
        new ConvertInvoiceCommand(
          old.reference,
          invoice.reference,
          version,
          invoice.amountForProforma,
          null,
          {
            firm: proposal.firm.map(({ termPosition, amount, dueDate }) => ({
              termPosition,
              amount,
              dueDate,
            })),
            shrinks: proposal.shrinks.map(
              ({ obligationId, shrink, remainderDueDate }) => ({
                obligationId,
                shrink,
                remainderDueDate,
              }),
            ),
          },
          actor(),
        ),
      ),
    );
    return invoice;
  }

  async function load({ reference }: ProformaSummary): Promise<ProformaStatus> {
    return (
      (await proformas.find(reference)) ?? ProformaStatus.untouched(reference)
    );
  }

  async function loadAccount(code: string): Promise<CustomerAccount> {
    return (await accounts.find(code)) ?? CustomerAccount.opened(code);
  }

  function voidOld({ old }: Deal, toCredit: bigint): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new MoveProformaCommand(
          old.reference,
          'void',
          'approved',
          REASON,
          null,
          actor(),
          { toCredit, released: 0n },
        ),
      ),
    );
  }

  /** Records `next`, at `version`, as replacing the deal's old pro-forma, ended with it when it is still approved. */
  function replace(
    { old, next: first }: Deal,
    {
      next = first,
      version = 0,
      expectedStatus = 'approved',
      toCredit = 0n,
      released = 0n,
    }: {
      next?: ProformaSummary;
      version?: number;
      expectedStatus?: ProformaStatusName;
      toCredit?: bigint;
      released?: bigint;
    } = {},
  ): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new LinkProformaCommand(
          next.reference,
          'replacement',
          old.reference,
          version,
          expectedStatus,
          REASON,
          actor(),
          { toCredit, released },
        ),
      ),
    );
  }

  /** Links `rival` as a second replacement without the command's look for the first, leaving it to the index. */
  function replaceUnseen({ code, old, rival }: Deal): Promise<void> {
    return runAs(() =>
      exclusively(unitOfWork, [customerLockKey(code)], async () => {
        const holder = await load(rival);
        holder.linkTo(0, 'replacement', old.reference, old.number, REASON, {
          proforma: rival,
          by: by(),
          at: NOW,
        });
        await proformas.save(holder);
      }),
    );
  }

  async function isReplaced({ reference }: ProformaSummary): Promise<boolean> {
    const inForce = await links.inForce();
    return inForce.some(
      ({ link }) =>
        link.kind === 'replacement' && link.targetReference === reference,
    );
  }

  function reopen({ old }: Deal, expected: ProformaStatusName): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new MoveProformaCommand(
          old.reference,
          'reopen',
          expected,
          'ادامه سفارش',
          null,
          actor(),
        ),
      ),
    );
  }

  function removeLink({ next }: Deal): Promise<void> {
    return runAs(() =>
      commandBus.execute(
        new RemoveProformaLinkCommand(
          next.reference,
          1,
          'اشتباه در ثبت',
          actor(),
        ),
      ),
    );
  }

  /** The audit entries of `actions` on the deal's records, as `[action, record]`. */
  async function audited({ code, old, next }: Deal, ...actions: AuditAction[]) {
    const rows = await prisma.auditLogEntry.findMany({
      where: {
        recordId: { in: [code, old.reference, next.reference] },
        action: { in: actions },
      },
    });
    return rows
      .map(({ action, recordId }) => [action, recordId])
      .toSorted(([one], [other]) => one.localeCompare(other));
  }

  function linksInForceOf({ old }: Deal) {
    return prisma.proformaLinkRecord.findMany({
      where: { targetReference: old.reference, removedAt: null },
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
            FINANCE_START_DATE: START,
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
    unitOfWork = moduleRef.get(UnitOfWork, { strict: false });
    accounts = moduleRef.get(CustomerAccountRepository, { strict: false });
    proformas = moduleRef.get(ProformaStatusRepository, { strict: false });
    settlements = moduleRef.get(ObligationSettlements, { strict: false });
    links = moduleRef.get(ProformaLinkReader, { strict: false });
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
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
    await prisma.proformaLinkRecord.deleteMany({ where: byReference });
    await prisma.proformaObligation.deleteMany({ where: byReference });
    await prisma.proformaStatusMove.deleteMany({ where: byReference });
    await prisma.proformaConversionShrink.deleteMany({
      where: { conversion: byReference },
    });
    await prisma.proformaInvoiceConversion.deleteMany({ where: byReference });
    await prisma.proformaSettlementTerm.deleteMany({ where: byReference });
    await prisma.proformaDelivery.deleteMany({ where: byReference });
    await prisma.proformaStatusRecord.deleteMany({ where: byReference });
    references = [];
    codes = [];
  });

  afterAll(async () => {
    if (karimi) await prisma?.user.deleteMany({ where: { id: karimi.id } });
    await moduleRef?.close();
  });

  it('reads the replacement of a partly paid, partly invoiced pro-forma back on all three records', async () => {
    const deal = await aDeal();
    const { code, old, next, receipt } = deal;
    await pay(deal);
    await convert(deal);

    await replace(deal, {
      toCredit: 14_000_000n,
      released: 24_000_000n,
    });

    const ended = await load(old);
    const prepayment = prepaymentOf(ended);
    const prepaymentRef = {
      source: { document: 'proforma', reference: old.reference },
      obligationId: prepayment.id.asString(),
    };
    expect([ended.status(), ended.version()]).toEqual(['closed', 5]);
    expect(ended.moves().at(-1)).toMatchObject({
      move: 'close',
      reason: REASON,
      linkedReference: next.reference,
    });
    expect(
      ended
        .obligations()
        .filter((each) => each.kind === 'forecast' && each.isActive()),
    ).toEqual([]);

    const account = await loadAccount(code);
    expect(account.version()).toBe(3);
    expect(account.creditBalance()).toBe(14_000_000n);
    expect(
      account
        .settlements()
        .filter((each) => each.active)
        .map(({ kind, amount, receiptReference, obligation }) => ({
          kind,
          amount,
          receiptReference,
          obligation,
        })),
    ).toEqual([
      {
        kind: 'allocation',
        amount: 6_000_000n,
        receiptReference: receipt.reference,
        obligation: prepaymentRef,
      },
      {
        kind: 'credit-move',
        amount: 14_000_000n,
        receiptReference: receipt.reference,
        obligation: null,
      },
      {
        kind: 'release',
        amount: 24_000_000n,
        receiptReference: null,
        obligation: prepaymentRef,
      },
    ]);
    expect(
      account
        .entries()
        .slice(2)
        .map(({ action, amount, obligation, proformaReference }) => [
          action,
          amount,
          obligation?.obligationId ?? null,
          proformaReference,
        ]),
    ).toEqual([
      ['free-proforma', 14_000_000n, null, old.reference],
      ['undo-allocation', 20_000_000n, prepaymentRef.obligationId, undefined],
      ['allocate', 6_000_000n, prepaymentRef.obligationId, undefined],
      ['move-to-credit', 14_000_000n, null, undefined],
      ['free-proforma', 24_000_000n, prepaymentRef.obligationId, undefined],
    ]);

    const holder = await load(next);
    const link: ProformaLinkView = {
      id: expect.any(String) as string,
      kind: 'replacement',
      targetReference: old.reference,
      reason: REASON,
      by: by(),
      at: NOW,
      removal: null,
    };
    expect([holder.status(), holder.version()]).toEqual(['awaiting', 1]);
    expect(holder.link()).toEqual(link);
    expect(holder.moves()).toEqual([
      expect.objectContaining({
        move: 'link-replacement',
        linkedReference: old.reference,
      }),
    ]);
    const inForce = await links.inForce();
    expect(
      inForce.filter((each) => each.link.targetReference === old.reference),
    ).toEqual([{ holder: next.reference, holderVersion: 1, link }]);
  });

  it('answers a release among what settles the prepayment, nothing of it still owed', async () => {
    const deal = await aDeal();
    const { old } = deal;
    await pay(deal);
    await convert(deal);
    await replace(deal, {
      toCredit: 14_000_000n,
      released: 24_000_000n,
    });

    const settled = SettledObligations.of(
      await settlements.activeOn([
        { document: 'proforma', reference: old.reference },
      ]),
    );

    const prepayment = prepaymentOf(await load(old)).id.asString();
    expect(settled.settledOn(prepayment)).toBe(30_000_000n);
    expect(settled.releasedOn(prepayment)).toBe(24_000_000n);
  });

  it('keeps nothing of a replacement whose audit entry cannot be written', async () => {
    const deal = await aDeal();
    const { code, old, next } = deal;
    await pay(deal);
    // The last of its entries: every record is written by then.
    const record = auditLog.record.bind(
      auditLog,
    ) as AuditLogRepository['record'];
    jest
      .spyOn(auditLog, 'record')
      .mockImplementation((entry) =>
        entry.action === AuditAction.LinkedAsReplacement
          ? Promise.reject(new Error('audit store unavailable'))
          : record(entry),
      );

    await expect(replace(deal, { toCredit: PAID })).rejects.toThrow(
      'audit store unavailable',
    );

    const kept = await load(old);
    expect([kept.status(), kept.version()]).toEqual(['approved', 3]);
    const account = await loadAccount(code);
    expect([account.version(), account.creditBalance()]).toEqual([2, 0n]);
    expect(await proformas.find(next.reference)).toBeNull();
    expect(await linksInForceOf(deal)).toEqual([]);
    expect(
      await audited(
        deal,
        AuditAction.LinkedAsReplacement,
        AuditAction.ProformaMoneyFreed,
        AuditAction.Voided,
      ),
    ).toEqual([]);
  });

  it('records a replacement on each of the three records', async () => {
    const deal = await aDeal();
    const { code, old, next } = deal;
    await pay(deal);

    await replace(deal, { toCredit: PAID });

    expect(
      await audited(
        deal,
        AuditAction.LinkedAsReplacement,
        AuditAction.ProformaMoneyFreed,
        AuditAction.Voided,
      ),
    ).toEqual([
      [AuditAction.LinkedAsReplacement, next.reference],
      [AuditAction.ProformaMoneyFreed, code],
      [AuditAction.Voided, old.reference],
    ]);
  });

  it('owes what a close released again once reopened, the credit kept', async () => {
    const deal = await aDeal();
    const { code, old } = deal;
    await pay(deal);
    await convert(deal);
    await runAs(() =>
      commandBus.execute(
        new MoveProformaCommand(
          old.reference,
          'close',
          'approved',
          REASON,
          null,
          actor(),
          { toCredit: 14_000_000n, released: 24_000_000n },
        ),
      ),
    );

    await reopen(deal, 'closed');

    const settled = SettledObligations.of(
      await settlements.activeOn([
        { document: 'proforma', reference: old.reference },
      ]),
    );
    const prepayment = await prepaymentIdOf(deal);
    expect(settled.releasedOn(prepayment)).toBe(0n);
    expect(settled.settledOn(prepayment)).toBe(6_000_000n);
    const account = await loadAccount(code);
    expect([account.version(), account.creditBalance()]).toEqual([
      4,
      14_000_000n,
    ]);
    expect(await audited(deal, AuditAction.ReleaseUndone)).toEqual([
      [AuditAction.ReleaseUndone, code],
    ]);
  });

  it('lets exactly one of two replacements of one pro-forma through, its money freed once', async () => {
    const deal = await aDeal();
    const { code, rival } = deal;
    await pay(deal);

    const outcomes = await Promise.allSettled([
      replace(deal, { toCredit: PAID }),
      replace(deal, { next: rival, toCredit: PAID }),
    ]);

    expect(reasonsOf(outcomes)).toEqual([expect.any(ProformaStatusChanged)]);
    expect(await linksInForceOf(deal)).toHaveLength(1);
    const account = await loadAccount(code);
    expect([account.version(), account.creditBalance()]).toEqual([3, PAID]);
  });

  it('refuses, by its index alone, a second replacement of one pro-forma', async () => {
    const deal = await aDeal();
    const { next, rival } = deal;
    await replace(deal);

    const second = replaceUnseen(deal);

    await expect(second).rejects.toBeInstanceOf(ProformaAlreadyReplaced);
    const inForce = await linksInForceOf(deal);
    expect(inForce.map((each) => each.reference)).toEqual([next.reference]);
    expect(await proformas.find(rival.reference)).toBeNull();
  });

  it('never lets a payment and a void that did not see it both commit', async () => {
    for (let round = 0; round < 3; round += 1) {
      const deal = await aDeal();
      // Read before the race: a void that wins leaves none active.
      const prepayment = await prepaymentIdOf(deal);

      const outcomes = await Promise.allSettled([
        payOn(prepayment, deal),
        voidOld(deal, 0n),
      ]);

      const [payment] = outcomes;
      expect(reasonsOf(outcomes)).toEqual([
        payment.status === 'fulfilled'
          ? expect.any(ProformaEndingChanged)
          : expect.any(ObligationNotFirm),
      ]);
    }
  });

  it('never lets a reopen of a pro-forma and its replacement both commit', async () => {
    for (let round = 0; round < 3; round += 1) {
      const deal = await aDeal();
      await voidOld(deal, 0n);

      const outcomes = await Promise.allSettled([
        reopen(deal, 'void'),
        replace(deal, { expectedStatus: 'void' }),
      ]);

      const [reopening] = outcomes;
      expect(reasonsOf(outcomes)).toEqual([
        reopening.status === 'fulfilled'
          ? expect.any(ProformaStatusChanged)
          : expect.any(ProformaReplaced),
      ]);
    }
  });

  it('keeps a removed link, and lets the same two be linked again', async () => {
    const deal = await aDeal();
    const { old, next } = deal;
    await replace(deal);
    const holder = await load(next);
    const first = holder.link()!;

    await removeLink(deal);

    const removed = await load(next);
    expect(removed.link()).toBeNull();
    expect(removed.links()).toEqual([
      {
        ...first,
        removal: { by: by(), at: NOW, reason: 'اشتباه در ثبت', version: 2 },
      },
    ]);
    expect(await isReplaced(old)).toBe(false);

    await replace(deal, { version: 2, expectedStatus: 'void' });

    const again = await load(next);
    expect(again.links()).toHaveLength(2);
    expect(again.link()?.id).not.toBe(first.id);
    expect(await linksInForceOf(deal)).toHaveLength(1);
  });
});

/** Why those refused were. */
function reasonsOf(outcomes: PromiseSettledResult<unknown>[]): unknown[] {
  return outcomes.flatMap((each) =>
    each.status === 'rejected' ? [each.reason as unknown] : [],
  );
}
