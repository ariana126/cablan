import { Controllers as AuditLoggingControllers } from '@audit-logging/infrastructure/http/controllers';
import { AuditLogController } from '@audit-logging/infrastructure/http/controllers/audit-log/audit-log.controller';
import { Controllers as BomsControllers } from '@boms/infrastructure/http/controllers';
import { BomController } from '@boms/infrastructure/http/controllers/bom/bom.controller';
import { BomDashboardController } from '@boms/infrastructure/http/controllers/bom-dashboard/bom-dashboard.controller';
import { OrderController } from '@boms/infrastructure/http/controllers/order/order.controller';
import { Controllers as FinanceControllers } from '@finance/infrastructure/http/controllers';
import { CustomerAccountController } from '@finance/infrastructure/http/controllers/customer-account/customer-account.controller';
import { ReceiptTriageController } from '@finance/infrastructure/http/controllers/receipt-triage/receipt-triage.controller';
import {
  FINANCE_ROLES,
  PRODUCTION_ROLES,
  RECEIPT_TRIAGE_ROLES,
  Role,
} from '@framework/domain';
import { JwtAuthGuard, ROLES_KEY } from '@framework/infrastructure';
import { FeaturesController } from '@framework/infrastructure/http/features/features.controller';
import { Controllers as IdentityControllers } from '@identity/infrastructure/http/controllers';
import { UserController } from '@identity/infrastructure/http/controllers/user/user.controller';
import { Controllers as MaintenanceControllers } from '@maintenance/infrastructure/http/controllers';
import { MaintenanceActivityController } from '@maintenance/infrastructure/http/controllers/maintenance-activity/maintenance-activity.controller';
import { QcActivityController } from '@maintenance/infrastructure/http/controllers/qc-activity/qc-activity.controller';
import { QcEquipmentController } from '@maintenance/infrastructure/http/controllers/qc-equipment/qc-equipment.controller';
import { QcExecutionController } from '@maintenance/infrastructure/http/controllers/qc-execution/qc-execution.controller';
import { QcInspectionController } from '@maintenance/infrastructure/http/controllers/qc-inspection/qc-inspection.controller';
import { Controllers as ManufacturingInstructionsControllers } from '@manufacturing-instructions/infrastructure/http/controllers';
import { ManufacturingInstructionController } from '@manufacturing-instructions/infrastructure/http/controllers/manufacturing-instruction/manufacturing-instruction.controller';
import { StandardBomController } from '@manufacturing-instructions/infrastructure/http/controllers/standard-bom/standard-bom.controller';
import { GUARDS_METADATA } from '@nestjs/common/constants';
import { Controllers as ProductsControllers } from '@products/infrastructure/http/controllers';
import { ProductController } from '@products/infrastructure/http/controllers/product/product.controller';
import { ProductAttributeController } from '@products/infrastructure/http/controllers/product-attribute/product-attribute.controller';
import { ProductFamilyController } from '@products/infrastructure/http/controllers/product-family/product-family.controller';
import { ProductFolderController } from '@products/infrastructure/http/controllers/product-folder/product-folder.controller';
import { TemporaryProductController } from '@products/infrastructure/http/controllers/temporary-product/temporary-product.controller';
import { TemporaryProductRegistrationController } from '@products/infrastructure/http/controllers/temporary-product-registration/temporary-product-registration.controller';
import { Controllers as ShiftSchedulingControllers } from '@shift-scheduling/infrastructure/http/controllers';
import { ShiftCalendarController } from '@shift-scheduling/infrastructure/http/controllers/shift-calendar/shift-calendar.controller';
import { ShiftProgramController } from '@shift-scheduling/infrastructure/http/controllers/shift-program/shift-program.controller';

type ControllerClass = abstract new (...args: never[]) => unknown;

interface GuardedRoute {
  readonly name: string;
  readonly roles: readonly Role[] | undefined;
}

// Every route behind `JwtAuthGuard`, with the roles it is restricted to —
// the handler's own `@Roles()` over its controller's, as `RolesGuard` reads
// them.
function guardedRoutes(
  controllers: readonly ControllerClass[],
): GuardedRoute[] {
  return controllers.flatMap((controller) => {
    const prototype = controller.prototype as Record<string, unknown>;
    return Object.getOwnPropertyNames(prototype)
      .filter((method) => method !== 'constructor')
      .map((method) => prototype[method])
      .filter((handler): handler is (...args: unknown[]) => unknown => {
        if (typeof handler !== 'function') return false;
        const guards = [
          ...((Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[]) ??
            []),
          ...((Reflect.getMetadata(GUARDS_METADATA, handler) as unknown[]) ??
            []),
        ];
        return guards.includes(JwtAuthGuard);
      })
      .map((handler) => ({
        name: `${controller.name}.${handler.name}`,
        roles: (Reflect.getMetadata(ROLES_KEY, handler) ??
          Reflect.getMetadata(ROLES_KEY, controller)) as Role[] | undefined,
      }));
  });
}

// The roles the BOM, product, standard-BOM and audit sections were built
// for. The maintenance roles (issue #69) reach none of them; the factory
// manager (issue #130) reaches both sides.
const SECTION_ROLES = new Set([
  Role.SystemAdmin,
  Role.Management,
  Role.QcInspector,
  Role.Reporter,
  Role.FactoryManager,
]);

const OUTSIDE_MAINTENANCE = [
  ...IdentityControllers,
  ...ProductsControllers,
  ...ManufacturingInstructionsControllers,
  ...BomsControllers,
  ...AuditLoggingControllers,
  ...ShiftSchedulingControllers,
] as ControllerClass[];

// Production QC (issue #119) lives in `maintenance` beside the equipment it
// hangs off, but is worked by the production roles: management, the QC
// inspector and the system admin — never the maintenance roles.
const QC_CONTROLLERS = [
  QcActivityController,
  QcEquipmentController,
  QcInspectionController,
  QcExecutionController,
] as ControllerClass[];

const PM_CONTROLLERS = (MaintenanceControllers as ControllerClass[]).filter(
  (controller) => !QC_CONTROLLERS.includes(controller),
);

// The caller's own session: answered for whoever is signed in, whatever
// their role (src/modules/identity/CLAUDE.md).
const OPEN_TO_EVERY_SIGNED_IN_USER = [`${UserController.name}.me`];

// Reading the shift calendar is every role's: the time filter needs it, and the
// timetable is operational, non-personal data.
const SHIFT_CALENDAR_READS: readonly string[] = [
  'days',
  'current',
  'recentShifts',
].map((method) => `${ShiftCalendarController.name}.${method}`);

/** The finance routes the System Admin alone may take (finance area 4). */
const FINANCE_SYSTEM_ADMIN_ONLY: readonly string[] = [
  `${CustomerAccountController.name}.setOpeningCredit`,
  `${CustomerAccountController.name}.recordOpeningObligations`,
  `${CustomerAccountController.name}.undoOpeningObligation`,
];

describe('route roles', () => {
  it('restricts every signed-in route to named roles, but the caller’s own session', () => {
    const unrestricted = guardedRoutes(OUTSIDE_MAINTENANCE)
      .filter((route) => route.roles === undefined)
      .map((route) => route.name);

    expect(unrestricted).toEqual(OPEN_TO_EVERY_SIGNED_IN_USER);
  });

  it('opens no route outside maintenance but the shift calendar’s reads to the technical manager or the PM inspector', () => {
    const reachable = guardedRoutes(OUTSIDE_MAINTENANCE)
      .filter((route) => !SHIFT_CALENDAR_READS.includes(route.name))
      .filter((route) =>
        (route.roles ?? []).some((role) => !SECTION_ROLES.has(role)),
      )
      .map((route) => route.name);

    expect(reachable).toEqual([]);
  });

  it('restricts every maintenance route but production QC’s to the maintenance roles, the system admin always among them', () => {
    const routes = guardedRoutes(PM_CONTROLLERS);
    const maintenanceRoles = new Set([
      Role.SystemAdmin,
      Role.TechnicalManager,
      Role.PmInspector,
      Role.FactoryManager,
    ]);

    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect([route.name, route.roles]).toEqual([
        route.name,
        expect.arrayContaining([Role.SystemAdmin]),
      ]);
      expect(
        (route.roles ?? []).filter((role) => !maintenanceRoles.has(role)),
      ).toEqual([]);
    }
  });

  it('restricts every production QC route to management, the factory manager, the QC inspector and the system admin, the system admin always among them', () => {
    const routes = guardedRoutes(QC_CONTROLLERS);
    const qcRoles = new Set([
      Role.SystemAdmin,
      Role.Management,
      Role.QcInspector,
      Role.FactoryManager,
    ]);

    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect([route.name, route.roles]).toEqual([
        route.name,
        expect.arrayContaining([Role.SystemAdmin]),
      ]);
      expect((route.roles ?? []).filter((role) => !qcRoles.has(role))).toEqual(
        [],
      );
    }
  });

  // Issue #132: the QC inspector records one activity or several at once;
  // every other QC equipment route is the managers'.
  it('opens recording QC activities, one or several at once, to the QC inspector', () => {
    const routes = guardedRoutes([QcEquipmentController])
      .filter((route) => (route.roles ?? []).includes(Role.QcInspector))
      .map((route) => route.name);

    expect(routes).toEqual([
      `${QcEquipmentController.name}.record`,
      `${QcEquipmentController.name}.recordSeveral`,
    ]);
  });

  // Issue #101: every production role reads orders; only Management and the
  // System Admin write them. Issue #130: the QC inspector reads only the one
  // order the daily-BOM form looks up by number; the factory manager writes.
  it('opens the orders to every production role but the QC inspector, who only looks one up by number, their writes to Management, the factory manager and the system admin', () => {
    const roles = Object.fromEntries(
      guardedRoutes([OrderController]).map((route) => [
        route.name.replace(`${OrderController.name}.`, ''),
        route.roles,
      ]),
    );
    const readers = PRODUCTION_ROLES.filter(
      (role) => role !== Role.QcInspector,
    );
    const writers = [Role.Management, Role.SystemAdmin, Role.FactoryManager];

    expect(roles).toEqual({
      list: readers,
      getByNumber: [...PRODUCTION_ROLES],
      get: readers,
      define: writers,
      addMiCode: writers,
      update: writers,
      delete: writers,
    });
  });

  // Issue #149: a folder follows from the products below it; its code is all
  // anyone edits, and the System Admin alone.
  it('leaves a folder’s code to the system admin alone, the products’ writes open to Management and the factory manager too', () => {
    const roles = Object.fromEntries(
      guardedRoutes([ProductFolderController, ProductController]).map(
        (route) => [route.name, route.roles],
      ),
    );
    const productWriters = [
      Role.SystemAdmin,
      Role.Management,
      Role.FactoryManager,
    ];

    expect(roles).toEqual({
      [`${ProductFolderController.name}.list`]: [...PRODUCTION_ROLES],
      [`${ProductFolderController.name}.update`]: [Role.SystemAdmin],
      [`${ProductController.name}.register`]: productWriters,
      [`${ProductController.name}.update`]: productWriters,
      [`${ProductController.name}.classify`]: productWriters,
      [`${ProductController.name}.delete`]: productWriters,
      [`${ProductController.name}.list`]: [...PRODUCTION_ROLES],
    });
  });

  // Issue #149: read by whoever reads products, set up by the System Admin
  // and the factory manager.
  it('leaves the families and attributes to the system admin and the factory manager, readable to every production role', () => {
    const routes = guardedRoutes([
      ProductAttributeController,
      ProductFamilyController,
    ]);
    const reads = routes.filter((route) => route.name.endsWith('.list'));
    const writes = routes.filter((route) => !route.name.endsWith('.list'));

    expect(reads.map((route) => route.roles)).toEqual([
      [...PRODUCTION_ROLES],
      [...PRODUCTION_ROLES],
    ]);
    expect(writes).toHaveLength(12);
    for (const route of writes) {
      expect([route.name, route.roles]).toEqual([
        route.name,
        [Role.SystemAdmin, Role.FactoryManager],
      ]);
    }
  });

  // Issue #152: registered by whoever writes products, while the System Admin
  // alone lets them.
  it('leaves the switch of temporary products to the system admin alone, readable to every production role, their registration to the products’ writers', () => {
    const routes = guardedRoutes(
      ProductsControllers.filter((controller: ControllerClass) =>
        (
          [
            TemporaryProductController,
            TemporaryProductRegistrationController,
          ] as ControllerClass[]
        ).includes(controller),
      ),
    );

    expect(
      Object.fromEntries(routes.map((route) => [route.name, route.roles])),
    ).toEqual({
      [`${TemporaryProductRegistrationController.name}.get`]: [
        ...PRODUCTION_ROLES,
      ],
      [`${TemporaryProductRegistrationController.name}.set`]: [
        Role.SystemAdmin,
      ],
      [`${TemporaryProductController.name}.register`]: [
        Role.SystemAdmin,
        Role.Management,
        Role.FactoryManager,
      ],
    });
  });

  it('leaves completing the activities’ missing specialties to the system admin alone', () => {
    const routes = guardedRoutes([MaintenanceActivityController]).filter(
      (route) =>
        [
          `${MaintenanceActivityController.name}.withoutSpecialty`,
          `${MaintenanceActivityController.name}.completeMissingSpecialties`,
        ].includes(route.name),
    );

    expect(routes.map((route) => route.roles)).toEqual([
      [Role.SystemAdmin],
      [Role.SystemAdmin],
    ]);
  });

  // Issue #130: the factory manager does everything Management, the
  // technical manager, both inspectors and the reporter do, and reads the
  // audit log — never a System-Admin-only power, never the users.
  it('opens to the factory manager every route another non-admin role reaches, the audit log’s reads, the product classification and the shift programs — nothing else', () => {
    const everyRoute = guardedRoutes([
      ...OUTSIDE_MAINTENANCE,
      ...(MaintenanceControllers as ControllerClass[]),
    ]);
    const otherNonAdminRoles = new Set([
      Role.Management,
      Role.TechnicalManager,
      Role.PmInspector,
      Role.QcInspector,
      Role.Reporter,
    ]);
    const auditLogReads = ['list', 'filterOptions', 'changes'].map(
      (method) => `${AuditLogController.name}.${method}`,
    );

    // Issue #149: what products are classified by is theirs to set up.
    const classificationRoutes = new Set(
      guardedRoutes([ProductAttributeController, ProductFamilyController]).map(
        (route) => route.name,
      ),
    );

    const shiftRoutes = new Set(
      guardedRoutes(ShiftSchedulingControllers).map((route) => route.name),
    );

    const reachedByFactoryManager = everyRoute
      .filter((route) => (route.roles ?? []).includes(Role.FactoryManager))
      .map((route) => route.name);
    const expected = everyRoute
      .filter(
        (route) =>
          (route.roles ?? []).some((role) => otherNonAdminRoles.has(role)) ||
          auditLogReads.includes(route.name) ||
          classificationRoutes.has(route.name) ||
          shiftRoutes.has(route.name),
      )
      .map((route) => route.name);

    expect(reachedByFactoryManager).toEqual(expected);
    expect(reachedByFactoryManager).toEqual(
      expect.arrayContaining(auditLogReads),
    );
  });

  it('keeps the users and every System-Admin-only route from the factory manager', () => {
    const routes = guardedRoutes([
      ...OUTSIDE_MAINTENANCE,
      ...(MaintenanceControllers as ControllerClass[]),
    ]).filter(
      (route) =>
        (route.name.startsWith(`${UserController.name}.`) &&
          !OPEN_TO_EVERY_SIGNED_IN_USER.includes(route.name)) ||
        (route.roles?.length === 1 && route.roles[0] === Role.SystemAdmin),
    );

    expect(routes.length).toBeGreaterThan(0);
    expect(
      routes
        .filter((route) => (route.roles ?? []).includes(Role.FactoryManager))
        .map((route) => route.name),
    ).toEqual([]);
  });

  // Issue #130: the QC inspector loses the «گزارشات» folder — the standard
  // BOMs' report and export, and the daily-BOM dashboard — but keeps the
  // standard-BOM list the daily-BOM form reads compositions from, and every
  // daily-BOM route.
  // ADR 0011: the MIs are read by every production role — the QC inspector
  // reads an MI's composition on the daily-BOM form — and written by the
  // roles that write products and standard BOMs.
  it('opens the MIs to every production role, their writes and their dependents to Management, the factory manager and the system admin', () => {
    const roles = Object.fromEntries(
      guardedRoutes([ManufacturingInstructionController]).map((route) => [
        route.name.replace(`${ManufacturingInstructionController.name}.`, ''),
        route.roles,
      ]),
    );
    const writers = [Role.SystemAdmin, Role.Management, Role.FactoryManager];

    expect(roles).toEqual({
      list: [...PRODUCTION_ROLES],
      get: [...PRODUCTION_ROLES],
      // Issue #147: what a correction would touch, previewed by its writers.
      dependents: writers,
      register: writers,
      update: writers,
      delete: writers,
    });
  });

  it('keeps the standard-BOM report and export and the daily-BOM dashboard from the QC inspector', () => {
    const routes = guardedRoutes([
      BomDashboardController,
      StandardBomController,
    ])
      .filter((route) => (route.roles ?? []).includes(Role.QcInspector))
      .map((route) => route.name);

    expect(routes).toEqual([`${StandardBomController.name}.list`]);
  });

  it('opens every daily-BOM route but reviewing to the QC inspector', () => {
    const routes = guardedRoutes([BomController])
      .filter((route) => !(route.roles ?? []).includes(Role.QcInspector))
      .map((route) => route.name);

    expect(routes).toEqual([
      `${BomController.name}.approve`,
      `${BomController.name}.reject`,
    ]);
  });

  it('opens the shift calendar’s reads to every role, the shift programs and correcting a day to the system admin and the factory manager alone', () => {
    const routes = guardedRoutes(ShiftSchedulingControllers);
    const planners = [Role.SystemAdmin, Role.FactoryManager];

    expect(
      Object.fromEntries(routes.map((route) => [route.name, route.roles])),
    ).toEqual(
      Object.fromEntries([
        ...['list', 'define', 'edit', 'cancel'].map((method) => [
          `${ShiftProgramController.name}.${method}`,
          planners,
        ]),
        [`${ShiftCalendarController.name}.correct`, planners],
        ...SHIFT_CALENDAR_READS.map((name) => [name, Object.values(Role)]),
      ]),
    );
  });

  // ADR 0012: finance is the system admin's and the two sales roles', who
  // reach nothing else — no route outside finance names a sales role.
  it('restricts every finance route but the receipt triage to the system admin and the two sales roles', () => {
    const routes = guardedRoutes(
      (FinanceControllers as ControllerClass[]).filter(
        (controller) => controller !== ReceiptTriageController,
      ),
    ).filter((route) => !FINANCE_SYSTEM_ADMIN_ONLY.includes(route.name));

    expect(routes.length).toBeGreaterThan(0);
    for (const route of routes) {
      expect([route.name, route.roles]).toEqual([route.name, FINANCE_ROLES]);
    }
  });

  // What a receipt is for is the treasurer's to decide, never sales'.
  it('opens the receipt triage to the system admin and the treasurer alone', () => {
    expect(guardedRoutes([ReceiptTriageController])).toEqual(
      ['list', 'history', 'allocateToSales', 'setAside'].map((method) => ({
        name: `${ReceiptTriageController.name}.${method}`,
        roles: RECEIPT_TRIAGE_ROLES,
      })),
    );
  });

  // What a customer brings from before finance's start is the System Admin's
  // alone: its opening credit (design R8), and recording or undoing what it owed.
  it('lets only the system admin set a customer’s opening credit, and record or undo its opening obligations', () => {
    const routes = guardedRoutes(FinanceControllers).filter((route) =>
      FINANCE_SYSTEM_ADMIN_ONLY.includes(route.name),
    );

    expect(routes.map((route) => [route.name, route.roles])).toEqual(
      FINANCE_SYSTEM_ADMIN_ONLY.map((name) => [name, [Role.SystemAdmin]]),
    );
  });

  it('opens no route outside finance but the shift calendar’s reads to a role of finance', () => {
    const financeOnly = new Set([
      Role.SalesAccountant,
      Role.SalesManager,
      Role.Treasurer,
    ]);

    const reachable = guardedRoutes([
      ...OUTSIDE_MAINTENANCE,
      ...(MaintenanceControllers as ControllerClass[]),
    ])
      .filter((route) => !SHIFT_CALENDAR_READS.includes(route.name))
      .filter((route) =>
        (route.roles ?? []).some((role) => financeOnly.has(role)),
      )
      .map((route) => route.name);

    expect(reachable).toEqual([]);
  });

  // Which sections are on is asked by whoever is signed in, before the
  // client knows what to show — like identity's `me`.
  it('opens which sections are on to every signed-in user', () => {
    expect(guardedRoutes([FeaturesController])).toEqual([
      { name: `${FeaturesController.name}.features`, roles: undefined },
    ]);
  });
});
