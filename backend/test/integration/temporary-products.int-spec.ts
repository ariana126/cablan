import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { UnitOfWork } from '@framework/application';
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
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DeleteProductCommand } from '@products/application/commands/delete-product/delete-product.command';
import { RegisterTemporaryProductCommand } from '@products/application/commands/register-temporary-product/register-temporary-product.command';
import { SetTemporaryProductRegistrationCommand } from '@products/application/commands/set-temporary-product-registration/set-temporary-product-registration.command';
import { GetTemporaryProductRegistrationQuery } from '@products/application/queries/get-temporary-product-registration/get-temporary-product-registration.query';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { TemporaryProductRegistrationOff } from '@products/domain/exceptions/temporary-product-registration-off.exception';
import { TemporaryProductRegistration } from '@products/domain/temporary-product-registration.aggregate';
import { TemporaryProductName } from '@products/domain/value/temporary-product-name.vo';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

// Temporary products (issue #152) against Postgres, through the app's real
// module graph (no HTTP): what the structure lock serialises, and a change
// committing or rolling back whole with its audit entry. The switch is one row
// for the whole database: each case starts it on at a number far above any a
// row elsewhere holds, and the row found is put back at the end.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';
const LAST_NUMBER = 500_000;
const ROW = { id: TemporaryProductRegistration.ID };

/** Long enough for a request to reach the lock it is meant to wait on. */
const SETTLE_MS = 500;

/** A promise the case opens when it chooses: `opened` resolves on `open()`. */
function gate() {
  let open: (() => void) | undefined;
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { open: () => open?.(), opened };
}

const settle = () =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, SETTLE_MS);
  });

describe('temporary products', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let queryBus: QueryBus;
  let unitOfWork: UnitOfWork;
  let auditLog: AuditLogRepository;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;
  let actorId: string;
  let found: { enabled: boolean; lastNumber: number } | null;
  // Unique to the case, so a name never clashes across runs.
  let run: string;

  function asSystemAdmin<T>(work: () => Promise<T>): Promise<T> {
    const request = {
      headers: { authorization: `Bearer ${jwt.sign({ sub: actorId })}` },
    } as unknown as Request;
    return new Promise<T>((resolve, reject) => {
      actorMiddleware.use(request, {} as Response, () => {
        work().then(resolve, reject);
      });
    });
  }

  const execute = <T = void>(command: object): Promise<T> =>
    asSystemAdmin(() => commandBus.execute(command));

  const register = (name: string) =>
    execute<ProductReadModel>(
      new RegisterTemporaryProductCommand(
        TemporaryProductName.fromString(`${name} ${run}`),
      ),
    );

  const set = (enabled: boolean) =>
    execute(new SetTemporaryProductRegistrationCommand(enabled));

  async function storeSwitch(
    given: { enabled: boolean; lastNumber: number } | null,
  ): Promise<void> {
    await prisma.temporaryProductRegistration.deleteMany({ where: ROW });
    if (given !== null) {
      await prisma.temporaryProductRegistration.create({
        data: { ...ROW, ...given },
      });
    }
  }

  const storedSwitch = () =>
    prisma.temporaryProductRegistration.findUnique({
      where: ROW,
      select: { enabled: true, lastNumber: true },
    });

  const storedProducts = () =>
    prisma.product.findMany({
      where: { fullName: { contains: run } },
      select: { fullName: true, code: true },
    });

  async function auditEntries() {
    const entries = await prisma.auditLogEntry.findMany({
      where: { actorId },
      orderBy: { sequence: 'asc' },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    return entries.map(({ recordType, recordId, action, changes }) => ({
      recordType,
      recordId,
      action,
      changes: changes.map(({ field, previousValue, newValue }) => [
        field,
        previousValue,
        newValue,
      ]),
    }));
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
        ProductsModule,
        ShiftSchedulingModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
    commandBus = moduleRef.get(CommandBus, { strict: false });
    unitOfWork = moduleRef.get(UnitOfWork, { strict: false });
    auditLog = moduleRef.get(AuditLogRepository, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

    found = await storedSwitch();
    actorId = randomUUID();
    await prisma.user.create({
      data: {
        id: actorId,
        name: `یاشار ${actorId}`,
        username: `integration-${actorId}`,
        passwordHash: UNUSABLE_HASH,
        role: Role.SystemAdmin,
      },
    });
  });

  beforeEach(async () => {
    run = randomUUID().slice(0, 8);
    await storeSwitch({ enabled: true, lastNumber: LAST_NUMBER });
  });

  afterEach(async () => {
    jest.restoreAllMocks();
    await prisma.auditLogEntry.deleteMany({ where: { actorId } });
    await prisma.product.deleteMany({
      where: { fullName: { contains: run } },
    });
  });

  afterAll(async () => {
    await storeSwitch(found);
    await prisma.user.deleteMany({ where: { id: actorId } });
    await moduleRef.close();
  });

  it('stores one at the root with its number, and tells of it in the audit log', async () => {
    const product = await register('کابل');

    const fullName = `کابل ${run} *`;
    expect(
      await prisma.product.findUniqueOrThrow({
        where: { id: product.id },
        select: {
          name: true,
          fullName: true,
          naming: true,
          code: true,
          fullCode: true,
          folderId: true,
          familyId: true,
        },
      }),
    ).toEqual({
      name: fullName,
      fullName,
      naming: 'manual',
      code: 'TMP-500001',
      fullCode: 'TMP-500001',
      folderId: null,
      familyId: null,
    });
    expect(await storedSwitch()).toEqual({
      enabled: true,
      lastNumber: 500_001,
    });
    expect(await auditEntries()).toEqual([
      {
        recordType: 'Product',
        recordId: product.id,
        action: 'RegisteredTemporarily',
        changes: [
          ['name', '', fullName],
          ['code', '', 'TMP-500001'],
          ['fullName', '', fullName],
          ['fullCode', '', 'TMP-500001'],
        ],
      },
    ]);
  });

  it('never gives a deleted one’s number again', async () => {
    const first = await register('کابل');
    await execute(new DeleteProductCommand(Identity.fromString(first.id)));

    const second = await register('کابل');

    expect([first.code, second.code]).toEqual(['TMP-500001', 'TMP-500002']);
  });

  it('gives several registered at once a number each', async () => {
    const registered = await Promise.all(
      ['الف', 'ب', 'ج', 'د'].map((name) => register(name)),
    );

    expect(
      registered
        .map(({ code }) => code ?? '')
        .toSorted((a, b) => a.localeCompare(b, 'en')),
    ).toEqual(['TMP-500001', 'TMP-500002', 'TMP-500003', 'TMP-500004']);
  });

  it('refuses one that waited for the switch-off to commit, storing nothing', async () => {
    const switchedOff = gate();
    const commit = gate();
    const switching = asSystemAdmin(() =>
      unitOfWork.run(async () => {
        await commandBus.execute(
          new SetTemporaryProductRegistrationCommand(false),
        );
        switchedOff.open();
        await commit.opened;
      }),
    );
    await switchedOff.opened;
    const registration = register('کابل').catch((error: unknown) => error);
    await settle();
    commit.open();
    await switching;

    expect(await registration).toBeInstanceOf(TemporaryProductRegistrationOff);
    expect(await storedProducts()).toEqual([]);
    expect(await storedSwitch()).toEqual({
      enabled: false,
      lastNumber: LAST_NUMBER,
    });
  });

  it('leaves neither the product nor its number used when its audit entry can’t be written', async () => {
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValue(new Error('the audit log is down'));

    await expect(register('کابل')).rejects.toThrow('the audit log is down');

    expect(await storedProducts()).toEqual([]);
    expect(await storedSwitch()).toEqual({
      enabled: true,
      lastNumber: LAST_NUMBER,
    });
  });

  it('is off without a row, and tells of each switch in the audit log, not of one changing nothing', async () => {
    await storeSwitch(null);
    expect(
      await queryBus.execute(new GetTemporaryProductRegistrationQuery()),
    ).toEqual({ enabled: false });

    await set(false);
    await set(true);
    await set(true);
    await set(false);

    const entry = {
      recordType: 'TemporaryProductRegistration',
      recordId: 'temporary-product-registration',
      changes: [],
    };
    expect(await auditEntries()).toEqual([
      { ...entry, action: 'Activated' },
      { ...entry, action: 'Deactivated' },
    ]);
    expect(await storedSwitch()).toEqual({ enabled: false, lastNumber: 0 });
  });

  it('stays as it was when the switch’s audit entry can’t be written', async () => {
    jest
      .spyOn(auditLog, 'record')
      .mockRejectedValue(new Error('the audit log is down'));

    await expect(set(false)).rejects.toThrow('the audit log is down');

    expect(await storedSwitch()).toEqual({
      enabled: true,
      lastNumber: LAST_NUMBER,
    });
  });
});
