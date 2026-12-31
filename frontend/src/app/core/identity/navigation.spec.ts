import { describe, expect, it } from 'vitest';

import { Role } from '../../api/model';
import { AppFeatures, NO_FEATURES } from '../features/features-gateway';
import {
  breadcrumbFor,
  canReach,
  containsPath,
  isSwitchedOff,
  NavigationCategory,
  NavigationEntry,
  NAVIGATION,
  navigationFor,
  pagesIn,
  ShortcutGroup,
  shortcutsFor,
} from './navigation';

/** The tree as `label` / `label > child` lines, so an assertion reads like the menu itself. */
function outline(entries: readonly NavigationEntry[], depth = 0): string[] {
  return entries.flatMap((entry) => [
    `${'-'.repeat(depth)}${entry.label}`,
    ...(entry.kind === 'category' ? outline(entry.children, depth + 1) : []),
  ]);
}

function category(entries: readonly NavigationEntry[], id: string): NavigationCategory {
  const found = entries.find(
    (entry): entry is NavigationCategory => entry.kind === 'category' && entry.id === id,
  );
  if (found === undefined) {
    throw new Error(`no category ${id}`);
  }
  return found;
}

/** The groups as `group: shortcut` lines, in the order home renders them. */
function shortcutLines(groups: readonly ShortcutGroup[]): string[] {
  return groups.flatMap((group) =>
    group.shortcuts.map((shortcut) => `${group.label}: ${shortcut.label}`),
  );
}

/** Every startup-toggled section on, as `GET /api/features` answers where finance is enabled. */
const FINANCE_ON: AppFeatures = { finance: true };

const EVERY_PATH = [
  '',
  'orders',
  'boms',
  'standard-boms',
  'qc-equipment',
  'qc-inspection',
  'boms/dashboard',
  'qc-executions',
  'manufacturing-instructions',
  'products',
  'product-classification',
  'components',
  'materials',
  'equipment',
  'maintenance-activities',
  'qc-activities',
  'pm-dashboard',
  'pm-plans',
  'pm-schedule/daily',
  'pm-schedule/overview',
  'finance/sales-plan',
  'finance/follow-ups',
  'finance/proformas',
  'finance/invoices',
  'finance/customer-accounts',
  'finance/cheques',
  'finance/receipt-triage',
  'audit-log',
  'shift-programs',
  'users',
];

/** Finance's pages, which exist for no one while finance is off. */
const FINANCE_PAGES = [
  'finance/sales-plan',
  'finance/follow-ups',
  'finance/proformas',
  'finance/invoices',
  'finance/customer-accounts',
  'finance/cheques',
];
/** The treasurer's own (and the System Admin's): sales never reaches it. */
const TRIAGE_PAGE = 'finance/receipt-triage';
const SWITCHED_PAGES = [...FINANCE_PAGES, TRIAGE_PAGE];

/**
 * Who reached each page before the menu was regrouped by module, `[finance on, finance off]`, as
 * role names in `Role`'s order. Generated from the tree as it then was: regrouping moves pages, never
 * access. Edit a row only when a rule about who reaches a page changes.
 */
const PINNED_ACCESS: Readonly<Record<string, readonly [on: string, off: string]>> = {
  '': [
    'system_admin management qc_inspector reporter technical_manager pm_inspector factory_manager sales_accountant sales_manager treasurer',
    'system_admin management qc_inspector reporter technical_manager pm_inspector factory_manager sales_accountant sales_manager treasurer',
  ],
  orders: [
    'system_admin management reporter factory_manager',
    'system_admin management reporter factory_manager',
  ],
  boms: [
    'system_admin management qc_inspector reporter factory_manager',
    'system_admin management qc_inspector reporter factory_manager',
  ],
  'standard-boms': [
    'system_admin management reporter factory_manager',
    'system_admin management reporter factory_manager',
  ],
  'qc-equipment': [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  'qc-equipment/1': [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  'qc-inspection': [
    'system_admin management qc_inspector factory_manager',
    'system_admin management qc_inspector factory_manager',
  ],
  'boms/dashboard': [
    'system_admin management reporter factory_manager',
    'system_admin management reporter factory_manager',
  ],
  'qc-executions': [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  'pm-plans': [
    'system_admin technical_manager factory_manager',
    'system_admin technical_manager factory_manager',
  ],
  'pm-plans/1': [
    'system_admin technical_manager factory_manager',
    'system_admin technical_manager factory_manager',
  ],
  'pm-schedule/daily': [
    'system_admin technical_manager pm_inspector factory_manager',
    'system_admin technical_manager pm_inspector factory_manager',
  ],
  'pm-schedule/overview': [
    'system_admin technical_manager pm_inspector factory_manager',
    'system_admin technical_manager pm_inspector factory_manager',
  ],
  'pm-dashboard': [
    'system_admin technical_manager factory_manager',
    'system_admin technical_manager factory_manager',
  ],
  'finance/sales-plan': ['system_admin sales_accountant sales_manager', ''],
  'finance/follow-ups': ['system_admin sales_accountant sales_manager', ''],
  'finance/proformas': ['system_admin sales_accountant sales_manager', ''],
  'finance/proformas/1': ['system_admin sales_accountant sales_manager', ''],
  'finance/invoices': ['system_admin sales_accountant sales_manager', ''],
  'finance/invoices/1': ['system_admin sales_accountant sales_manager', ''],
  'finance/customer-accounts': ['system_admin sales_accountant sales_manager', ''],
  'finance/customer-accounts/1': ['system_admin sales_accountant sales_manager', ''],
  'finance/cheques': ['system_admin sales_accountant sales_manager', ''],
  'finance/receipt-triage': ['system_admin treasurer', ''],
  'manufacturing-instructions': [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  products: ['system_admin management factory_manager', 'system_admin management factory_manager'],
  'products/1': [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  'product-classification': ['system_admin factory_manager', 'system_admin factory_manager'],
  'product-classification/families/1': [
    'system_admin factory_manager',
    'system_admin factory_manager',
  ],
  components: [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  materials: ['system_admin management factory_manager', 'system_admin management factory_manager'],
  equipment: [
    'system_admin technical_manager factory_manager',
    'system_admin technical_manager factory_manager',
  ],
  'maintenance-activities': [
    'system_admin technical_manager factory_manager',
    'system_admin technical_manager factory_manager',
  ],
  'qc-activities': [
    'system_admin management factory_manager',
    'system_admin management factory_manager',
  ],
  'audit-log': ['system_admin factory_manager', 'system_admin factory_manager'],
  'shift-programs': ['system_admin factory_manager', 'system_admin factory_manager'],
  users: ['system_admin', 'system_admin'],
};

/** The agreed menu (module-based main menu design): each folder, then its pages in order. */
const MODULE_MENU: readonly (readonly string[])[] = [
  ['برنامه ریزی', 'سفارشات'],
  ['مهندسی محصول', 'روش تولید (MI)', 'آنالیز های استاندارد'],
  ['کنترل مصرف مواد', 'آنالیز های روزانه', 'داشبورد روزانه'],
  ['کنترل کیفیت حین تولید', 'پرونده QC تجهیزات', 'بازرسی حین تولید', 'پایش بازرسی حین تولید'],
  [
    'نگهداری پیشگیرانه (PM)',
    'پرونده فنی تجهیزات',
    'برنامه روزانه PM',
    'برنامه PM',
    'داشبورد مدیریتی فنی',
  ],
  [
    'فروش',
    'پیگیری‌ها',
    'پیش‌فاکتورها',
    'فاکتورهای بدون پیش‌فاکتور',
    'حساب‌های مشتریان',
    'چک‌های دریافتی',
  ],
  ['خزانه', 'دریافت پرداخت'],
  ['مالی', 'تراز فروش'],
  [
    'اطلاعات پایه',
    'مواد اولیه',
    'تجهیزات / دستگاه',
    'محصولات',
    'اجزا',
    'فعالیت های PM',
    'فعالیت‌های QC',
    'طبقه‌بندی محصولات',
  ],
  ['مدیریت سیستم', 'کاربران', 'رویداد های سیستم', 'برنامه شیفت'],
];

/** The folders that exist only while finance is on. */
const FINANCE_FOLDERS = ['فروش', 'خزانه', 'مالی'];

/** Each top-level folder as its label followed by the labels right under it. */
function folders(entries: readonly NavigationEntry[]): string[][] {
  return entries.map((entry) => [
    entry.label,
    ...(entry.kind === 'category' ? entry.children.map((child) => child.label) : []),
  ]);
}

/** Every route path the tree declares: home, each page, and each `within` pattern with an id in it. */
function everyPath(entries: readonly NavigationEntry[]): string[] {
  const under = (entry: NavigationEntry): string[] =>
    entry.kind === 'page'
      ? [entry.path, ...(entry.within ?? []).map((pattern) => pattern.replace(/:[^/]+/g, '1'))]
      : entry.children.flatMap(under);
  return ['', ...entries.flatMap(under)];
}

describe('navigation', () => {
  // Without this a page added to the tree would have no row below, and nothing would notice.
  it('pins the access of every page the tree declares', () => {
    expect(Object.keys(PINNED_ACCESS).sort()).toEqual(everyPath(NAVIGATION).sort());
  });

  it('keeps every role’s reach to every page unchanged', () => {
    const reaching = (path: string, features: AppFeatures) =>
      Object.values(Role)
        .filter((role) => canReach(path, role, features))
        .join(' ');

    const now = Object.fromEntries(
      Object.keys(PINNED_ACCESS).map((path) => [
        path,
        [reaching(path, FINANCE_ON), reaching(path, NO_FEATURES)],
      ]),
    );

    expect(now).toEqual(PINNED_ACCESS);
  });

  // Issue #78: whatever categories come and go, «مدیریت سیستم» closes the menu and «اطلاعات پایه»
  // comes right before it.
  describe('top-level order', () => {
    const topLevelIds = (entries: readonly NavigationEntry[]): string[] =>
      entries.flatMap((entry) => (entry.kind === 'category' ? [entry.id] : []));

    it('ends the menu with master data, then system administration', () => {
      expect(topLevelIds(NAVIGATION).slice(-2)).toEqual(['master-data', 'system-administration']);
    });

    for (const role of Object.values(Role)) {
      it(`keeps system administration last and master data after every other category for ${role}`, () => {
        const closing = ['master-data', 'system-administration'];
        const ids = topLevelIds(navigationFor(role, FINANCE_ON));

        expect(ids).toEqual([
          ...ids.filter((id) => !closing.includes(id)),
          ...closing.filter((id) => ids.includes(id)),
        ]);
      });
    }
  });

  describe('breadcrumbFor', () => {
    const labels = (path: string): string[] =>
      breadcrumbFor(NAVIGATION, path).map((crumb) => crumb.label);

    // MI design (issue #167's naming): «روش تولید (MI)» sits directly above «آنالیز های استاندارد».
    it('puts the MIs in product engineering, directly above the standard BOMs', () => {
      expect(labels('manufacturing-instructions')).toEqual([
        'صفحهٔ اصلی',
        'مهندسی محصول',
        'روش تولید (MI)',
      ]);
    });

    it('leads from home through the folder down to a page, for the toolbar', () => {
      expect(labels('products')).toEqual(['صفحهٔ اصلی', 'اطلاعات پایه', 'محصولات']);
      expect(labels('boms/dashboard')).toEqual(['صفحهٔ اصلی', 'کنترل مصرف مواد', 'داشبورد روزانه']);
    });

    // Home no longer has a level per category, so a category has nowhere to link to.
    it('links home only — categories and the page itself are plain text', () => {
      expect(breadcrumbFor(NAVIGATION, 'boms/dashboard')).toEqual([
        { label: 'صفحهٔ اصلی', linksHome: true },
        { label: 'کنترل مصرف مواد', linksHome: false },
        { label: 'داشبورد روزانه', linksHome: false },
      ]);
    });

    // A page opened from another stands in that page's place, in its folder.
    it.each([
      ['pm-plans/7', 'نگهداری پیشگیرانه (PM)', 'پرونده فنی تجهیزات'],
      ['qc-equipment/3', 'کنترل کیفیت حین تولید', 'پرونده QC تجهیزات'],
      ['finance/proformas/P-1', 'فروش', 'پیش‌فاکتورها'],
    ])('leads %s through «%s» to the page it is opened from', (path, folder, page) => {
      expect(
        breadcrumbFor(navigationFor(Role.system_admin, FINANCE_ON), path).map(
          (crumb) => crumb.label,
        ),
      ).toEqual(['صفحهٔ اصلی', folder, page]);
    });

    it('has no trail on home itself', () => {
      expect(labels('')).toEqual([]);
    });

    it('has no trail for a path no page declares', () => {
      expect(labels('no-such-page')).toEqual([]);
    });

    it('has no trail for a path deeper than a folder', () => {
      expect(labels('pm-plans/e1/extra')).toEqual([]);
    });
  });

  it('offers a System Admin the ten module folders, one level deep, in menu order', () => {
    expect(folders(navigationFor(Role.system_admin, FINANCE_ON))).toEqual(MODULE_MENU);
    expect(outline(navigationFor(Role.system_admin, FINANCE_ON)).join()).not.toContain('--');
  });

  it('drops «فروش», «خزانه» and «مالی» while finance is off, for the System Admin too', () => {
    const menu = folders(navigationFor(Role.system_admin, NO_FEATURES));

    expect(menu).toEqual(MODULE_MENU.filter(([folder]) => !FINANCE_FOLDERS.includes(folder)));
    expect(menu.slice(-2).map(([folder]) => folder)).toEqual(['اطلاعات پایه', 'مدیریت سیستم']);
  });

  it('withholds the system administration category from Management', () => {
    expect(folders(navigationFor(Role.management))).toEqual([
      ['برنامه ریزی', 'سفارشات'],
      ['مهندسی محصول', 'روش تولید (MI)', 'آنالیز های استاندارد'],
      ['کنترل مصرف مواد', 'آنالیز های روزانه', 'داشبورد روزانه'],
      ['کنترل کیفیت حین تولید', 'پرونده QC تجهیزات', 'بازرسی حین تولید', 'پایش بازرسی حین تولید'],
      ['اطلاعات پایه', 'مواد اولیه', 'محصولات', 'اجزا', 'فعالیت‌های QC'],
    ]);
  });

  // A category is only worth offering if something inside it can be opened. Issue #130: the QC
  // Inspector keeps the daily BOMs and the in-production inspection, and nothing else.
  it('hides every category with no reachable page from a QC Inspector', () => {
    expect(folders(navigationFor(Role.qc_inspector))).toEqual([
      ['کنترل مصرف مواد', 'آنالیز های روزانه'],
      ['کنترل کیفیت حین تولید', 'بازرسی حین تولید'],
    ]);
  });

  // Issue #130: the Factory Manager reaches every page but the users.
  it('offers a Factory Manager the whole tree but the users', () => {
    expect(outline(navigationFor(Role.factory_manager))).toEqual(
      outline(navigationFor(Role.system_admin)).filter((line) => line !== '-کاربران'),
    );
  });

  // The two maintenance roles reach nothing outside maintenance: the BOM pages' API refuses them.
  it('offers a Technical Manager the preventive maintenance and its master data', () => {
    expect(folders(navigationFor(Role.technical_manager))).toEqual([
      [
        'نگهداری پیشگیرانه (PM)',
        'پرونده فنی تجهیزات',
        'برنامه روزانه PM',
        'برنامه PM',
        'داشبورد مدیریتی فنی',
      ],
      ['اطلاعات پایه', 'تجهیزات / دستگاه', 'فعالیت های PM'],
    ]);
  });

  it('offers a PM Inspector only the daily list and the overview', () => {
    expect(folders(navigationFor(Role.pm_inspector))).toEqual([
      ['نگهداری پیشگیرانه (PM)', 'برنامه روزانه PM', 'برنامه PM'],
    ]);
  });

  // Issue #101: every production role reads the orders; the maintenance roles see no planning.
  it('offers a Reporter the planning category with its orders', () => {
    expect(outline(navigationFor(Role.reporter)).slice(0, 2)).toEqual(['برنامه ریزی', '-سفارشات']);
  });

  it('leads from home through «برنامه ریزی» to the orders', () => {
    expect(breadcrumbFor(NAVIGATION, 'orders').map((crumb) => crumb.label)).toEqual([
      'صفحهٔ اصلی',
      'برنامه ریزی',
      'سفارشات',
    ]);
  });

  it('leads from home through «نگهداری پیشگیرانه (PM)» to the daily PM list', () => {
    expect(breadcrumbFor(NAVIGATION, 'pm-schedule/daily').map((crumb) => crumb.label)).toEqual([
      'صفحهٔ اصلی',
      'نگهداری پیشگیرانه (PM)',
      'برنامه روزانه PM',
    ]);
  });

  it('offers a Reporter the orders, both BOM lists and the daily dashboard', () => {
    expect(folders(navigationFor(Role.reporter))).toEqual([
      ['برنامه ریزی', 'سفارشات'],
      ['مهندسی محصول', 'آنالیز های استاندارد'],
      ['کنترل مصرف مواد', 'آنالیز های روزانه', 'داشبورد روزانه'],
    ]);
  });

  it('offers an anonymous visitor nothing', () => {
    expect(navigationFor(null)).toEqual([]);
  });

  // Finance area 0 (ADR 0012): the two sales roles reach nothing outside the finance pages.
  it.each([Role.sales_accountant, Role.sales_manager])(
    'offers a %s only «فروش» and «مالی», while finance is on',
    (role) => {
      expect(folders(navigationFor(role, FINANCE_ON))).toEqual(
        MODULE_MENU.filter(([folder]) => folder === 'فروش' || folder === 'مالی'),
      );
    },
  );

  // A startup toggle, not a role rule: while it is off the folders exist for no one.
  it.each(Object.values(Role))('offers %s no finance folder while finance is off', (role) => {
    for (const menu of [navigationFor(role, NO_FEATURES), navigationFor(role)]) {
      expect(folders(menu).filter(([folder]) => FINANCE_FOLDERS.includes(folder))).toEqual([]);
    }
  });

  it('offers the treasurer only «خزانه › دریافت پرداخت» while finance is on', () => {
    expect(folders(navigationFor(Role.treasurer, FINANCE_ON))).toEqual([
      ['خزانه', 'دریافت پرداخت'],
    ]);
  });

  it('lets exactly the System Admin and the treasurer reach the triage, while finance is on', () => {
    const reaching = (features: AppFeatures) =>
      Object.values(Role).filter((role) => canReach(TRIAGE_PAGE, role, features));

    expect(reaching(FINANCE_ON)).toEqual([Role.system_admin, Role.treasurer]);
    expect(reaching(NO_FEATURES)).toEqual([]);
  });

  it.each([
    ['فروش', [Role.system_admin, Role.sales_accountant, Role.sales_manager]],
    ['خزانه', [Role.system_admin, Role.treasurer]],
    ['مالی', [Role.system_admin, Role.sales_accountant, Role.sales_manager]],
  ])('offers «%s» to exactly its roles while finance is on', (folder, roles) => {
    expect(
      Object.values(Role).filter((role) =>
        outline(navigationFor(role, FINANCE_ON)).includes(folder),
      ),
    ).toEqual(roles);
  });

  it('leads from home through «فروش» to the pro-formas', () => {
    expect(
      breadcrumbFor(navigationFor(Role.sales_accountant, FINANCE_ON), 'finance/proformas').map(
        (crumb) => crumb.label,
      ),
    ).toEqual(['صفحهٔ اصلی', 'فروش', 'پیش‌فاکتورها']);
  });

  // Finance area 4: the customer accounts, and one customer's account standing in for the list.
  it('leads a customer’s account through «فروش» to the customer accounts', () => {
    expect(
      breadcrumbFor(
        navigationFor(Role.sales_accountant, FINANCE_ON),
        'finance/customer-accounts/02%2F1%2F002',
      ).map((crumb) => crumb.label),
    ).toEqual(['صفحهٔ اصلی', 'فروش', 'حساب‌های مشتریان']);
  });

  // Finance area 3b: an invoice's page stands in for the list of invoices without a pro-forma.
  it('leads an invoice’s page through «فروش» to the invoices without a pro-forma', () => {
    expect(
      breadcrumbFor(
        navigationFor(Role.sales_accountant, FINANCE_ON),
        'finance/invoices/inv-10800',
      ).map((crumb) => crumb.label),
    ).toEqual(['صفحهٔ اصلی', 'فروش', 'فاکتورهای بدون پیش‌فاکتور']);
  });

  it.each([
    'finance/sales-plan',
    'finance/follow-ups',
    'finance/cheques',
    'finance/invoices/:reference',
    'finance/invoices/inv-10800',
    'finance/proformas/:reference',
    'finance/proformas/20-1405090801',
    'finance/customer-accounts/:detailCode',
    'finance/customer-accounts/02%2F1%2F002',
  ])('lets exactly the finance staff reach a finance page while finance is on (%s)', (path) => {
    expect(Object.values(Role).filter((role) => canReach(path, role, FINANCE_ON))).toEqual([
      Role.system_admin,
      Role.sales_accountant,
      Role.sales_manager,
    ]);
    expect(Object.values(Role).filter((role) => canReach(path, role))).toEqual([]);
  });

  // No folder is nested today, but the tree still allows it.
  it('lists a nested page under its categories, and leads the breadcrumb through them', () => {
    const [first, second] = pagesIn(category(NAVIGATION, 'master-data'));
    const nested: NavigationCategory = {
      kind: 'category',
      id: 'outer',
      label: 'outer',
      children: [{ kind: 'category', id: 'inner', label: 'inner', children: [first] }, second],
    };

    expect(pagesIn(nested)).toEqual([first, second]);
    expect(containsPath(nested, first.path)).toBe(true);
    expect(breadcrumbFor([nested], first.path).map((crumb) => crumb.label)).toEqual([
      'صفحهٔ اصلی',
      'outer',
      'inner',
      first.label,
    ]);
  });

  it("counts a family's page as held by the classification, last in the master data", () => {
    const masterData = category(NAVIGATION, 'master-data');

    expect(masterData.children.at(-1)?.label).toBe('طبقه‌بندی محصولات');
    expect(containsPath(masterData, 'product-classification/families/f1')).toBe(true);
    expect(breadcrumbFor(NAVIGATION, 'product-classification').at(-1)?.label).toBe(
      'طبقه‌بندی محصولات',
    );
  });

  it("counts a product's page as held by the products, under their rule (issue #151)", () => {
    expect(containsPath(category(NAVIGATION, 'master-data'), 'products/p1')).toBe(true);
    expect(breadcrumbFor(NAVIGATION, 'products/p1').at(-1)?.label).toBe('محصولات');
    expect(canReach('products/p1', Role.factory_manager)).toBe(true);
    expect(canReach('products/p1', Role.reporter)).toBe(false);
  });

  it('counts an equipment folder as held by the category its board is in', () => {
    expect(containsPath(category(NAVIGATION, 'preventive-maintenance'), 'pm-plans/e1')).toBe(true);
    expect(containsPath(category(NAVIGATION, 'master-data'), 'pm-plans/e1')).toBe(false);
  });

  it('tells whether a category holds a path', () => {
    const materialConsumption = category(navigationFor(Role.system_admin), 'material-consumption');

    expect(containsPath(materialConsumption, 'boms/dashboard')).toBe(true);
    expect(containsPath(materialConsumption, 'users')).toBe(false);
  });

  // Issue #79: each role's frequent tasks, as approved in `role-based-home-page.feature`.
  describe('shortcutsFor', () => {
    const expected: Record<Role, readonly string[]> = {
      [Role.qc_inspector]: [
        'کنترل مصرف مواد: ثبت آنالیز روزانه جدید',
        'کنترل مصرف مواد: آنالیز های روزانه',
        'کنترل کیفیت حین تولید: اسکن QR تجهیز',
        'کنترل کیفیت حین تولید: بازرسی حین تولید',
      ],
      // Issue #130.
      [Role.factory_manager]: [
        'برنامه ریزی: سفارشات',
        'مهندسی محصول: آنالیز های استاندارد',
        'کنترل مصرف مواد: داشبورد روزانه',
        'کنترل کیفیت حین تولید: بازرسی حین تولید',
        'نگهداری پیشگیرانه (PM): وضعیت تعمیرات و نگهداری',
        'نگهداری پیشگیرانه (PM): داشبورد مدیریتی فنی',
        'مدیریت سیستم: رویداد های سیستم',
      ],
      [Role.management]: [
        'مهندسی محصول: آنالیز های استاندارد',
        'کنترل مصرف مواد: داشبورد روزانه',
        'کنترل مصرف مواد: آنالیز های روزانه',
        'اطلاعات پایه: محصولات',
      ],
      [Role.reporter]: ['مهندسی محصول: آنالیز های استاندارد'],
      // Issue #161: the scan leads, since a PM is recorded only after one.
      [Role.pm_inspector]: [
        'نگهداری پیشگیرانه (PM): اسکن QR تجهیز',
        'نگهداری پیشگیرانه (PM): برنامه روزانه PM',
      ],
      [Role.technical_manager]: [
        'نگهداری پیشگیرانه (PM): برنامه روزانه PM',
        'نگهداری پیشگیرانه (PM): وضعیت تعمیرات و نگهداری',
        'نگهداری پیشگیرانه (PM): برنامه PM تجهیزات',
        'نگهداری پیشگیرانه (PM): داشبورد مدیریتی فنی',
      ],
      // Groups follow the menu's order, not the table's: «مدیریت سیستم» is last here as it is there.
      [Role.system_admin]: [
        'مهندسی محصول: آنالیز های استاندارد',
        'کنترل مصرف مواد: داشبورد روزانه',
        'نگهداری پیشگیرانه (PM): وضعیت تعمیرات و نگهداری',
        'فروش: پیش‌فاکتورها',
        'مدیریت سیستم: رویداد های سیستم',
      ],
      // Finance area 0.
      [Role.sales_accountant]: ['فروش: پیش‌فاکتورها'],
      [Role.sales_manager]: ['فروش: پیش‌فاکتورها'],
      [Role.treasurer]: ['خزانه: دریافت پرداخت'],
    };

    for (const role of Object.values(Role)) {
      it(`offers ${role} exactly its approved shortcuts, grouped in menu order`, () => {
        expect(shortcutLines(shortcutsFor(role, FINANCE_ON))).toEqual(expected[role]);
      });

      it(`offers ${role} no finance shortcut while finance is off`, () => {
        expect(shortcutLines(shortcutsFor(role))).toEqual(
          expected[role].filter((line) => !FINANCE_FOLDERS.includes(line.split(':')[0])),
        );
      });
    }

    it('names each group by its top-level category, with no group left empty', () => {
      const groups = shortcutsFor(Role.management);

      expect(groups.map((group) => [group.id, group.label])).toEqual([
        ['product-engineering', 'مهندسی محصول'],
        ['material-consumption', 'کنترل مصرف مواد'],
        ['master-data', 'اطلاعات پایه'],
      ]);
      expect(groups.every((group) => group.shortcuts.length > 0)).toBe(true);
    });

    it('starts a registration through the daily BOMs page’s own query parameter', () => {
      expect(shortcutsFor(Role.qc_inspector)[0].shortcuts[0]).toEqual({
        path: 'boms',
        label: 'ثبت آنالیز روزانه جدید',
        queryParams: { register: 'true' },
        creates: true,
        primary: true,
      });
    });

    // Issue #130: «اسکن QR تجهیز» opens the in-production inspection with its scanner started — see
    // `QcInspectionPage`'s `scan` input.
    it('starts the QR scan through the inspection page’s own query parameter', () => {
      expect(shortcutsFor(Role.qc_inspector)[1].shortcuts[0]).toEqual({
        path: 'qc-inspection',
        label: 'اسکن QR تجهیز',
        queryParams: { scan: 'true' },
        creates: false,
        primary: true,
      });
    });

    // Issue #161: the PM Inspector's «اسکن QR تجهیز» opens the daily PM list with its scanner
    // started — see `DailyPmSchedulePage`'s `scan` input.
    it('starts the PM equipment scan through the daily PM list’s own query parameter', () => {
      expect(shortcutsFor(Role.pm_inspector)[0].shortcuts[0]).toEqual({
        path: 'pm-schedule/daily',
        label: 'اسکن QR تجهیز',
        queryParams: { scan: 'true' },
        creates: false,
        primary: true,
      });
    });

    it('links an ordinary shortcut to its page with no query parameters', () => {
      expect(shortcutsFor(Role.reporter)[0].shortcuts[0]).toEqual({
        path: 'standard-boms',
        label: 'آنالیز های استاندارد',
        queryParams: null,
        creates: false,
        primary: false,
      });
    });

    // The approved wording, not the menu's: the menu was renamed after the scenarios were agreed.
    it('keeps the menu’s own labels for the two pages whose shortcuts are worded differently', () => {
      expect(outline(navigationFor(Role.technical_manager))).toContain('-برنامه PM');
      expect(outline(navigationFor(Role.technical_manager))).toContain('-پرونده فنی تجهیزات');
    });

    it('never offers a shortcut to a page the role cannot reach', () => {
      for (const features of [NO_FEATURES, FINANCE_ON]) {
        for (const role of Object.values(Role)) {
          const paths = shortcutsFor(role, features).flatMap((group) =>
            group.shortcuts.map((s) => s.path),
          );
          expect(paths.every((path) => canReach(path, role, features))).toBe(true);
        }
      }
    });

    it('offers an anonymous visitor nothing', () => {
      expect(shortcutsFor(null)).toEqual([]);
    });
  });

  describe('canReach — the per-page rules, unchanged by the tree', () => {
    const expected: Record<Role, readonly string[]> = {
      [Role.system_admin]: EVERY_PATH,
      [Role.technical_manager]: [
        '',
        'equipment',
        'maintenance-activities',
        'pm-dashboard',
        'pm-plans',
        'pm-schedule/daily',
        'pm-schedule/overview',
      ],
      [Role.pm_inspector]: ['', 'pm-schedule/daily', 'pm-schedule/overview'],
      [Role.management]: [
        '',
        'orders',
        'boms',
        'standard-boms',
        'qc-equipment',
        'qc-inspection',
        'boms/dashboard',
        'qc-executions',
        'manufacturing-instructions',
        'products',
        'components',
        'materials',
        'qc-activities',
      ],
      // Issue #130: no orders, no standard BOMs, no dashboards.
      [Role.qc_inspector]: ['', 'boms', 'qc-inspection'],
      // Issue #130: every page but the users — and finance, which is no factory role's.
      [Role.factory_manager]: EVERY_PATH.filter(
        (path) => path !== 'users' && !SWITCHED_PAGES.includes(path),
      ),
      [Role.reporter]: ['', 'orders', 'boms', 'standard-boms', 'boms/dashboard'],
      // Finance area 0: the sales roles reach nothing outside the finance pages.
      [Role.sales_accountant]: ['', ...FINANCE_PAGES],
      [Role.sales_manager]: ['', ...FINANCE_PAGES],
      // Nothing of sales' finance pages, nor of anything else.
      [Role.treasurer]: ['', TRIAGE_PAGE],
    };

    for (const role of Object.values(Role)) {
      it(`lets ${role} reach exactly its pages while finance is on`, () => {
        expect(EVERY_PATH.filter((path) => canReach(path, role, FINANCE_ON))).toEqual(
          expected[role],
        );
      });

      it(`lets ${role} reach no finance page while finance is off`, () => {
        expect(EVERY_PATH.filter((path) => canReach(path, role))).toEqual(
          expected[role].filter((path) => !SWITCHED_PAGES.includes(path)),
        );
      });
    }

    it('lets the System Admin and the Factory Manager alone reach the shift programs', () => {
      expect(
        new Set(Object.values(Role).filter((role) => canReach('shift-programs', role, FINANCE_ON))),
      ).toEqual(new Set([Role.system_admin, Role.factory_manager]));
    });

    // The folder route follows its board's rule: as declared in the route table, and as visited.
    it.each(['pm-plans/:equipmentId', 'pm-plans/e1'])(
      'lets exactly the roles reaching the board reach an equipment folder (%s)',
      (path) => {
        expect(Object.values(Role).filter((role) => canReach(path, role))).toEqual(
          Object.values(Role).filter((role) => canReach('pm-plans', role)),
        );
      },
    );

    // Issue #119: an equipment's QC folder follows the QC shelf's rule.
    it.each(['qc-equipment/:equipmentId', 'qc-equipment/e1'])(
      'lets exactly the roles reaching the QC shelf reach an equipment QC folder (%s)',
      (path) => {
        expect(new Set(Object.values(Role).filter((role) => canReach(path, role)))).toEqual(
          new Set([Role.system_admin, Role.management, Role.factory_manager]),
        );
      },
    );

    it('denies a path deeper than a folder, or a folder with no id', () => {
      expect(canReach('pm-plans/e1/extra', Role.system_admin)).toBe(false);
      expect(canReach('pm-plans/', Role.system_admin)).toBe(false);
    });

    it('denies a path no page declares, whatever the role', () => {
      expect(canReach('no-such-page', Role.system_admin)).toBe(false);
    });

    // A category is not a page: it has no route, so its id must never pass for a path.
    it('denies a category id used as a path', () => {
      expect(canReach('material-consumption', Role.system_admin)).toBe(false);
    });

    // An anonymous visitor has no role: `authGuard` sends them to log in before this is consulted,
    // but nothing may fall open in the window before it does.
    it('denies every page when there is no role', () => {
      expect(EVERY_PATH.some((path) => canReach(path, null, FINANCE_ON))).toBe(false);
    });
  });

  describe('switchedOff', () => {
    it('names a page of a section that is off', () => {
      expect(isSwitchedOff('finance/proformas', NO_FEATURES)).toBe(true);
    });

    it('names a pro-forma’s page while finance is off', () => {
      expect(isSwitchedOff('finance/proformas/20-1405090801', NO_FEATURES)).toBe(true);
    });

    it('leaves a page of a section that is on', () => {
      expect(isSwitchedOff('finance/proformas', FINANCE_ON)).toBe(false);
    });

    it('never names a page that belongs to no section, nor a path no page declares', () => {
      expect(isSwitchedOff('orders', NO_FEATURES)).toBe(false);
      expect(isSwitchedOff('', NO_FEATURES)).toBe(false);
      expect(isSwitchedOff('no-such-page', NO_FEATURES)).toBe(false);
    });
  });
});
