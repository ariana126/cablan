import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { AllocateReceiptCommand } from '@finance/application/commands/allocate-receipt/allocate-receipt.command';
import { ConvertInvoiceCommand } from '@finance/application/commands/convert-invoice/convert-invoice.command';
import { DecideReturnCommand } from '@finance/application/commands/decide-return/decide-return.command';
import { MoveProformaCommand } from '@finance/application/commands/move-proforma/move-proforma.command';
import { SaveDeliveriesCommand } from '@finance/application/commands/save-deliveries/save-deliveries.command';
import { SaveSettlementTermsCommand } from '@finance/application/commands/save-settlement-terms/save-settlement-terms.command';
import { UndoReturnCommand } from '@finance/application/commands/undo-return/undo-return.command';
import { GetConversionProposalQuery } from '@finance/application/queries/get-conversion-proposal/get-conversion-proposal.query';
import { ConversionProposalReading } from '@finance/application/queries/proforma.read-model';
import { CustomerAccountReader } from '@finance/application/service/customer-account.reader';
import {
  customerLockKey,
  exclusively,
  invoiceLockKey,
} from '@finance/application/service/customer-lock';
import { ProformaStatusReader } from '@finance/application/service/proforma-status.reader';
import { ReturnDecisionReader } from '@finance/application/service/return-decision.reader';
import { BRD_TERMS } from '@finance/application/support/conversion-fixtures';
import { FixedClock } from '@finance/application/support/fixed-clock';
import { StubSalesDocuments } from '@finance/application/support/stub-sales-documents';
import { CustomerAccount } from '@finance/domain/customer-account.aggregate';
import { ObligationSettled } from '@finance/domain/exceptions/obligation-settled.exception';
import { ProformaStatusChanged } from '@finance/domain/exceptions/proforma-status-changed.exception';
import { ReturnAlreadyDecided } from '@finance/domain/exceptions/return-already-decided.exception';
import { ReturnInvoiceNotConverted } from '@finance/domain/exceptions/return-invoice-not-converted.exception';
import { ProformaStatus } from '@finance/domain/proforma-status.aggregate';
import { CustomerAccountRepository } from '@finance/domain/service/customer-account.repository';
import { ObligationSettlements } from '@finance/domain/service/obligation-settlements.port';
import { ProformaStatusRepository } from '@finance/domain/service/proforma-status.repository';
import { SALES_DOCUMENTS } from '@finance/domain/service/sales-documents.port';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ConversionRequest } from '@finance/domain/value/conversion-proposal';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';
import { LinkedInvoice } from '@finance/domain/value/linked-invoice';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';
import { Receipt } from '@finance/domain/value/receipt';
import { ReturnDecisionView } from '@finance/domain/value/return-decision';
import { ReturnPart } from '@finance/domain/value/return-part';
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

// Finance area 7 against Postgres: a return decision stored on the customer's
// account and, with a forecast, on the pro-forma; both or neither committed;
// an undo keeping every row; one decision in force per return, whichever
// account makes it; and a decision racing a payment or its invoice's
// conversion undo. The decisions are made on the aggregates and saved through
// the repositories under the locks (`decide`, `undoDecision`), the account
// first. Design §5.3's figures: invoice 10412 of 20,000,000 on the BRD's
// pro-forma of 100,000,000 brings a prepayment share of 6,000,000 and firm
// instalments of 14,000,000 in all; returned whole and unpaid it takes those
// 14,000,000 and gives 6,000,000 as credit. The sales data is a stub (no test
// reaches Nosa); every case uses fresh references and deletes its own rows.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
// 10:00 on 1405/10/21 (2027-01-11) in Tehran.
const NOW = new Date('2027-01-11T06:30:00.000Z');
const NAME = 'اصغر';
const START = '2026-10-23';
const RETURNED = 20_000_000n;
const EXPECTED_BACK = CalendarDate.fromString('2027-02-20');

interface Actor {
  readonly id: string;
  readonly name: string;
}

/** A customer whose converted invoice was returned whole, in the stubbed sales data. */
interface Returned {
  readonly code: string;
  readonly proforma: ProformaSummary;
  readonly invoice: LinkedInvoice;
  readonly part: ReturnPart;
}

describe('sales returns against Postgres (finance area 7)', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let unitOfWork: UnitOfWork;
  let accounts: CustomerAccountRepository;
  let proformas: ProformaStatusRepository;
  let settlements: ObligationSettlements;
  let decisions: ReturnDecisionReader;
  let auditLog: AuditLogRepository;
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
  const by = () => ({ userId: karimi.id, name: karimi.name });
  const context = () => ({ by: by(), at: NOW, customerName: NAME });

  /** The BRD's pro-forma approved (version 3), its invoice of 20,000,000 converted as proposed (version 4), then returned whole. */
  async function aReturnedInvoice(): Promise<Returned> {
    const code = `int-${randomUUID()}`;
    const reference = `int-${randomUUID()}`;
    codes.push(code);
    references.push(reference);
    const customer = { detailCode: code, name: NAME };
    const proforma: ProformaSummary = {
      reference,
      number: '1405090801',
      date: CalendarDate.fromString('2026-11-29'),
      validUntil: CalendarDate.fromString('2026-12-11'),
      customer,
      finalAmount: 100_000_000n,
      paymentTerms: { method: null, description: null },
    };
    const invoice: LinkedInvoice = {
      reference: `int-inv-${randomUUID()}`,
      number: '10412',
      date: CalendarDate.fromString('2026-12-29'),
      proformaReference: reference,
      amountForProforma: RETURNED,
      totalAmount: RETURNED,
    };
    const part: ReturnPart = {
      reference: `int-ret-${randomUUID()}`,
      number: '7811',
      date: CalendarDate.fromString('2027-01-10'),
      customer,
      invoice: {
        reference: invoice.reference,
        number: invoice.number,
        date: invoice.date,
      },
      proforma: { reference, number: proforma.number },
      amount: RETURNED,
    };
    salesDocuments.answers(proforma);
    salesDocuments.links(invoice);
    await approvedWithBrdTerms(reference);
    await convertAsProposed(reference, invoice.reference);
    return { code, proforma, invoice, part };
  }

  async function approvedWithBrdTerms(reference: string): Promise<void> {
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
  }

  async function convertAsProposed(
    reference: string,
    invoiceReference: string,
  ): Promise<void> {
    const shown = await queryBus.execute<
      GetConversionProposalQuery,
      ConversionProposalReading
    >(new GetConversionProposalQuery(reference, invoiceReference));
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

  /** Everything that decides on this invoice waits for the others, as the design's locks have it. */
  function underLocks<T>(
    { invoice }: Returned,
    code: string,
    work: () => Promise<T>,
  ): Promise<T> {
    return runAs(() =>
      exclusively(
        unitOfWork,
        [customerLockKey(code), invoiceLockKey(invoice.reference)],
        work,
      ),
    );
  }

  async function loadProforma(reference: string): Promise<ProformaStatus> {
    return (await proformas.find(reference))!;
  }

  async function loadAccount(code: string): Promise<CustomerAccount> {
    return (await accounts.find(code)) ?? CustomerAccount.opened(code);
  }

  /**
   * Decides the whole return on the account of `part`'s customer: every
   * obligation of the invoice reduced by what it still owes, the rest
   * credit, `forecast` put back on the pro-forma — in one unit of work,
   * under the locks, the account saved first. `unseen` decides as if no
   * account had settled anything of the pro-forma.
   */
  function decide(
    returned: Returned,
    forecast: bigint | null,
    {
      part = returned.part,
      unseen = false,
      beforeSaves = () => Promise.resolve(),
    }: {
      part?: ReturnPart;
      unseen?: boolean;
      beforeSaves?: () => Promise<void>;
    } = {},
  ): Promise<ReturnDecisionView> {
    const code = part.customer!.detailCode;
    const { reference } = returned.proforma;
    return underLocks(returned, code, async () => {
      const account = await loadAccount(code);
      const proforma = await loadProforma(reference);
      const source = { document: 'proforma', reference } as const;
      const settled = SettledObligations.underLock(
        unseen ? [] : await settlements.activeOn([source]),
      );
      const conversion = proforma
        .conversions()
        .find(
          (each) =>
            each.undo === null &&
            each.invoiceReference === returned.invoice.reference,
        );
      const obligations = proforma
        .obligations()
        .filter(
          (each) =>
            each.isActive() &&
            conversion !== undefined &&
            each.conversionId === conversion.id.asString(),
        )
        .map((each) => ({
          obligationId: each.id.asString(),
          title: each.termTitle,
          amount: each.amount,
        }));
      const rows = obligations
        .map(({ obligationId, amount }) => ({
          obligationId,
          amount: amount - settled.settledOn(obligationId),
        }))
        .filter((row) => row.amount > 0n);
      const decision = account.decideReturn(
        account.version(),
        {
          partReference: part.reference,
          expectedAmount: part.amount,
          rows,
          forecast:
            forecast === null
              ? null
              : {
                  amount: forecast,
                  date: EXPECTED_BACK,
                  expectedProformaVersion: proforma.version(),
                },
        },
        {
          part,
          start: FinanceStartDate.fromString(START),
          document:
            conversion === undefined
              ? null
              : {
                  source,
                  documentNumber: returned.proforma.number,
                  customerDetailCode: code,
                  obligations,
                  settled,
                  bounceOf: () => null,
                },
          proforma: {
            approved: proforma.status() === 'approved',
            version: proforma.version(),
          },
        },
        context(),
      );
      if (forecast !== null) {
        proforma.putBackIntoForecast(
          proforma.version(),
          {
            decisionId: decision.id,
            returnNumber: part.number,
            amount: forecast,
            dueDate: EXPECTED_BACK,
          },
          context(),
        );
      }
      await beforeSaves();
      await accounts.save(account);
      await proformas.save(proforma);
      return decision;
    });
  }

  function undoDecision(returned: Returned, decisionId: string): Promise<void> {
    const { code, part, proforma } = returned;
    return underLocks(returned, code, async () => {
      const account = await loadAccount(code);
      const record = await loadProforma(proforma.reference);
      account.undoReturn(
        account.version(),
        decisionId,
        'اشتباه در ثبت',
        {
          part,
          proforma: {
            expectedVersion: record.version(),
            version: record.version(),
          },
          forecastConverted: record.returnedForecastConverted(decisionId),
        },
        context(),
      );
      record.takeBackFromForecast(
        record.version(),
        decisionId,
        'اشتباه در ثبت',
        context(),
      );
      await accounts.save(account);
      await proformas.save(record);
    });
  }

  /** The conversion's undo, on the settlements and decisions as its transaction reads them. */
  function undoConversion(returned: Returned): Promise<void> {
    const { code, proforma, invoice } = returned;
    return underLocks(returned, code, async () => {
      const record = await loadProforma(proforma.reference);
      record.undoConversion(
        invoice.reference,
        record.version(),
        'اشتباه در تبدیل',
        invoice.number,
        {
          proforma,
          by: by(),
          at: NOW,
          settled: SettledObligations.underLock(
            await settlements.activeOn([
              { document: 'proforma', reference: proforma.reference },
            ]),
          ),
          invoicesWithDecidedReturns: await decisions.invoicesDecided(
            proforma.reference,
            [invoice.reference],
          ),
        },
      );
      await proformas.save(record);
    });
  }

  /** Decides the whole return through the command: the unpaid instalments whole, the rest credit, all of it back in forecast. */
  async function decideByCommand({
    code,
    part,
    proforma,
  }: Returned): Promise<void> {
    const firm = await firmOf(proforma.reference);
    const command = new DecideReturnCommand(
      code,
      0,
      {
        partReference: part.reference,
        expectedAmount: part.amount,
        rows: firm.map(({ id, amount }) => ({ obligationId: id, amount })),
        forecast: {
          amount: RETURNED,
          date: EXPECTED_BACK,
          expectedProformaVersion: 4,
        },
      },
      actor(),
    );
    await runAs(() => commandBus.execute(command));
  }

  /** What a decision and its undo leave of `returned`, counted. */
  async function rowsOf({ code, proforma }: Returned) {
    const where = { detailCode: code };
    return {
      accounts: await prisma.customerAccountRecord.count({ where }),
      decisions: await prisma.customerAccountReturnDecision.count({ where }),
      settlements: await prisma.customerAccountSettlement.count({ where }),
      entries: await prisma.customerAccountEntry.count({ where }),
      forecasts: await prisma.proformaObligation.count({
        where: {
          reference: proforma.reference,
          returnDecisionId: { not: null },
        },
      }),
      audit: await prisma.auditLogEntry.count({ where: { recordId: code } }),
    };
  }

  function firmOf(reference: string) {
    return prisma.proformaObligation.findMany({
      where: { reference, state: 'active', conversionId: { not: null } },
      orderBy: { position: 'asc' },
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
    decisions = moduleRef.get(ReturnDecisionReader, { strict: false });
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
    const byCode = { detailCode: { in: codes } };
    const byReference = { reference: { in: references } };
    await prisma.auditLogEntry.deleteMany({
      where: { recordId: { in: [...codes, ...references] } },
    });
    await prisma.customerAccountEntry.deleteMany({ where: byCode });
    await prisma.customerAccountSettlement.deleteMany({ where: byCode });
    await prisma.customerAccountReceiptDecision.deleteMany({ where: byCode });
    await prisma.proformaObligation.deleteMany({ where: byReference });
    await prisma.proformaStatusMove.deleteMany({ where: byReference });
    await prisma.customerAccountReturnDecision.deleteMany({ where: byCode });
    await prisma.customerAccountRecord.deleteMany({ where: byCode });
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

  it('reads a decision with a forecast back equal, on the account and on the pro-forma', async () => {
    const returned = await aReturnedInvoice();
    const { code, proforma, invoice, part } = returned;

    const decided = await decide(returned, RETURNED);

    const account = await runAs(() => loadAccount(code));
    const record = await runAs(() => loadProforma(proforma.reference));
    expect(account.returnDecisions()).toEqual([decided]);
    expect(decided).toEqual(
      expect.objectContaining({
        detailCode: code,
        partReference: part.reference,
        invoiceReference: invoice.reference,
        proformaReference: proforma.reference,
        amount: 20_000_000n,
        reduction: 14_000_000n,
        credit: 6_000_000n,
        forecast: { amount: 20_000_000n, date: EXPECTED_BACK },
        by: by(),
        at: NOW,
        version: 1,
        undo: null,
        inForce: true,
      }),
    );
    expect(account.creditBalance()).toBe(6_000_000n);
    expect(
      account
        .settlements()
        .every((settlement) => settlement.returnDecisionId === decided.id),
    ).toBe(true);
    expect(
      account
        .entries()
        .map((entry) => [entry.action, entry.amount, entry.returnDecisionId]),
    ).toEqual([['decide-return', 20_000_000n, decided.id]]);
    expect(record.returnedTotal()).toBe(20_000_000n);
    expect(
      record
        .obligations()
        .filter((each) => each.isReturned())
        .map((each) => [
          each.kind,
          each.amount,
          each.dueDate,
          each.returnDecisionId,
          each.isActive(),
        ]),
    ).toEqual([['forecast', 20_000_000n, EXPECTED_BACK, decided.id, true]]);
    const lastMove = record.moves().at(-1);
    expect([lastMove?.move, lastMove?.returnDecisionId]).toEqual([
      'decide-return',
      decided.id,
    ]);
  });

  it('answers it to the lists: in force, its invoice decided, its forecast in the pro-forma’s returned total', async () => {
    const returned = await aReturnedInvoice();
    const { code, proforma, invoice } = returned;
    const decided = await decide(returned, RETURNED);

    const inForce = await decisions.inForce();
    const asked = [invoice.reference, 'another'];
    const onProforma = await decisions.invoicesDecided(
      proforma.reference,
      asked,
    );
    const onItsOwn = await decisions.invoicesDecided(null, asked);
    const statuses = await moduleRef
      .get(ProformaStatusReader, { strict: false })
      .currentStatuses();
    const all = await moduleRef
      .get(CustomerAccountReader, { strict: false })
      .all();
    const settled = await settlements.activeOn([
      { document: 'proforma', reference: proforma.reference },
    ]);

    expect(inForce.filter((each) => each.detailCode === code)).toEqual([
      decided,
    ]);
    expect([...onProforma]).toEqual([invoice.reference]);
    expect([...onItsOwn]).toEqual([]);
    expect(
      statuses.find((each) => each.reference === proforma.reference)
        ?.returnedTotal,
    ).toBe(20_000_000n);
    expect(
      all.find((each) => each.detailCode() === code)?.returnDecisions(),
    ).toEqual([decided]);
    expect(new Set(settled.map((each) => each.kind))).toEqual(
      new Set(['return']),
    );
    expect(settled.reduce((total, each) => total + each.amount, 0n)).toBe(
      14_000_000n,
    );
  });

  it('decides and undoes through the commands, one audit entry each', async () => {
    const returned = await aReturnedInvoice();
    const { code, part, proforma } = returned;
    salesDocuments.holdsReturns(part);

    await decideByCommand(returned);

    const account = await runAs(() => loadAccount(code));
    const [decision] = account.returnDecisions();
    expect(decision).toMatchObject({
      reduction: 14_000_000n,
      credit: 6_000_000n,
    });
    const converted = await loadProforma(proforma.reference);
    expect(converted.version()).toBe(5);

    await runAs(() =>
      commandBus.execute(
        new UndoReturnCommand(
          code,
          1,
          decision.id,
          5,
          'اشتباه در ثبت',
          actor(),
        ),
      ),
    );

    const entries = await prisma.auditLogEntry.findMany({
      where: { recordId: code },
    });
    expect(entries).toHaveLength(2);
    expect(new Set(entries.map(({ action }) => action))).toEqual(
      new Set(['ReturnDecided', 'ReturnDecisionUndone']),
    );
    const undone = await loadProforma(proforma.reference);
    expect(undone.returnedTotal()).toBe(0n);
  });

  it('keeps nothing of a decision whose audit entry cannot be written', async () => {
    const returned = await aReturnedInvoice();
    salesDocuments.holdsReturns(returned.part);
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValueOnce(new Error('audit store unavailable'));

    await expect(decideByCommand(returned)).rejects.toThrow(
      'audit store unavailable',
    );

    expect(await rowsOf(returned)).toEqual({
      accounts: 0,
      decisions: 0,
      settlements: 0,
      entries: 0,
      forecasts: 0,
      audit: 0,
    });
    const kept = await loadProforma(returned.proforma.reference);
    expect(kept.version()).toBe(4);
  });

  it('keeps nothing of a decision whose pro-forma cannot be saved', async () => {
    const returned = await aReturnedInvoice();
    const { code, proforma } = returned;

    // Another write of the pro-forma gets in first: its save is refused
    // after the account's went through.
    await expect(
      decide(returned, RETURNED, {
        beforeSaves: async () => {
          await prisma.proformaStatusRecord.update({
            where: { reference: proforma.reference },
            data: { version: 5 },
          });
        },
      }),
    ).rejects.toBeInstanceOf(ProformaStatusChanged);

    const where = { detailCode: code };
    expect([
      await prisma.customerAccountRecord.count({ where }),
      await prisma.customerAccountReturnDecision.count({ where }),
      await prisma.customerAccountSettlement.count({ where }),
      await prisma.customerAccountEntry.count({ where }),
      await prisma.proformaObligation.count({
        where: {
          reference: proforma.reference,
          returnDecisionId: { not: null },
        },
      }),
    ]).toEqual([0, 0, 0, 0, 0]);
  });

  it('keeps every row of an undone decision, and lets the return be decided again', async () => {
    const returned = await aReturnedInvoice();
    const { code, proforma, invoice } = returned;
    const decided = await decide(returned, RETURNED);
    const where = { detailCode: code };
    const before = await prisma.customerAccountSettlement.count({ where });

    await undoDecision(returned, decided.id);

    const stored = await prisma.customerAccountReturnDecision.findMany({
      where,
    });
    expect(
      stored.map((each) => [
        each.id,
        each.undoneByName,
        each.undoneAt,
        each.undoReason,
        each.undoneVersion,
      ]),
    ).toEqual([[decided.id, karimi.name, NOW, 'اشتباه در ثبت', 2]]);
    expect(await prisma.customerAccountSettlement.count({ where })).toBe(
      before,
    );
    expect(
      await prisma.customerAccountSettlement.count({
        where: { ...where, undoneAt: null },
      }),
    ).toBe(0);
    const forecast = await prisma.proformaObligation.findFirstOrThrow({
      where: { reference: proforma.reference, returnDecisionId: decided.id },
    });
    expect([forecast.state, forecast.outReason]).toEqual([
      'out',
      'return-undone',
    ]);
    const stillDecided = await decisions.invoicesDecided(proforma.reference, [
      invoice.reference,
    ]);
    expect([...stillDecided]).toEqual([]);

    const again = await decide(returned, null);

    expect(again.id).not.toBe(decided.id);
    expect(await prisma.customerAccountReturnDecision.count({ where })).toBe(2);
  });

  it('lets exactly one of two decisions on one return through', async () => {
    const returned = await aReturnedInvoice();

    const outcomes = await Promise.allSettled([
      decide(returned, null),
      decide(returned, null),
    ]);

    expect(reasonsOf(outcomes)).toEqual([expect.any(ReturnAlreadyDecided)]);
    expect(
      await prisma.customerAccountReturnDecision.count({
        where: { partReference: returned.part.reference },
      }),
    ).toBe(1);
  });

  it('refuses, by its index alone, a second decision on a return that moved to another customer', async () => {
    const returned = await aReturnedInvoice();
    const { part, code } = returned;
    await decide(returned, null);
    const moved = `int-${randomUUID()}`;
    codes.push(moved);

    // The aggregate would refuse it for the first account's settlements;
    // `unseen` hides them, so only the index is left to.
    const second = decide(returned, null, {
      part: { ...part, customer: { detailCode: moved, name: NAME } },
      unseen: true,
    });

    await expect(second).rejects.toBeInstanceOf(ReturnAlreadyDecided);
    const kept = await prisma.customerAccountReturnDecision.findMany({
      where: { partReference: part.reference },
    });
    expect(kept.map((each) => each.detailCode)).toEqual([code]);
    expect(
      await prisma.customerAccountRecord.count({
        where: { detailCode: moved },
      }),
    ).toBe(0);
  });

  it('never settles more than an obligation owes when a payment and a decision race for it', async () => {
    for (let round = 0; round < 3; round += 1) {
      const returned = await aReturnedInvoice();
      const { code, proforma } = returned;
      const { reference } = proforma;
      const [first] = await firmOf(reference);
      const receipt: Receipt = {
        reference: `rcp-${randomUUID()}`,
        kind: 'cash',
        customer: { detailCode: code, name: NAME },
        date: CalendarDate.fromString('2027-01-05'),
        voucherNumber: '520',
        lineInVoucher: null,
        description: 'واریز به ملی 6007',
        cheque: null,
        amount: 5_000_000n,
        chequeMismatch: false,
      };
      salesDocuments.receives(receipt);
      await runAs(() =>
        allocateToSales(
          accounts,
          receipt,
          { userId: karimi.id, name: karimi.name },
          NOW,
        ),
      );

      const [payment, decision] = await Promise.allSettled([
        runAs(() =>
          commandBus.execute(
            new AllocateReceiptCommand(
              code,
              1,
              receipt.reference,
              [
                {
                  source: { document: 'proforma', reference },
                  obligationId: first.id,
                  amount: 5_000_000n,
                },
              ],
              actor(),
            ),
          ),
        ),
        decide(returned, null),
      ]);

      // The decision reads what is owed under the lock, so it always goes
      // through; the payment only when it came first.
      expect(decision.status).toBe('fulfilled');
      const { credit } = (
        decision as PromiseFulfilledResult<ReturnDecisionView>
      ).value;
      expect(credit).toBe(
        payment.status === 'fulfilled' ? 11_000_000n : 6_000_000n,
      );
      for (const obligation of await firmOf(reference)) {
        const { _sum: sum } = await prisma.customerAccountSettlement.aggregate({
          where: { obligationId: obligation.id, undoneAt: null },
          _sum: { amount: true },
        });
        expect(sum.amount).toBe(obligation.amount);
      }
    }
  });

  it('never lets a decision and its invoice’s conversion undo both commit', async () => {
    for (let round = 0; round < 3; round += 1) {
      const returned = await aReturnedInvoice();

      const outcomes = await Promise.allSettled([
        decide(returned, null),
        undoConversion(returned),
      ]);

      // The decision came first: what it settled holds the conversion
      // (`obligation-settled` is refused before `invoice-return-decided`).
      const [decision] = outcomes;
      expect(reasonsOf(outcomes)).toEqual([
        decision.status === 'fulfilled'
          ? expect.any(ObligationSettled)
          : expect.any(ReturnInvoiceNotConverted),
      ]);
    }
  });
});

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

/** Why those refused were. */
function reasonsOf(outcomes: PromiseSettledResult<unknown>[]): unknown[] {
  return outcomes.flatMap((each) =>
    each.status === 'rejected' ? [each.reason as unknown] : [],
  );
}
