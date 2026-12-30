import { Role } from '../../api/model';
import { AppFeatures, Feature, NO_FEATURES } from '../features/features-gateway';
import { canManageBoms } from './permissions';

/** A routed page: one link in the menu, and one row of the access rules. */
export interface NavigationPage {
  readonly kind: 'page';
  /** The route path, exactly as `app.routes.ts` declares it. `''` is home. */
  readonly path: string;
  readonly label: string;
  readonly roles: readonly Role[];
  /**
   * Route paths of the pages opened from this one (`pm-plans/:equipmentId`), which have no menu
   * entry of their own: they follow this page's rule, and stand in its place in the drawer and the
   * breadcrumb. A `:param` segment matches any one non-empty segment.
   */
  readonly within?: readonly string[];
  /**
   * The startup-toggled section this page belongs to (`GET /api/features`), if any. While that
   * section is off the page exists for no role — not in the drawer, not on home, and its route
   * sends a bookmark home (`guardedRoute`).
   */
  readonly feature?: Feature;
}

/**
 * A heading that groups other entries. It has no route and no roles of its own: who sees it follows
 * entirely from who may reach something inside it.
 */
export interface NavigationCategory {
  readonly kind: 'category';
  /** Stable and unique across the whole tree — the drawer's DOM ids and home's group ids use it. */
  readonly id: string;
  readonly label: string;
  readonly children: readonly NavigationEntry[];
}

export type NavigationEntry = NavigationPage | NavigationCategory;

/**
 * The roles of the BOM side of the product — the four it was built for, and the Factory Manager
 * (issue #130). Not "every role": the two maintenance roles reach nothing outside maintenance, and
 * the API refuses them every BOM, product, material and component read too.
 */
const EVERYONE = [
  Role.system_admin,
  Role.management,
  Role.qc_inspector,
  Role.reporter,
  Role.factory_manager,
] as const;
/**
 * Who oversees production — the orders, the standard BOMs and the reports: every BOM-side role but
 * the QC Inspector, who works the floor and keeps only the daily BOMs and the in-production
 * inspection (issue #130). The API's `PRODUCTION_OVERSIGHT_ROLES`.
 */
const OVERSEERS = EVERYONE.filter((role) => role !== Role.qc_inspector);
/** The API's `@Roles(SystemAdmin, Management, FactoryManager)` and `QC_MANAGER_ROLES`. */
const MANAGERS = [Role.system_admin, Role.management, Role.factory_manager] as const;
const ADMINS = [Role.system_admin] as const;
/** Who defines product families and attributes (issue #149) — the API's write roles on both. */
const PRODUCT_CLASSIFIERS = [Role.system_admin, Role.factory_manager] as const;
/** Who reads the audit log — the System Admin, and the Factory Manager since issue #130. */
const AUDITORS = [Role.system_admin, Role.factory_manager] as const;
/** Who reads and changes the factory's shifts — the API's `SHIFT_PLANNER_ROLES`. */
const SHIFT_PLANNERS = [Role.system_admin, Role.factory_manager] as const;
/** Who keeps the equipment, the activity catalog and the PM plans — the API's
 * `MAINTENANCE_PLANNER_ROLES`. */
const TECHNICAL_MANAGERS = [
  Role.system_admin,
  Role.technical_manager,
  Role.factory_manager,
] as const;
/** Who works the PM schedule and records what was done — the API's `PM_SCHEDULE_ROLES`. */
const PM_STAFF = [...TECHNICAL_MANAGERS, Role.pm_inspector] as const;
/** Who records production QC (issue #119) — the API's `QC_RECORDER_ROLES`. Keeping the QC catalog,
 * the assignments and reading the records is `MANAGERS`' (the API's `QC_MANAGER_ROLES`). */
const QC_RECORDERS = [...MANAGERS, Role.qc_inspector] as const;
/**
 * Who reaches sales' finance pages (ADR 0012) — the API's finance roles: the two sales roles, who reach
 * nothing outside them (like the maintenance roles outside maintenance), and the System Admin. No other
 * role, the Factory Manager and the treasurer included.
 */
const FINANCE_STAFF = [Role.system_admin, Role.sales_accountant, Role.sales_manager] as const;
/** Who decides which receipts are sales' (the API's `RECEIPT_TRIAGE_ROLES`). The treasurer reaches
 * nothing else, sales' finance pages included, and sales never reaches the triage. */
const RECEIPT_TRIAGERS = [Role.system_admin, Role.treasurer] as const;
/** Every signed-in role, whatever it may reach. */
const ANY_ROLE = Object.values(Role);

const page = (
  path: string,
  label: string,
  roles: readonly Role[],
  within: readonly string[] = [],
  feature?: Feature,
): NavigationPage => ({
  kind: 'page',
  path,
  label,
  roles,
  within,
  ...(feature === undefined ? {} : { feature }),
});

const category = (
  id: string,
  label: string,
  children: readonly NavigationEntry[],
): NavigationCategory => ({ kind: 'category', id, label, children });

/**
 * Home sits outside the tree: the menu does not list it (the toolbar's brand links there instead),
 * and the home page offers the role's shortcuts into the tree (`shortcutsFor`). It is still a page
 * with a rule.
 */
const HOME = page('', 'صفحهٔ اصلی', ANY_ROLE);

/**
 * The operational categories — the work each role comes here to do. **A new top-level category goes
 * here**, never after `MASTER_DATA` or `SYSTEM_ADMINISTRATION`: see `NAVIGATION`.
 */
const WORK_AREAS: readonly NavigationCategory[] = [
  // Issue #101: an order is defined, with its MI codes, before any daily BOM is registered for it —
  // so planning leads the production side. A frontend grouping only; the API keeps orders in boms.
  // Labelled with a plain space, as the approved scenarios write it (issue #130).
  category('planning', 'برنامه ریزی', [page('orders', 'سفارشات', OVERSEERS)]),
  category('quality-control', 'کنترل کیفیت', [
    page('boms', 'آنالیز های روزانه', EVERYONE),
    page('standard-boms', 'آنالیز های استاندارد', OVERSEERS),
    // Production QC (issue #119): each equipment's QC folder is opened from its shelf, like «فنی»'s.
    page('qc-equipment', 'پرونده QC تجهیزات', MANAGERS, ['qc-equipment/:equipmentId']),
    page('qc-inspection', 'بازرسی حین تولید', QC_RECORDERS),
    category('reports', 'گزارشات', [
      // The Reporter — the one role excluded from every daily-BOM write — is exactly who it exists
      // for; the QC Inspector lost the whole folder (issue #130).
      page('boms/dashboard', 'داشبورد روزانه', OVERSEERS),
      page('qc-executions', 'پایش بازرسی حین تولید', MANAGERS),
    ]),
  ]),
  category('technical', 'فنی', [
    // Each equipment's folder (issue #92) is opened from the board, not from the menu.
    page('pm-plans', 'پرونده فنی تجهیزات', TECHNICAL_MANAGERS, ['pm-plans/:equipmentId']),
    page('pm-schedule/daily', 'برنامه روزانه PM', PM_STAFF),
    page('pm-schedule/overview', 'برنامه PM', PM_STAFF),
    // The area's own reports folder (issue #108), drawn like quality control's; its id differs
    // only because the drawer builds DOM ids from it.
    category('technical-reports', 'گزارشات', [
      // The technical manager's overview (issue #89).
      page('pm-dashboard', 'داشبورد مدیریتی فنی', TECHNICAL_MANAGERS),
    ]),
  ]),
  // Finance area 0 (ADR 0012): switched on and off at startup (`FINANCE_ENABLED`) as a whole.
  category('finance', 'مالی', [
    // Area 6: the overview the lists below it are followed up from, so it comes first.
    page('finance/sales-plan', 'تراز فروش', FINANCE_STAFF, [], 'finance'),
    // Area 8: everything somebody has to act on, wherever it is put right.
    page('finance/follow-ups', 'پیگیری‌ها', FINANCE_STAFF, [], 'finance'),
    // Area 1: a pro-forma's page, opened from its number on the list, follows the list's rule.
    page(
      'finance/proformas',
      'پیش‌فاکتورها',
      FINANCE_STAFF,
      ['finance/proformas/:reference'],
      'finance',
    ),
    // Area 3b: the sales invoices no pro-forma stands behind, each with terms of its own.
    page(
      'finance/invoices',
      'فاکتورهای بدون پیش‌فاکتور',
      FINANCE_STAFF,
      ['finance/invoices/:reference'],
      'finance',
    ),
    // Area 4: each customer's receipts, credit and settlements; an account's page (its detail code
    // one encoded segment) follows the list's rule.
    page(
      'finance/customer-accounts',
      'حساب‌های مشتریان',
      FINANCE_STAFF,
      ['finance/customer-accounts/:detailCode'],
      'finance',
    ),
    // Area 8: the cheques received, whoever's.
    page('finance/cheques', 'چک‌های دریافتی', FINANCE_STAFF, [], 'finance'),
    page('finance/receipt-triage', 'دریافت پرداخت', RECEIPT_TRIAGERS, [], 'finance'),
  ]),
];

/** «اطلاعات پایه» — always second-to-last in the menu (issue #78). */
const MASTER_DATA = category('master-data', 'اطلاعات پایه', [
  // The MIs (MI design): directly above the products they are recipes of. The API lets every
  // production role read them; the page is the writers', like the products'.
  page('manufacturing-instructions', 'روش تولید (MI)', MANAGERS),
  page('products', 'محصولات', MANAGERS, ['products/:id']),
  // Families, attributes and allowed values (issue #149): what the products are registered by.
  page('product-classification', 'طبقه‌بندی محصولات', PRODUCT_CLASSIFIERS, [
    'product-classification/families/:id',
  ]),
  page('components', 'اجزا', MANAGERS),
  page('materials', 'مواد اولیه', MANAGERS),
  page('equipment', 'تجهیزات / دستگاه', TECHNICAL_MANAGERS),
  page('maintenance-activities', 'فعالیت های PM', TECHNICAL_MANAGERS),
  page('qc-activities', 'فعالیت‌های QC', MANAGERS),
]);

/** «مدیریت سیستم» — always last in the menu (issue #78). */
const SYSTEM_ADMINISTRATION = category('system-administration', 'مدیریت سیستم', [
  page('audit-log', 'رویداد های سیستم', AUDITORS),
  page('shift-programs', 'برنامه شیفت', SHIFT_PLANNERS),
  page('users', 'کاربران', ADMINS),
]);

/**
 * Every page the app navigates to, grouped the way the drawer presents them, in the order it renders
 * them — and the order of the home page's shortcut groups.
 *
 * **The top-level order is a rule, not a list** (issue #78): the work areas first, then «اطلاعات
 * پایه», then «مدیریت سیستم» last — for every role, whichever categories it sees, and for any
 * category added later, which belongs in `WORK_AREAS`.
 *
 * **This is the single source of truth for who may reach what.** The drawer reads it to decide
 * what to offer, `app.routes.ts` reads it (through `canReach`) to decide what to render, and the
 * home page's shortcuts (`shortcutsFor`) are filtered and grouped by it — so none of the three can
 * drift from the other two.
 * Roles live on the pages only; a category is visible exactly when one of its pages is.
 *
 * `/login` is deliberately absent: it is the one page with no session, and the shell renders no
 * drawer there.
 *
 * **This is not a security boundary.** It ships in the bundle and anyone can read it — the same
 * caveat `auth-guard.ts` carries. The API's `RolesGuard` is what actually enforces access; this
 * only keeps the UI from advertising a page the API would refuse.
 */
export const NAVIGATION: readonly NavigationEntry[] = [
  ...WORK_AREAS,
  MASTER_DATA,
  SYSTEM_ADMINISTRATION,
];

/** Every page in these entries, depth first — i.e. in the order the menu renders them. */
function flatten(entries: readonly NavigationEntry[]): readonly NavigationPage[] {
  return entries.flatMap((entry) => (entry.kind === 'page' ? [entry] : flatten(entry.children)));
}

/** Every page that carries a rule, home included. */
const PAGES: readonly NavigationPage[] = [HOME, ...flatten(NAVIGATION)];

/** Whether a page is offered to this role while these sections are on. */
function offers(page: NavigationPage, role: Role | null, features: AppFeatures): boolean {
  return (
    role !== null &&
    page.roles.includes(role) &&
    (page.feature === undefined || features[page.feature])
  );
}

/**
 * The tree as this role sees it while these sections are on: pages it cannot reach are removed,
 * and so is any category left with nothing in it. `null` means anonymous, who sees nothing. A
 * page of a section that is off is removed for every role.
 */
export function navigationFor(
  role: Role | null,
  features: AppFeatures = NO_FEATURES,
): readonly NavigationEntry[] {
  return prune(NAVIGATION, role, features);
}

function prune(
  entries: readonly NavigationEntry[],
  role: Role | null,
  features: AppFeatures,
): readonly NavigationEntry[] {
  return entries.flatMap((entry): NavigationEntry[] => {
    if (entry.kind === 'page') {
      return offers(entry, role, features) ? [entry] : [];
    }
    const children = prune(entry.children, role, features);
    return children.length > 0 ? [{ ...entry, children }] : [];
  });
}

/** The pages under a category, at any depth, in menu order. */
export function pagesIn(category: NavigationCategory): readonly NavigationPage[] {
  return flatten(category.children);
}

/** Whether a route path (or a visited URL path) matches a pattern, `:param` matching one segment. */
function matchesPattern(pattern: string, path: string): boolean {
  const expected = pattern.split('/');
  const actual = path.split('/');
  return (
    expected.length === actual.length &&
    expected.every((segment, index) =>
      segment.startsWith(':') ? actual[index] !== '' : segment === actual[index],
    )
  );
}

/**
 * Whether this page is the one standing at `path`: its own path, or one of the pages opened from it
 * (`within`). `path` may be a route path as declared or a URL path as visited.
 */
export function standsAt(page: NavigationPage, path: string): boolean {
  return page.path === path || (page.within ?? []).some((pattern) => matchesPattern(pattern, path));
}

/** Whether a category holds the page at this path, at any depth. */
export function containsPath(category: NavigationCategory, path: string): boolean {
  return pagesIn(category).some((candidate) => standsAt(candidate, path));
}

/**
 * The entries from the top-level category down to the page at this path — empty when no page here
 * has the path (home sits outside the tree, so it has none).
 */
export function trailTo(
  entries: readonly NavigationEntry[],
  path: string,
): readonly NavigationEntry[] {
  for (const entry of entries) {
    if (entry.kind === 'page') {
      if (standsAt(entry, path)) {
        return [entry];
      }
      continue;
    }
    const below = trailTo(entry.children, path);
    if (below.length > 0) {
      return [entry, ...below];
    }
  }
  return [];
}

/**
 * One step of the toolbar's breadcrumb. Only home is a link: a category has no page of its own to
 * open (the drawer is where its pages are), and the last step is where the visitor stands.
 */
export interface Crumb {
  readonly label: string;
  readonly linksHome: boolean;
}

/**
 * The toolbar's breadcrumb: home, then the categories down to the page at `path`. Empty on home
 * itself and for a path no page here declares.
 */
export function breadcrumbFor(entries: readonly NavigationEntry[], path: string): readonly Crumb[] {
  const trail = trailTo(entries, path);
  if (trail.length === 0) {
    return [];
  }
  return [
    { label: HOME.label, linksHome: true },
    ...trail.map((entry) => ({ label: entry.label, linksHome: false })),
  ];
}

/**
 * Whether this role may reach this path while these sections are on (every section off unless
 * told). An unknown path is denied — a path with no page here has no rule, and falling open would
 * make every future route public by omission.
 */
export function canReach(
  path: string,
  role: Role | null,
  features: AppFeatures = NO_FEATURES,
): boolean {
  const target = PAGES.find((candidate) => standsAt(candidate, path));

  return target !== undefined && offers(target, role, features);
}

/**
 * Whether the page at this path belongs to a section that is off — for every role alike, which is
 * why `guardedRoute` sends it home rather than rendering not-found. A path no page declares, or a
 * page of no section, never is.
 */
export function isSwitchedOff(path: string, features: AppFeatures): boolean {
  const feature = PAGES.find((candidate) => standsAt(candidate, path))?.feature;
  return feature !== undefined && !features[feature];
}

/** One shortcut on the home page: a page to open, worded for the task it starts. */
export interface Shortcut {
  /** The page's route path, exactly as `NAVIGATION` declares it. */
  readonly path: string;
  readonly label: string;
  /** What the link adds to the URL, or `null` for the page as it opens from the menu. */
  readonly queryParams: Readonly<Record<string, string>> | null;
  /** Whether it starts a new record rather than opening a page to read. */
  readonly creates: boolean;
  /**
   * Whether it is one of the role's primary operational actions (issue #131) — drawn in the action
   * colour, apart from the shortcuts that only open a page to read.
   */
  readonly primary: boolean;
}

/** The shortcuts of one top-level category, named and ordered as the menu has them. */
export interface ShortcutGroup {
  readonly id: string;
  readonly label: string;
  readonly shortcuts: readonly Shortcut[];
}

/** A row of `SHORTCUTS`: a page by path, plus whatever the shortcut does differently from the menu. */
interface ShortcutRule {
  readonly path: string;
  /** Overrides the page's menu label. */
  readonly label?: string;
  readonly queryParams?: Readonly<Record<string, string>>;
  readonly creates?: boolean;
  /** A primary operational action; a shortcut that `creates` is one already. */
  readonly primary?: boolean;
  /** An action rule the role must pass on top of reaching the page. */
  readonly allows?: (role: Role) => boolean;
}

const to = (path: string, rule: Omit<ShortcutRule, 'path'> = {}): ShortcutRule => ({
  path,
  ...rule,
});

/** Opens `/boms` with its registration dialog already open — see `BomsPage`'s `register` input. */
const REGISTER_DAILY_BOM = to('boms', {
  label: 'ثبت آنالیز روزانه جدید',
  queryParams: { register: 'true' },
  creates: true,
  allows: canManageBoms,
});

/** Opens `/qc-inspection` with its QR scan already started — see `QcInspectionPage`'s `scan` input
 * (issue #130). */
const SCAN_EQUIPMENT_QR = to('qc-inspection', {
  label: 'اسکن QR تجهیز',
  queryParams: { scan: 'true' },
  primary: true,
});

/** Opens `/pm-schedule/daily` with its QR scan already started — a PM is recorded only after
 * scanning its equipment (issue #161); see `DailyPmSchedulePage`'s `scan` input. */
const SCAN_PM_EQUIPMENT_QR = to('pm-schedule/daily', {
  label: 'اسکن QR تجهیز',
  queryParams: { scan: 'true' },
  primary: true,
});

/**
 * Each role's frequent tasks (issue #79), as approved in the role-based home page scenarios. **A new
 * role or shortcut is one entry here** — `Record<Role, …>` makes a new role fail the typecheck until
 * it has one. A shortcut names a page by path only: its group is that page's top-level category, and
 * it shows only while `canReach` agrees, so it can never advertise a page the menu withholds. Within
 * a group the shortcuts keep this order; the groups themselves follow the menu.
 *
 * Two labels differ from the menu on purpose — the stakeholder approved these names before the
 * menu entries were renamed: «وضعیت تعمیرات و نگهداری» (menu «برنامه PM») and «برنامه PM تجهیزات»
 * (menu «پرونده فنی تجهیزات»).
 */
const SHORTCUTS: Readonly<Record<Role, readonly ShortcutRule[]>> = {
  // Issue #131: the two operational actions lead, the pages to read follow.
  [Role.qc_inspector]: [REGISTER_DAILY_BOM, SCAN_EQUIPMENT_QR, to('boms'), to('qc-inspection')],
  [Role.management]: [to('boms/dashboard'), to('boms'), to('standard-boms'), to('products')],
  [Role.reporter]: [to('standard-boms')],
  // Issue #161: the scan leads — it is the only way to record a PM.
  [Role.pm_inspector]: [SCAN_PM_EQUIPMENT_QR, to('pm-schedule/daily')],
  [Role.technical_manager]: [
    to('pm-schedule/daily'),
    to('pm-schedule/overview', { label: 'وضعیت تعمیرات و نگهداری' }),
    to('pm-plans', { label: 'برنامه PM تجهیزات' }),
    to('pm-dashboard'),
  ],
  [Role.system_admin]: [
    to('audit-log'),
    to('boms/dashboard'),
    to('standard-boms'),
    to('pm-schedule/overview', { label: 'وضعیت تعمیرات و نگهداری' }),
    to('finance/proformas'),
  ],
  // Finance area 0 (ADR 0012): shown only while finance is on, like the System Admin's.
  [Role.sales_accountant]: [to('finance/proformas')],
  [Role.sales_manager]: [to('finance/proformas')],
  [Role.treasurer]: [to('finance/receipt-triage')],
  // Issue #130.
  [Role.factory_manager]: [
    to('orders'),
    to('boms/dashboard'),
    to('standard-boms'),
    to('qc-inspection'),
    to('pm-schedule/overview', { label: 'وضعیت تعمیرات و نگهداری' }),
    to('pm-dashboard'),
    to('audit-log'),
  ],
};

/**
 * The home page's shortcuts for this role, grouped under the top-level categories that hold their
 * pages, in menu order. A group with nothing in it is left out; `null` (anonymous) gets nothing.
 */
export function shortcutsFor(
  role: Role | null,
  features: AppFeatures = NO_FEATURES,
): readonly ShortcutGroup[] {
  if (role === null) {
    return [];
  }
  const offered = SHORTCUTS[role].filter(
    (rule) => canReach(rule.path, role, features) && (rule.allows?.(role) ?? true),
  );
  return NAVIGATION.flatMap((top): ShortcutGroup[] => {
    if (top.kind !== 'category') {
      return [];
    }
    const shortcuts = offered
      .filter((rule) => containsPath(top, rule.path))
      .map((rule) => toShortcut(rule));
    return shortcuts.length > 0 ? [{ id: top.id, label: top.label, shortcuts }] : [];
  });
}

function toShortcut(rule: ShortcutRule): Shortcut {
  const target = PAGES.find((candidate) => candidate.path === rule.path);
  return {
    path: rule.path,
    label: rule.label ?? target?.label ?? rule.path,
    queryParams: rule.queryParams ?? null,
    creates: rule.creates ?? false,
    primary: rule.primary ?? rule.creates ?? false,
  };
}
