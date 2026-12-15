import { randomUUID } from 'node:crypto';

import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { BomsModule } from '@boms/infrastructure/boms.module';
import {
  ApplyToRelatedRecords,
  RecordHasDependents,
} from '@framework/application';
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
import { RegisterManufacturingInstructionCommand } from '@manufacturing-instructions/application/commands/register-manufacturing-instruction/register-manufacturing-instruction.command';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';
import { ManufacturingInstructionsModule } from '@manufacturing-instructions/infrastructure/manufacturing-instructions.module';
import { ConfigModule } from '@nestjs/config';
import { CommandBus, CqrsModule } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { DeleteProductCommand } from '@products/application/commands/delete-product/delete-product.command';
import { DeleteProductFolderCommand } from '@products/application/commands/delete-product-folder/delete-product-folder.command';
import { EditProductCommand } from '@products/application/commands/edit-product/edit-product.command';
import { EditProductFolderCommand } from '@products/application/commands/edit-product-folder/edit-product-folder.command';
import { MoveProductFolderCommand } from '@products/application/commands/move-product-folder/move-product-folder.command';
import { RegisterProductCommand } from '@products/application/commands/register-product/register-product.command';
import { RegisterProductFolderCommand } from '@products/application/commands/register-product-folder/register-product-folder.command';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductFullNameTaken } from '@products/domain/exceptions/product-full-name-taken.exception';
import { ProductTreeNameTaken } from '@products/domain/exceptions/product-tree-name-taken.exception';
import { ProductName } from '@products/domain/value/product-name.vo';
import { ProductNaming } from '@products/domain/value/product-naming.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';
import { ProductsExceptionMapper } from '@products/infrastructure/http/exception.mapper';
import { ProductsModule } from '@products/infrastructure/products.module';
import { Request, Response } from 'express';

import { madeBy, removeMiRows, seedMi } from './support/mi-rows';

// The product tree against Postgres, through the app's real module graph (no
// HTTP): the shared sibling namespace under concurrent writes (the parent's
// advisory lock, the indexes behind it), a folder correction carried into
// every product below and every snapshot of them, the all-or-nothing folder
// delete, the codes the system gives under concurrent writes and moves, audit
// entries committing or rolling back with their change, and a
// full-name clash only Postgres can see — at commit, through the deferred
// unique — turned into the same 409. Every case uses fresh names and deletes
// its own rows; nothing truncates.

const UNUSABLE_HASH = '$2b$10$integration.tests.never.log.in.with.this.x';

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

/** The one request of a race that was refused — failing the case if none was. */
function theOneRejectionIn(
  outcomes: readonly PromiseSettledResult<unknown>[],
): PromiseRejectedResult {
  const rejected = outcomes.filter(
    (outcome): outcome is PromiseRejectedResult =>
      outcome.status === 'rejected',
  );
  if (rejected.length !== 1) {
    throw new Error(`Expected one refused request, got ${rejected.length}`);
  }
  return rejected[0];
}

describe('the product tree', () => {
  let moduleRef: TestingModule;
  let prisma: PrismaService;
  let commandBus: CommandBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let actorId: string;
  // Deleted in reverse: a folder after the folders and products below it.
  let folderIds: string[] = [];
  let productIds: string[] = [];
  let miIds: string[] = [];
  let bomIds: string[] = [];
  let orderIds: string[] = [];
  let componentIds: string[] = [];
  let materialIds: string[] = [];
  // Unique to the case, so the root's namespace never clashes across runs.
  let run: string;

  const granted = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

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

  async function folder(
    name: string,
    parentId: string | null = null,
  ): Promise<string> {
    const id = await asSystemAdmin(() =>
      commandBus.execute<RegisterProductFolderCommand, string>(
        new RegisterProductFolderCommand(
          parentId === null ? null : Identity.fromString(parentId),
          TreeNodeName.fromString(name),
        ),
      ),
    );
    folderIds.push(id);
    return id;
  }

  /** A component and a material both registered and unique to the case. */
  async function catalogLine() {
    const component = await prisma.component.create({
      data: { name: `مغزی ${randomUUID()}` },
    });
    const material = await prisma.material.create({
      data: { name: `مس ${randomUUID()}`, code: `RM-${randomUUID()}` },
    });
    componentIds.push(component.id);
    materialIds.push(material.id);
    return { componentId: component.id, materialIds: [material.id] };
  }

  async function product(
    name: string,
    folderId: string | null,
  ): Promise<ProductReadModel> {
    const registered = await asSystemAdmin(() => registering(name, folderId));
    productIds.push(registered.id);
    return registered;
  }

  async function registering(
    name: string,
    folderId: string | null,
    naming: ProductNaming = ProductNaming.path(),
  ): Promise<ProductReadModel> {
    return commandBus.execute(
      new RegisterProductCommand(
        ProductName.fromString(name),
        folderId === null ? null : Identity.fromString(folderId),
        naming,
      ),
    );
  }

  /**
   * An MI of the product, an approved daily BOM of it and an order assigning
   * it — written straight into their modules' tables with the product's full
   * name and code as their snapshots, as registering them through the API
   * would. Since ADR 0011 the MI, not a standard BOM, holds the product's
   * snapshot.
   */
  async function inUse(registered: ProductReadModel) {
    const mi = await seedMi(prisma, {
      productId: registered.id,
      productName: registered.fullName,
      productCode: registered.fullCode,
    });
    miIds.push(mi.id);
    const bom = await prisma.bom.create({
      data: {
        ...madeBy(mi, null),
        orderNumber: `ORD-${randomUUID()}`,
        trackingNumber: `TRK-${randomUUID()}`,
        registeredBy: 'نیکروش',
        approvalStatus: 'approved',
        reviewedBy: 'رضایی',
      },
    });
    bomIds.push(bom.id);
    const order = await prisma.order.create({
      data: {
        orderNumber: bom.orderNumber,
        miCodes: {
          create: [
            {
              manufacturingInstructionId: mi.id,
              miCode: mi.miCode,
              productId: registered.id,
              productName: registered.fullName,
              productCode: registered.fullCode,
              position: 0,
            },
          ],
        },
      },
    });
    orderIds.push(order.id);
    return { mi, bom, order };
  }

  // No foreign key crosses modules: a daily BOM names its MI by id.
  async function snapshotsOf(productId: string) {
    const mis = await prisma.manufacturingInstruction.findMany({
      where: { productId },
      select: { id: true, productName: true, productCode: true },
    });
    const boms = await prisma.bom.findMany({
      where: { manufacturingInstructionId: { in: mis.map(({ id }) => id) } },
      select: { productName: true, productCode: true, updatedAt: true },
    });
    const orderMiCodes = await prisma.orderMiCode.findMany({
      where: { productId },
      select: { productName: true, productCode: true },
    });
    return {
      mis: mis.map(({ productName, productCode }) => ({
        productName,
        productCode,
      })),
      boms,
      orderMiCodes,
    };
  }

  /** The code the system gave a folder. */
  async function codeOf(folderId: string): Promise<string> {
    const { code } = await prisma.productFolder.findUniqueOrThrow({
      where: { id: folderId },
      select: { code: true },
    });
    return code;
  }

  /** A two-digit code nothing at the root holds, whatever else is there. */
  async function freeRootCode(): Promise<string> {
    const atRoot = new Set(
      [
        ...(await prisma.productFolder.findMany({ where: { parentId: null } })),
        ...(await prisma.product.findMany({ where: { folderId: null } })),
      ].map(({ code }) => code),
    );
    for (let number = 99; number > 0; number--) {
      const code = String(number).padStart(2, '0');
      if (!atRoot.has(code)) {
        return code;
      }
    }
    throw new Error('Every root code is taken');
  }

  async function productRow(id: string) {
    return prisma.product.findUniqueOrThrow({
      where: { id },
      select: { name: true, code: true, fullName: true, fullCode: true },
    });
  }

  async function auditEntriesOf(...recordIds: string[]) {
    const entries = await prisma.auditLogEntry.findMany({
      where: { recordId: { in: recordIds } },
      orderBy: { sequence: 'asc' },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    return entries.map(({ recordType, recordId, action, changes }) => ({
      recordType,
      recordId,
      action,
      changes: changes.map(({ field, previousValue, newValue }) => ({
        field,
        previousValue,
        newValue,
      })),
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
        ManufacturingInstructionsModule,
        BomsModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    commandBus = moduleRef.get(CommandBus, { strict: false });
    jwt = moduleRef.get(JwtService, { strict: false });
    actorMiddleware = moduleRef.get(ActorContextMiddleware, { strict: false });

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

  beforeEach(() => {
    run = randomUUID().slice(0, 8);
  });

  afterEach(async () => {
    await prisma.auditLogEntry.deleteMany({
      where: {
        recordId: { in: [...folderIds, ...productIds, ...miIds] },
      },
    });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await removeMiRows(prisma, miIds);
    await prisma.product.deleteMany({ where: { id: { in: productIds } } });
    for (const id of folderIds.toReversed()) {
      await prisma.productFolder.deleteMany({ where: { id } });
    }
    await prisma.component.deleteMany({ where: { id: { in: componentIds } } });
    await prisma.material.deleteMany({ where: { id: { in: materialIds } } });
    folderIds = [];
    productIds = [];
    miIds = [];
    bomIds = [];
    orderIds = [];
    componentIds = [];
    materialIds = [];
  });

  afterAll(async () => {
    await prisma?.user.deleteMany({ where: { id: actorId } });
    await moduleRef?.close();
  });

  // Review Focus 1.
  describe('two requests placing «مس» under one parent at once', () => {
    it('lets exactly one folder in, the other refused for its name', async () => {
      const network = await folder(`شبکه ${run}`);

      const outcomes = await Promise.allSettled([
        folder('مس', network),
        folder('مس', network),
      ]);

      expect(
        outcomes.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      const refused = theOneRejectionIn(outcomes);
      expect(refused.reason).toBeInstanceOf(ProductTreeNameTaken);
      expect(
        await prisma.productFolder.count({ where: { parentId: network } }),
      ).toBe(1);
    });

    it('lets exactly one of a folder and a product sharing the name in', async () => {
      const network = await folder(`شبکه ${run}`);

      const outcomes = await Promise.allSettled([
        folder('مس', network),
        product('مس', network),
      ]);

      expect(
        outcomes.filter(({ status }) => status === 'fulfilled'),
      ).toHaveLength(1);
      const refused = theOneRejectionIn(outcomes);
      expect(refused.reason).toBeInstanceOf(ProductTreeNameTaken);
    });
  });

  // Issue #148: the parent's lock holds each registration until the other has
  // committed its code, so the two never read the same free one.
  describe('two requests registering under one parent at once', () => {
    it('gives two folders two different codes', async () => {
      const network = await folder(`شبکه ${run}`);

      const ids = await Promise.all([
        folder('مس', network),
        folder('آلومینیوم', network),
      ]);

      const codes = await Promise.all(ids.map((id) => codeOf(id)));
      expect(codes.toSorted((a, b) => a.localeCompare(b))).toEqual([
        '01',
        '02',
      ]);
    });

    it('gives a folder and a product two different codes', async () => {
      const network = await folder(`شبکه ${run}`);

      const [copper, legrand] = await Promise.all([
        folder('مس', network),
        product('LEGRAND', network),
      ]);

      const codes = [await codeOf(copper), legrand.code ?? ''];
      expect(codes.toSorted((a, b) => a.localeCompare(b))).toEqual([
        '01',
        '02',
      ]);
    });
  });

  it('moving a folder and a product re-codes them, every full code and the audit entry following', async () => {
    const source = await folder(`شبکه ${run}`);
    // Before the folder moved into it: the clean-up deletes in reverse.
    const destination = await folder(`قدرت ${run}`);
    await folder('NYY', destination);
    const moved = await folder('UTP', source);
    const loose = await product('NEXANS', source);
    const below = await product('LEGRAND', moved);
    const destinationCode = await codeOf(destination);

    await asSystemAdmin(() =>
      commandBus.execute(
        new MoveProductFolderCommand(
          Identity.fromString(moved),
          Identity.fromString(destination),
        ),
      ),
    );
    await asSystemAdmin(() =>
      commandBus.execute(
        new EditProductCommand(
          Identity.fromString(loose.id),
          Role.SystemAdmin,
          undefined,
          undefined,
          undefined,
          Identity.fromString(destination),
        ),
      ),
    );

    expect(await codeOf(moved)).toBe('02');
    expect(await productRow(below.id)).toMatchObject({
      code: '01',
      fullCode: `${destinationCode}/02/01`,
    });
    expect(await productRow(loose.id)).toMatchObject({
      code: '03',
      fullCode: `${destinationCode}/03`,
    });
    const entries = await auditEntriesOf(moved, loose.id);
    expect(
      entries
        .filter(({ action }) => action === 'Moved')
        .map(({ changes }) => changes.at(-1)),
    ).toEqual([
      { field: 'code', previousValue: '01', newValue: '02' },
      { field: 'code', previousValue: '02', newValue: '03' },
    ]);
  });

  /** «شبکه › UTP › مس › 0.42 › LEGRAND», «… › مس › NEXANS», all in use, and a root product. */
  async function deepTree() {
    const network = await folder(`شبکه ${run}`);
    const utp = await folder('UTP', network);
    const copper = await folder('مس', utp);
    const gauge = await folder('0.42', copper);
    const legrand = await product('LEGRAND', gauge);
    const nexans = await product('NEXANS', copper);
    const elsewhere = await product(`کابل NYY ${run}`, null);
    const legrandUse = await inUse(legrand);
    const nexansUse = await inUse(nexans);
    await inUse(elsewhere);
    return { network, legrand, nexans, elsewhere, legrandUse, nexansUse };
  }

  // Review Focus 3.
  describe("the System Admin's correction of a folder three levels above two products in use", () => {
    it('rewrites both products and every snapshot of them, and nothing else', async () => {
      const tree = await deepTree();
      const newCode = await freeRootCode();
      const before = await snapshotsOf(tree.legrand.id);
      const bomUpdatedAt = before.boms[0].updatedAt;

      await asSystemAdmin(() =>
        commandBus.execute(
          new EditProductFolderCommand(
            Identity.fromString(tree.network),
            TreeNodeName.fromString(`شبکه‌ها ${run}`),
            TreeNodeCode.fromString(newCode),
            granted,
          ),
        ),
      );

      const legrandFullName = `شبکه‌ها ${run} UTP مس 0.42 LEGRAND`;
      const legrandFullCode = `${newCode}/01/01/01/01`;
      expect(await productRow(tree.legrand.id)).toEqual({
        name: 'LEGRAND',
        code: '01',
        fullName: legrandFullName,
        fullCode: legrandFullCode,
      });
      expect(await productRow(tree.nexans.id)).toMatchObject({
        fullName: `شبکه‌ها ${run} UTP مس NEXANS`,
        fullCode: `${newCode}/01/01/02`,
      });
      const legrandSnapshots = await snapshotsOf(tree.legrand.id);
      const snapshot = {
        productName: legrandFullName,
        productCode: legrandFullCode,
      };
      expect(legrandSnapshots.mis).toEqual([snapshot]);
      expect(legrandSnapshots.orderMiCodes).toEqual([snapshot]);
      expect(legrandSnapshots.boms).toEqual([
        { ...snapshot, updatedAt: bomUpdatedAt },
      ]);
      const nexansSnapshots = await snapshotsOf(tree.nexans.id);

      expect(nexansSnapshots.mis).toEqual([
        {
          productName: `شبکه‌ها ${run} UTP مس NEXANS`,
          productCode: `${newCode}/01/01/02`,
        },
      ]);
      expect(await productRow(tree.elsewhere.id)).toMatchObject({
        fullName: `کابل NYY ${run}`,
      });
      const elsewhereSnapshots = await snapshotsOf(tree.elsewhere.id);

      expect(elsewhereSnapshots.mis).toEqual([
        {
          productName: `کابل NYY ${run}`,
          productCode: tree.elsewhere.fullCode,
        },
      ]);
    });

    it('records the folder edit and each product’s full-name change, in the edit’s transaction', async () => {
      const tree = await deepTree();

      await asSystemAdmin(() =>
        commandBus.execute(
          new EditProductFolderCommand(
            Identity.fromString(tree.network),
            TreeNodeName.fromString(`شبکه‌ها ${run}`),
            undefined,
            granted,
          ),
        ),
      );

      const entries = await auditEntriesOf(
        tree.network,
        tree.legrand.id,
        tree.nexans.id,
      );
      expect(entries).toEqual(
        expect.arrayContaining([
          {
            recordType: 'ProductFolder',
            recordId: tree.network,
            action: 'Edited',
            changes: [
              {
                field: 'name',
                previousValue: `شبکه ${run}`,
                newValue: `شبکه‌ها ${run}`,
              },
            ],
          },
          {
            recordType: 'Product',
            recordId: tree.legrand.id,
            action: 'Edited',
            changes: [
              {
                field: 'fullName',
                previousValue: `شبکه ${run} UTP مس 0.42 LEGRAND`,
                newValue: `شبکه‌ها ${run} UTP مس 0.42 LEGRAND`,
              },
            ],
          },
        ]),
      );
    });

    it('refuses it without the confirmation, changing nothing anywhere', async () => {
      const tree = await deepTree();

      await expect(
        asSystemAdmin(() =>
          commandBus.execute(
            new EditProductFolderCommand(
              Identity.fromString(tree.network),
              TreeNodeName.fromString(`شبکه‌ها ${run}`),
              undefined,
            ),
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);

      expect(await productRow(tree.legrand.id)).toMatchObject({
        fullName: `شبکه ${run} UTP مس 0.42 LEGRAND`,
      });
      const legrandSnapshotsAfter = await snapshotsOf(tree.legrand.id);

      expect(legrandSnapshotsAfter.mis).toEqual([
        {
          productName: `شبکه ${run} UTP مس 0.42 LEGRAND`,
          productCode: `${await codeOf(tree.network)}/01/01/01/01`,
        },
      ]);
      const folderEntries = await auditEntriesOf(tree.network);
      expect(folderEntries.map(({ action }) => action)).toEqual(['Registered']);
    });
  });

  // An MI copies its product's full name and code (ADR 0011); nothing may
  // land between that read and its commit. The two sides take the product's
  // row: a snapshot `FOR SHARE`, an edit `FOR UPDATE`, each before it reads.
  describe('an MI registered while its product is edited', () => {
    it('is carried along by a folder correction that waited for it to commit', async () => {
      const network = await folder(`شبکه ${run}`);
      const legrand = await product('LEGRAND', network);
      let miId = '';

      // An MI registration in flight: it has read the product (and holds its
      // row) but not yet committed.
      const readProductGate = gate();
      const commitGate = gate();
      const registration = prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`
            SELECT "id" FROM "product" WHERE "id" = ${legrand.id} FOR SHARE`;
          readProductGate.open();
          await commitGate.opened;
          const row = await tx.manufacturingInstruction.create({
            data: {
              miCode: `MI-${randomUUID()}`,
              standardLength: 305,
              productId: legrand.id,
              productName: legrand.fullName,
              productCode: legrand.fullCode,
            },
          });
          miId = row.id;
        },
        { timeout: 20_000 },
      );
      await readProductGate.opened;

      const correction = asSystemAdmin(() =>
        commandBus.execute(
          new EditProductFolderCommand(
            Identity.fromString(network),
            TreeNodeName.fromString(`شبکه‌ها ${run}`),
            undefined,
            granted,
          ),
        ),
      );
      await settle();
      commitGate.open();
      await registration;
      miIds.push(miId);
      await correction;

      expect(
        await prisma.manufacturingInstruction.findUniqueOrThrow({
          where: { id: miId },
          select: { productName: true },
        }),
      ).toEqual({ productName: `شبکه‌ها ${run} LEGRAND` });
    });

    it('copies the product as an edit that held it left it', async () => {
      const network = await folder(`شبکه ${run}`);
      const legrand = await product('LEGRAND', network);
      const line = await catalogLine();

      // An edit of the product in flight: it holds the row and has written
      // the new full name, not yet committed.
      const lockedGate = gate();
      const commitGate = gate();
      const edit = prisma.$transaction(
        async (tx) => {
          await tx.$queryRaw`
            SELECT "id" FROM "product" WHERE "id" = ${legrand.id} FOR UPDATE`;
          await tx.product.update({
            where: { id: legrand.id },
            data: { name: 'NEXANS', fullName: `شبکه ${run} NEXANS` },
          });
          lockedGate.open();
          await commitGate.opened;
        },
        { timeout: 20_000 },
      );
      await lockedGate.opened;

      const registration = asSystemAdmin(() =>
        commandBus.execute<
          RegisterManufacturingInstructionCommand,
          { id: string; productName: string }
        >(
          new RegisterManufacturingInstructionCommand(
            Identity.fromString(legrand.id),
            MiCode.fromString(`MI-${randomUUID()}`),
            StandardLength.of(305),
            [line],
          ),
        ),
      );
      await settle();
      commitGate.open();
      await edit;
      const registered = await registration;
      miIds.push(registered.id);

      expect(registered.productName).toBe(`شبکه ${run} NEXANS`);
    });
  });

  describe('deleting a folder', () => {
    it('is all or nothing: refused while a product sits deep below, deleting no folder', async () => {
      const network = await folder(`شبکه ${run}`);
      const utp = await folder('UTP', network);
      const copper = await folder('مس', utp);
      await product('LEGRAND', copper);

      await expect(
        asSystemAdmin(() =>
          commandBus.execute(
            new DeleteProductFolderCommand(Identity.fromString(network)),
          ),
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);

      expect(
        await prisma.productFolder.count({
          where: { id: { in: [network, utp, copper] } },
        }),
      ).toBe(3);
      const refusedEntries = await auditEntriesOf(network, utp, copper);
      expect(
        refusedEntries.filter(({ action }) => action === 'Deleted'),
      ).toEqual([]);
    });

    it('deletes the whole empty subtree with one audit entry per folder', async () => {
      const network = await folder(`شبکه ${run}`);
      const utp = await folder('UTP', network);
      const copper = await folder('مس', utp);
      const legrand = await product('LEGRAND', copper);
      await asSystemAdmin(() =>
        commandBus.execute(
          new DeleteProductCommand(Identity.fromString(legrand.id)),
        ),
      );

      await asSystemAdmin(() =>
        commandBus.execute(
          new DeleteProductFolderCommand(Identity.fromString(network)),
        ),
      );

      expect(
        await prisma.productFolder.count({
          where: { id: { in: [network, utp, copper] } },
        }),
      ).toBe(0);
      const deletedEntries = await auditEntriesOf(network, utp, copper);
      expect(
        deletedEntries
          .filter(({ action }) => action === 'Deleted')
          .map(({ recordId, changes }) => [
            recordId,
            changes.at(-1)?.previousValue,
          ]),
      ).toEqual(
        expect.arrayContaining([
          [network, `شبکه ${run}`],
          [utp, `شبکه ${run} UTP`],
          [copper, `شبکه ${run} UTP مس`],
        ]),
      );
    });
  });

  describe('a full name only Postgres can see is taken', () => {
    // «قرقره ‹run›» › «کابل NEXANS» and «قرقره ‹run› کابل» › «NEXANS» spell one
    // full name through different parents, which no shared lock serialises:
    // both pass the check; the deferred unique refuses one at commit.
    it('lets one of two such products in, the other refused as the full-name 409, leaving neither its row nor its audit entry', async () => {
      const drums = await folder(`قرقره ${run}`);
      const drumsCable = await folder(`قرقره ${run} کابل`);

      const outcomes = await Promise.allSettled([
        asSystemAdmin(() => registering('کابل NEXANS', drums)),
        asSystemAdmin(() => registering('NEXANS', drumsCable)),
      ]);
      const registered = outcomes.flatMap((outcome) =>
        outcome.status === 'fulfilled' ? [outcome.value] : [],
      );
      productIds.push(...registered.map(({ id }) => id));

      expect(registered).toHaveLength(1);
      const refused = theOneRejectionIn(outcomes);
      // Refused by the check, when the two ran one after the other, or at
      // commit by the deferred unique, when they overlapped — the same 409.
      const problem = new ProductsExceptionMapper().toProblemDetail(
        refused.reason,
      );
      expect(problem).toMatchObject({
        typeUri: 'product-full-name-taken',
        status: 409,
      });
      if (refused.reason instanceof ProductFullNameTaken) {
        expect(refused.reason.fullName).toBe(`قرقره ${run} کابل NEXANS`);
      }
      expect(
        await prisma.product.count({
          where: { fullName: `قرقره ${run} کابل NEXANS` },
        }),
      ).toBe(1);
      expect(
        await prisma.auditLogEntry.count({
          where: {
            recordType: 'Product',
            changes: { some: { newValue: { in: ['کابل NEXANS', 'NEXANS'] } } },
            actorId,
          },
        }),
      ).toBe(1);
    });
  });

  // Issue #141.
  describe('products named by path without a closing phrase, and by hand', () => {
    // Two products without a closing phrase in one folder spell one full
    // name. The sibling-name index skips the empty name (partial, `name <>
    // ''`), so even when the two overlap, what refuses one is the full name.
    it('refuses the second of two in one folder as the full-name 409, never the sibling name', async () => {
      const utp = await folder(`UTP ${run}`);

      const outcomes = await Promise.allSettled([
        asSystemAdmin(() => registering('', utp)),
        asSystemAdmin(() => registering('', utp)),
      ]);
      productIds.push(
        ...outcomes.flatMap((outcome) =>
          outcome.status === 'fulfilled' ? [outcome.value.id] : [],
        ),
      );

      const problem = new ProductsExceptionMapper().toProblemDetail(
        theOneRejectionIn(outcomes).reason,
      );
      expect(problem).toMatchObject({
        typeUri: 'product-full-name-taken',
        status: 409,
      });
      expect(
        await prisma.product.findMany({
          where: { folderId: utp },
          select: { name: true, fullName: true, naming: true },
        }),
      ).toEqual([{ name: '', fullName: `UTP ${run}`, naming: 'path' }]);
    });

    it('stores a product named by hand with its name as its full name, its full code its path', async () => {
      const utp = await folder(`UTP ${run}`);

      const registered = await asSystemAdmin(() =>
        registering(`کابل لگراند ${run}`, utp, ProductNaming.manual()),
      );
      productIds.push(registered.id);

      expect(
        await prisma.product.findUniqueOrThrow({
          where: { id: registered.id },
          select: { fullName: true, fullCode: true, naming: true },
        }),
      ).toEqual({
        fullName: `کابل لگراند ${run}`,
        fullCode: `${await codeOf(utp)}/01`,
        naming: 'manual',
      });
    });
  });

  it("commits a folder's registration with its audit entry, naming the actor", async () => {
    const network = await folder(`شبکه ${run}`);

    const entry = await prisma.auditLogEntry.findFirstOrThrow({
      where: { recordId: network },
      include: { changes: { orderBy: { position: 'asc' } } },
    });
    expect(entry).toMatchObject({
      recordType: 'ProductFolder',
      action: 'Registered',
      actorId,
    });
    expect(entry.changes.map(({ field }) => field)).toEqual([
      'name',
      'code',
      'fullName',
      'fullCode',
    ]);
  });
});
