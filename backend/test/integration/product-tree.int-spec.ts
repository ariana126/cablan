import { randomUUID } from 'node:crypto';

import { AuditLogRepository } from '@audit-logging/application/service/audit-log.repository';
import { AuditLoggingModule } from '@audit-logging/infrastructure/audit-logging.module';
import { BomsModule } from '@boms/infrastructure/boms.module';
import { ApplyToRelatedRecords, UnitOfWork } from '@framework/application';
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
import { CommandBus, CqrsModule, QueryBus } from '@nestjs/cqrs';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { AddProductAttributeValueCommand } from '@products/application/commands/add-product-attribute-value/add-product-attribute-value.command';
import { AddProductFamilyAttributeCommand } from '@products/application/commands/add-product-family-attribute/add-product-family-attribute.command';
import { DeleteProductCommand } from '@products/application/commands/delete-product/delete-product.command';
import { EditProductCommand } from '@products/application/commands/edit-product/edit-product.command';
import { EditProductFamilyCommand } from '@products/application/commands/edit-product-family/edit-product-family.command';
import { EditProductFolderCommand } from '@products/application/commands/edit-product-folder/edit-product-folder.command';
import { RegisterProductCommand } from '@products/application/commands/register-product/register-product.command';
import { RegisterProductAttributeCommand } from '@products/application/commands/register-product-attribute/register-product-attribute.command';
import { RegisterProductFamilyCommand } from '@products/application/commands/register-product-family/register-product-family.command';
import { RemoveProductAttributeValueCommand } from '@products/application/commands/remove-product-attribute-value/remove-product-attribute-value.command';
import { RenameProductAttributeValueCommand } from '@products/application/commands/rename-product-attribute-value/rename-product-attribute-value.command';
import { SetAllowedValuesCommand } from '@products/application/commands/set-allowed-values/set-allowed-values.command';
import { ListProductFamiliesQuery } from '@products/application/queries/list-product-families/list-product-families.query';
import { ProductFamilyReadModel } from '@products/application/queries/list-product-families/product-family.read-model';
import { ProductReadModel } from '@products/application/queries/list-products/product.read-model';
import { ProductAttributeRepository } from '@products/domain/service/product-attribute.repository';
import { ProductName } from '@products/domain/value/product-name.vo';
import { TreeNodeCode } from '@products/domain/value/tree-node-code.vo';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';
import { ProductsExceptionMapper } from '@products/infrastructure/http/exception.mapper';
import { ProductsModule } from '@products/infrastructure/products.module';
import { ShiftSchedulingModule } from '@shift-scheduling/infrastructure/shift-scheduling.module';
import { Request, Response } from 'express';

import { madeBy, removeMiRows, seedMi } from './support/mi-rows';

// The product classification and its tree against Postgres, through the app's
// real module graph (no HTTP): folders made once by concurrent registrations
// (the advisory locks), a change of the classification committing or rolling
// back whole, with its audit entries and the snapshots it is carried into, two
// products trading places, what only a commit can refuse turned into the same
// 409, and a read of several records on one snapshot. Every case uses names of
// its own and deletes its own rows; nothing truncates.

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
  let queryBus: QueryBus;
  let jwt: JwtService;
  let actorMiddleware: ActorContextMiddleware;

  let actorId: string;
  let attributeIds: string[] = [];
  let familyIds: string[] = [];
  let familyNames: string[] = [];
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

  const execute = <T = void>(command: object): Promise<T> =>
    asSystemAdmin(() => commandBus.execute(command));

  /** An attribute of this case with `values`; answers the ids by name. */
  async function attribute(
    name: string,
    ...values: string[]
  ): Promise<{ id: Identity; valueOf: (value: string) => string }> {
    const id = Identity.fromString(
      await execute<string>(
        new RegisterProductAttributeCommand(
          TreeNodeName.fromString(`${name} ${run}`),
        ),
      ),
    );
    attributeIds.push(id.asString());
    const ids = new Map<string, string>();
    for (const value of values) {
      ids.set(
        value,
        await execute<string>(
          new AddProductAttributeValueCommand(
            id,
            TreeNodeName.fromString(value),
          ),
        ),
      );
    }
    return { id, valueOf: (value) => ids.get(value) ?? value };
  }

  type Attribute = Awaited<ReturnType<typeof attribute>>;

  /** A family of `attributes`, in tree order, every value of each allowed. */
  async function family(
    name: string,
    ...attributes: [Attribute, string[]][]
  ): Promise<Identity> {
    const id = Identity.fromString(
      await execute<string>(
        new RegisterProductFamilyCommand(
          TreeNodeName.fromString(`${name} ${run}`),
          attributes.map(([{ id: attributeId }]) => attributeId),
        ),
      ),
    );
    familyIds.push(id.asString());
    familyNames.push(`${name} ${run}`);
    for (const [{ id: attributeId, valueOf }, values] of attributes) {
      await execute(
        new SetAllowedValuesCommand(
          id,
          attributeId,
          null,
          values.map((value) => ({
            valueId: valueOf(value),
            showInName: true,
          })),
          Role.SystemAdmin,
        ),
      );
    }
    return id;
  }

  /** Registers a product — by the values' names, named by hand if `name` is given. */
  function product(
    familyId: Identity,
    values: [Attribute, string][],
    name?: string,
  ): Promise<ProductReadModel> {
    return execute<ProductReadModel>(
      new RegisterProductCommand(
        familyId,
        values.map(([{ id, valueOf }, value]) => ({
          attributeId: id.asString(),
          valueId: valueOf(value),
        })),
        name === undefined ? 'automatic' : 'manual',
        name === undefined ? undefined : ProductName.fromString(name),
      ),
    );
  }

  /** «کابل» of «جنس» and «مقطع», and what its products are made by. */
  async function cable() {
    const conductor = await attribute('جنس', 'مس', 'CCA');
    const size = await attribute('مقطع', '0.40', '0.52');
    const id = await family(
      'کابل',
      [conductor, ['مس', 'CCA']],
      [size, ['0.40', '0.52']],
    );
    const of = (conductorValue: string, sizeValue: string, name?: string) =>
      product(
        id,
        [
          [conductor, conductorValue],
          [size, sizeValue],
        ],
        name,
      );
    return { conductor, size, id, of };
  }

  /** The folders below this case's families, each as its path and code. */
  async function foldersOf(): Promise<string[]> {
    const folders = await queryFolders();
    return folders.map(({ path, code }) => `${path} ${code}`);
  }

  function queryFolders() {
    return prisma.$queryRaw<{ id: string; path: string; code: string }[]>`
      WITH RECURSIVE down AS (
        SELECT "id", "code", "name" AS path
          FROM "product_folder"
         WHERE "parent_id" IS NULL AND "name" = ANY(${familyNames})
        UNION ALL
        SELECT f."id", f."code", down.path || ' › ' || f."name"
          FROM "product_folder" f JOIN down ON f."parent_id" = down."id"
      )
      SELECT "id", "path", "code" FROM down ORDER BY path COLLATE "C"`;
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
        ShiftSchedulingModule,
        AuditLoggingModule,
      ],
    }).compile();
    await moduleRef.init();

    prisma = moduleRef.get(PrismaService, { strict: false });
    queryBus = moduleRef.get(QueryBus, { strict: false });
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
    jest.restoreAllMocks();
    await prisma.auditLogEntry.deleteMany({ where: { actorId } });
    await prisma.order.deleteMany({ where: { id: { in: orderIds } } });
    await prisma.bom.deleteMany({ where: { id: { in: bomIds } } });
    await removeMiRows(prisma, miIds);
    await prisma.product.deleteMany({ where: { familyId: { in: familyIds } } });
    const folders = await queryFolders();
    await prisma.productFolder.deleteMany({
      where: { id: { in: folders.map(({ id }) => id) } },
    });
    await prisma.productFamily.deleteMany({ where: { id: { in: familyIds } } });
    await prisma.productAttribute.deleteMany({
      where: { id: { in: attributeIds } },
    });
    await prisma.component.deleteMany({ where: { id: { in: componentIds } } });
    await prisma.material.deleteMany({ where: { id: { in: materialIds } } });
    attributeIds = [];
    familyIds = [];
    familyNames = [];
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

  // Review focus 1.
  describe('products registered at once in a branch nobody has been in', () => {
    it('make each of its folders once, and take different codes', async () => {
      const { of } = await cable();

      const registered = await Promise.all([
        of('مس', '0.52'),
        of('مس', '0.52', `ویژه ${run}`),
        of('مس', '0.40'),
        of('CCA', '0.40'),
      ]);

      const folders = await queryFolders();
      expect(folders.map(({ path }) => path)).toEqual([
        `کابل ${run}`,
        `کابل ${run} › CCA`,
        `کابل ${run} › CCA › 0.40`,
        `کابل ${run} › مس`,
        `کابل ${run} › مس › 0.40`,
        `کابل ${run} › مس › 0.52`,
      ]);
      expect(new Set(registered.map(({ fullCode }) => fullCode)).size).toBe(4);
      expect(registered[0].folderId).toBe(registered[1].folderId);
    });

    it('give two families at the root two codes', async () => {
      const conductor = await attribute('جنس', 'مس');
      const first = await family('کابل', [conductor, ['مس']]);
      const second = await family('سیم', [conductor, ['مس']]);

      await Promise.all(
        [first, second].map((id) => product(id, [[conductor, 'مس']])),
      );

      const folders = await queryFolders();
      const atRoot = folders.filter(({ path }) => !path.includes('›'));
      expect(new Set(atRoot.map(({ code }) => code)).size).toBe(2);
    });
  });

  it('keeps a product’s values, and leaves neither them nor an empty folder when it is deleted', async () => {
    const { conductor, of } = await cable();
    const registered = await of('مس', '0.52');
    await of('مس', '0.40');
    expect(registered).toMatchObject({
      fullName: `کابل ${run} مس 0.52`,
      familyName: `کابل ${run}`,
      attributes: [{ valueName: 'مس' }, { valueName: '0.52' }],
    });
    expect(
      await prisma.productAttributeValue.count({
        where: { valueId: conductor.valueOf('مس') },
      }),
    ).toBe(2);

    await execute(new DeleteProductCommand(Identity.fromString(registered.id)));

    expect(
      await prisma.productAttributeValue.count({
        where: { productId: registered.id },
      }),
    ).toBe(0);
    const folders = await queryFolders();
    expect(folders.map(({ path }) => path)).toEqual([
      `کابل ${run}`,
      `کابل ${run} › مس`,
      `کابل ${run} › مس › 0.40`,
    ]);
  });

  // Review focus 5.
  describe('a new tree order, confirmed', () => {
    it('moves every product, carries its new code into every snapshot, and tells of it in the audit log', async () => {
      const { conductor, size, id, of } = await cable();
      await of('مس', '0.40');
      const second = await of('مس', '0.52');
      await inUse(second);

      await execute(
        new EditProductFamilyCommand(
          id,
          { treeOrder: [size.id, conductor.id] },
          Role.SystemAdmin,
          true,
        ),
      );

      const folders = await queryFolders();
      const [root] = folders;
      expect(folders.map(({ path, code }) => `${path} ${code}`)).toEqual([
        `کابل ${run} ${root.code}`,
        `کابل ${run} › 0.40 01`,
        `کابل ${run} › 0.40 › مس 01`,
        `کابل ${run} › 0.52 02`,
        `کابل ${run} › 0.52 › مس 01`,
      ]);
      const fullCode = `${root.code}/02/01/01`;
      const fullName = `کابل ${run} مس 0.52`;
      expect(await productRow(second.id)).toMatchObject({ fullName, fullCode });
      const snapshot = { productName: fullName, productCode: fullCode };
      expect(await snapshotsOf(second.id)).toMatchObject({
        mis: [snapshot],
        boms: [snapshot],
        orderMiCodes: [snapshot],
      });
      const entries = await auditEntriesOf(id.asString(), second.id);
      expect(entries.slice(-2)).toEqual([
        {
          recordType: 'ProductFamily',
          recordId: id.asString(),
          action: 'Edited',
          changes: [
            {
              field: 'treeOrder',
              previousValue: `جنس ${run}، مقطع ${run}`,
              newValue: `مقطع ${run}، جنس ${run}`,
            },
          ],
        },
        {
          recordType: 'Product',
          recordId: second.id,
          action: 'Edited',
          changes: [
            {
              field: 'fullCode',
              previousValue: second.fullCode,
              newValue: fullCode,
            },
          ],
        },
      ]);
    });

    // Failing as late as it can: everything else is already written.
    it('leaves everything as it was when its last audit entry can’t be written', async () => {
      const { conductor, size, id, of } = await cable();
      await of('مس', '0.40');
      const last = await of('مس', '0.52');
      await inUse(last);
      const before = {
        folders: await foldersOf(),
        product: await productRow(last.id),
        snapshots: await snapshotsOf(last.id),
        audit: await prisma.auditLogEntry.count({ where: { actorId } }),
      };
      const auditLog: AuditLogRepository = moduleRef.get(AuditLogRepository, {
        strict: false,
      });
      const record = auditLog.record.bind(
        auditLog,
      ) as AuditLogRepository['record'];
      jest
        .spyOn(auditLog, 'record')
        .mockImplementation((entry) =>
          entry.recordId === last.id
            ? Promise.reject(new Error('the audit log is down'))
            : record(entry),
        );

      await expect(
        execute(
          new EditProductFamilyCommand(
            id,
            { treeOrder: [size.id, conductor.id] },
            Role.SystemAdmin,
            true,
          ),
        ),
      ).rejects.toThrow('the audit log is down');

      expect({
        folders: await foldersOf(),
        product: await productRow(last.id),
        snapshots: await snapshotsOf(last.id),
        audit: await prisma.auditLogEntry.count({ where: { actorId } }),
      }).toEqual(before);
      const orders = await prisma.productFamilyAttribute.findMany({
        where: { familyId: id.asString() },
        orderBy: { treePosition: 'asc' },
      });
      expect(orders.map(({ attributeId }) => attributeId)).toEqual([
        conductor.id.asString(),
        size.id.asString(),
      ]);
    });

    // «الف › ب» and «ب › الف» become each other: the two products trade
    // places, each taking the folder and code the other is leaving.
    it('lets two products trade places', async () => {
      const first = await attribute('اول', 'الف', 'ب');
      const second = await attribute('دوم', 'الف', 'ب');
      const id = await family(
        'کابل',
        [first, ['الف', 'ب']],
        [second, ['الف', 'ب']],
      );
      const of = (one: string, two: string) =>
        product(id, [
          [first, one],
          [second, two],
        ]);
      const forth = await of('الف', 'ب');
      const back = await of('ب', 'الف');
      const before = await queryFolders();

      await execute(
        new EditProductFamilyCommand(
          id,
          { treeOrder: [second.id, first.id] },
          Role.SystemAdmin,
          true,
        ),
      );

      const after = await queryFolders();
      expect(after.map(({ path }) => path)).toEqual(
        before.map(({ path }) => path),
      );
      const pathOf = async (productId: string) => {
        const { folderId } = await prisma.product.findUniqueOrThrow({
          where: { id: productId },
        });
        return after.find((each) => each.id === folderId)?.path;
      };
      expect(await pathOf(forth.id)).toBe(`کابل ${run} › ب › الف`);
      expect(await pathOf(back.id)).toBe(`کابل ${run} › الف › ب`);
    });
  });

  it('renames a value in its folders, its products and their snapshots', async () => {
    const { conductor, of } = await cable();
    const registered = await of('مس', '0.52');
    await inUse(registered);

    await execute(
      new RenameProductAttributeValueCommand(
        conductor.id,
        Identity.fromString(conductor.valueOf('مس')),
        TreeNodeName.fromString('مسی'),
        Role.SystemAdmin,
        true,
      ),
    );

    const fullName = `کابل ${run} مسی 0.52`;
    expect(await productRow(registered.id)).toMatchObject({
      name: '',
      fullName,
      fullCode: registered.fullCode,
    });
    expect(await snapshotsOf(registered.id)).toMatchObject({
      mis: [{ productName: fullName }],
      boms: [{ productName: fullName }],
      orderMiCodes: [{ productName: fullName }],
    });
    const folders = await queryFolders();
    expect(folders.map(({ path }) => path)).toContain(`کابل ${run} › مسی`);
  });

  it('gives every product its value of an attribute the family takes', async () => {
    const { id, of } = await cable();
    const registered = await of('مس', '0.52');
    const brand = await attribute('مارک', 'Legrand');

    await execute(
      new AddProductFamilyAttributeCommand(
        id,
        brand.id,
        0,
        [{ valueId: brand.valueOf('Legrand'), showInName: true }],
        [
          {
            productId: Identity.fromString(registered.id),
            valueId: Identity.fromString(brand.valueOf('Legrand')),
          },
        ],
        Role.SystemAdmin,
        true,
      ),
    );

    expect(await productRow(registered.id)).toMatchObject({
      fullName: `کابل ${run} مس 0.52 Legrand`,
    });
    const folders = await queryFolders();
    expect(folders.map(({ path }) => path)).toContain(
      `کابل ${run} › Legrand › مس › 0.52`,
    );
  });

  describe('the allowed values of a family', () => {
    it('come back in the order given, one branch’s own beside the others’', async () => {
      const { conductor, size, id } = await cable();
      const copper = conductor.valueOf('مس');
      await execute(
        new SetAllowedValuesCommand(
          id,
          size.id,
          [Identity.fromString(copper)],
          [
            { valueId: size.valueOf('0.52'), showInName: false },
            { valueId: size.valueOf('0.40'), showInName: true },
          ],
          Role.SystemAdmin,
        ),
      );

      const families = await queryBus.execute<
        ListProductFamiliesQuery,
        ProductFamilyReadModel[]
      >(new ListProductFamiliesQuery());

      const read = families.find((each) => each.id === id.asString());
      expect(read?.allowedValues.at(-1)).toEqual({
        attributeId: size.id.asString(),
        branch: [copper],
        values: [
          { valueId: size.valueOf('0.52'), name: '0.52', showInName: false },
          { valueId: size.valueOf('0.40'), name: '0.40', showInName: true },
        ],
      });
    });

    it('lose a value removed from its attribute, and the lists of its branches', async () => {
      const { conductor, size, id } = await cable();
      const cca = Identity.fromString(conductor.valueOf('CCA'));
      await execute(
        new SetAllowedValuesCommand(id, size.id, [cca], [], Role.SystemAdmin),
      );

      await execute(new RemoveProductAttributeValueCommand(conductor.id, cca));

      expect(
        await prisma.productFamilyAllowedList.count({
          where: { familyId: id.asString(), branch: { has: cca.asString() } },
        }),
      ).toBe(0);
      expect(
        await prisma.productAttributeOption.findMany({
          where: { attributeId: conductor.id.asString() },
          select: { name: true },
        }),
      ).toEqual([{ name: 'مس' }]);
    });
  });

  // An MI copies its product's full name and code (ADR 0011); nothing may
  // land between that read and its commit. The two sides take the product's
  // row: a snapshot `FOR SHARE`, an edit `FOR UPDATE`, each before it reads.
  describe('an MI registered while its product is edited', () => {
    it('is carried along by a renamed value that waited for it to commit', async () => {
      const { conductor, of } = await cable();
      const legrand = await of('مس', '0.52');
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

      const correction = execute(
        new RenameProductAttributeValueCommand(
          conductor.id,
          Identity.fromString(conductor.valueOf('مس')),
          TreeNodeName.fromString('مسی'),
          Role.SystemAdmin,
          true,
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
      ).toEqual({ productName: `کابل ${run} مسی 0.52` });
    });

    it('copies the product as an edit that held it left it', async () => {
      const { of } = await cable();
      const legrand = await of('مس', '0.52');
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
            data: { fullName: `کابل ${run} NEXANS` },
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

      expect(registered.productName).toBe(`کابل ${run} NEXANS`);
    });
  });

  describe('what only the commit can refuse', () => {
    // Two families share no parent's lock: both may pass the check, and the
    // deferred unique then refuses one at commit — the same 409.
    it('lets one of two products of one full name in, the other leaving neither its row nor its audit entry', async () => {
      const conductor = await attribute('جنس', 'مس');
      const first = await family('کابل', [conductor, ['مس']]);
      const second = await family('سیم', [conductor, ['مس']]);
      const name = `ویژه ${run}`;

      const outcomes = await Promise.allSettled(
        [first, second].map((id) => product(id, [[conductor, 'مس']], name)),
      );

      const problem = new ProductsExceptionMapper().toProblemDetail(
        theOneRejectionIn(outcomes).reason,
      );
      expect(problem).toMatchObject({
        typeUri: 'product-full-name-taken',
        status: 409,
        extensionMembers: { fullName: name },
      });
      expect(await prisma.product.count({ where: { fullName: name } })).toBe(1);
      expect(
        await prisma.auditLogEntry.count({
          where: { recordType: 'Product', actorId },
        }),
      ).toBe(1);
      // The refused one's folders went with it.
      expect(await foldersOf()).toHaveLength(2);
    });

    it('reads two folders’ one code as the 409 product-tree-code-taken', async () => {
      const { of } = await cable();
      await of('مس', '0.52');
      await of('CCA', '0.52');
      const folders = await queryFolders();
      const cca = folders.find(({ path }) => path === `کابل ${run} › CCA`);

      const clash = prisma.productFolder.update({
        where: { id: cca?.id },
        data: { code: '01' },
      });

      const refusal: unknown = await clash.catch((error: unknown) => error);
      expect(
        new ProductsExceptionMapper().toProblemDetail(refusal),
      ).toMatchObject({ typeUri: 'product-tree-code-taken', status: 409 });
    });
  });

  it('carries a folder’s corrected code into every product below and its snapshots', async () => {
    const { of } = await cable();
    const registered = await of('مس', '0.52');
    await inUse(registered);
    const [root, copper] = await queryFolders();

    await execute(
      new EditProductFolderCommand(
        Identity.fromString(copper.id),
        TreeNodeCode.fromString('07'),
        granted,
      ),
    );

    const fullCode = `${root.code}/07/01/01`;
    expect(await productRow(registered.id)).toMatchObject({ fullCode });
    expect(await snapshotsOf(registered.id)).toMatchObject({
      mis: [{ productCode: fullCode }],
      boms: [{ productCode: fullCode }],
      orderMiCodes: [{ productCode: fullCode }],
    });
  });

  it('names a product by hand and automatically again', async () => {
    const { of } = await cable();
    const registered = await of('مس', '0.52');
    const id = Identity.fromString(registered.id);

    await execute(
      new EditProductCommand(id, {
        naming: 'manual',
        name: ProductName.fromString(`ویژه ${run}`),
      }),
    );
    expect(await productRow(registered.id)).toMatchObject({
      name: `ویژه ${run}`,
      fullName: `ویژه ${run}`,
    });

    await execute(new EditProductCommand(id, { naming: 'automatic' }));
    expect(await productRow(registered.id)).toMatchObject({
      name: '',
      fullName: registered.fullName,
    });
  });

  it('reads on one snapshot, whatever commits in between', async () => {
    const conductor = await attribute('جنس', 'مس');
    const unitOfWork = moduleRef.get(UnitOfWork, { strict: false });
    const attributes = moduleRef.get(ProductAttributeRepository, {
      strict: false,
    });

    const [before, after] = await unitOfWork.readOnSnapshot(async () => {
      const first = await attributes.find(conductor.id);
      await prisma.productAttributeOption.deleteMany({
        where: { attributeId: conductor.id.asString() },
      });
      return [first, await attributes.find(conductor.id)];
    });

    expect(after?.asNamed()).toEqual(before?.asNamed());
    const now = await attributes.find(conductor.id);
    expect(now?.asNamed().values).toEqual([]);
  });
});
