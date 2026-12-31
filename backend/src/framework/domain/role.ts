// The roles the system recognises. Shared across every feature module —
// RBAC (`@Roles()` / `RolesGuard`) lives in `framework/infrastructure/http/`
// precisely so no module has to duplicate this enum or import another
// module's copy of it.
export enum Role {
  SystemAdmin = 'system_admin',
  Management = 'management',
  QcInspector = 'qc_inspector',
  Reporter = 'reporter',
  // Maintenance (CMMS, issue #69) only: neither reaches any other section, past
  // the shift calendar's reads, which are every role's.
  TechnicalManager = 'technical_manager',
  PmInspector = 'pm_inspector',
  // Issue #130: everything Management, the technical manager, both
  // inspectors and the reporter do, plus reading the audit log and setting the
  // shift programs — never managing users, never a System-Admin-only power,
  // never one of the System Admin's dependency exceptions.
  FactoryManager = 'factory_manager',
  // Finance (ADR 0012) only: «حسابدار فروش» and «مدیر فروش» reach the finance
  // module and nothing else but the shift calendar's reads, which are every
  // role's; the system admin reaches finance too.
  SalesAccountant = 'sales_accountant',
  SalesManager = 'sales_manager',
  // «خزانه‌دار»: reaches finance's receipt triage only, and nothing else in
  // finance or outside it but the shift calendar's reads, which are every
  // role's.
  Treasurer = 'treasurer',
}

/**
 * Who reaches the production sections — materials, components, products,
 * standard and daily BOMs, their reports and the dashboard: the roles those
 * sections were built for, and the factory manager. The maintenance roles
 * reach none of them (issue #69). A read open to "anyone signed in" names
 * this list rather than relying on `JwtAuthGuard` alone, so a new role
 * reaches nothing by default.
 */
export const PRODUCTION_ROLES: readonly Role[] = [
  Role.SystemAdmin,
  Role.Management,
  Role.QcInspector,
  Role.Reporter,
  Role.FactoryManager,
];

/**
 * Who oversees production — the orders list and an order by id, the
 * standard-BOM report and its export, the daily-BOM dashboard: every
 * production role but the QC inspector, who works the floor and keeps only
 * what registering and editing daily BOMs needs (issue #130).
 */
export const PRODUCTION_OVERSIGHT_ROLES: readonly Role[] =
  PRODUCTION_ROLES.filter((role) => role !== Role.QcInspector);

/**
 * Who reaches the sales side of finance (ADR 0012): the system admin and the
 * two sales roles, who reach nothing else but the shift calendar's reads, which
 * are every role's. Not the treasurer, whose part is `RECEIPT_TRIAGE_ROLES`.
 */
export const FINANCE_ROLES: readonly Role[] = [
  Role.SystemAdmin,
  Role.SalesAccountant,
  Role.SalesManager,
];

/**
 * Who sees and sets the factory's shift programs («برنامه شیفت»), and corrects
 * its days.
 */
export const SHIFT_PLANNER_ROLES: readonly Role[] = [
  Role.SystemAdmin,
  Role.FactoryManager,
];

/**
 * Who reads the shift calendar those programs make: every role, so one added
 * later too. The time filters need it, and the timetable is operational,
 * non-personal data. The one thing the maintenance and finance roles share with
 * other sections.
 */
export const SHIFT_CALENDAR_READER_ROLES: readonly Role[] = Object.values(Role);

/** Who decides what each customer receipt is for («دریافت پرداخت»): the system admin and the treasurer. */
export const RECEIPT_TRIAGE_ROLES: readonly Role[] = [
  Role.SystemAdmin,
  Role.Treasurer,
];
