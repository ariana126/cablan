import { Routes } from '@angular/router';

import { guardedRoute, notFoundRoute } from './core/identity/guarded-route';

/**
 * Every route is lazy, and every route carries a `title`. The title is not decoration: Angular's
 * default `TitleStrategy` writes it to `document.title`, which is what the shell's live region
 * announces after a navigation.
 *
 * **Without a live session, every URL redirects to `/login`** — an existing page, a withheld one
 * and a path that matches nothing alike, so an outsider cannot learn which pages exist. A missing
 * token, an expired one and one the API rejects all count as no session. That is `authGuard`, on
 * every `guardedRoute` and on the `notFoundRoute()` catch-all.
 *
 * With a live session, every authenticated route goes through `guardedRoute`, which renders the
 * not-found page in place — same URL, same title — for a role that may not reach it, exactly as the
 * catch-all does for a path that does not exist. Which roles those are is decided in
 * `core/identity/navigation.ts`, not here, and a path with no page in that tree is reachable by
 * nobody. `/login` is the one page outside that scheme, since it is the page you see before you
 * have a role at all.
 */
export const routes: Routes = [
  {
    path: 'login',
    title: 'ورود · کابلان',
    loadComponent: () => import('./features/login/login-page').then((m) => m.LoginPage),
  },
  guardedRoute({
    path: '',
    title: 'صفحهٔ اصلی · کابلان',
    load: () => import('./features/home/home-page').then((m) => m.HomePage),
  }),
  guardedRoute({
    path: 'users',
    title: 'مدیریت کاربران · کابلان',
    load: () => import('./features/users/users-page').then((m) => m.UsersPage),
  }),
  guardedRoute({
    path: 'orders',
    title: 'سفارشات · کابلان',
    load: () => import('./features/orders/orders-page').then((m) => m.OrdersPage),
  }),
  guardedRoute({
    path: 'materials',
    title: 'مدیریت مواد اولیه · کابلان',
    load: () => import('./features/materials/materials-page').then((m) => m.MaterialsPage),
  }),
  guardedRoute({
    path: 'components',
    title: 'مدیریت اجزا · کابلان',
    load: () => import('./features/components/components-page').then((m) => m.ComponentsPage),
  }),
  guardedRoute({
    path: 'manufacturing-instructions',
    title: 'روش تولید (MI) · کابلان',
    load: () =>
      import('./features/manufacturing-instructions/manufacturing-instructions-page').then(
        (m) => m.ManufacturingInstructionsPage,
      ),
  }),
  guardedRoute({
    path: 'products',
    title: 'مدیریت محصولات · کابلان',
    load: () => import('./features/products/products-page').then((m) => m.ProductsPage),
  }),
  // One product in full, opened from its row. `navigation.ts` lists it `within` the page above.
  guardedRoute({
    path: 'products/:id',
    title: 'پرونده محصول · کابلان',
    load: () =>
      import('./features/products/product-profile-page').then((m) => m.ProductProfilePage),
  }),
  guardedRoute({
    path: 'product-classification',
    title: 'طبقه‌بندی محصولات · کابلان',
    load: () =>
      import('./features/product-classification/product-classification-page').then(
        (m) => m.ProductClassificationPage,
      ),
  }),
  guardedRoute({
    path: 'product-classification/families/:id',
    title: 'خانواده محصول · کابلان',
    load: () =>
      import('./features/product-classification/product-family-page').then(
        (m) => m.ProductFamilyPage,
      ),
  }),
  guardedRoute({
    path: 'standard-boms',
    title: 'آنالیز های استاندارد · کابلان',
    load: () =>
      import('./features/standard-boms/standard-boms-page').then((m) => m.StandardBomsPage),
  }),
  guardedRoute({
    path: 'boms',
    title: 'آنالیز های روزانه · کابلان',
    load: () => import('./features/boms/boms-page').then((m) => m.BomsPage),
  }),
  guardedRoute({
    path: 'boms/dashboard',
    title: 'داشبورد روزانه · کابلان',
    load: () =>
      import('./features/bom-dashboard/bom-dashboard-page').then((m) => m.BomDashboardPage),
  }),
  guardedRoute({
    path: 'equipment',
    title: 'مدیریت تجهیزات / دستگاه · کابلان',
    load: () => import('./features/equipment/equipment-page').then((m) => m.EquipmentPage),
  }),
  guardedRoute({
    path: 'maintenance-activities',
    title: 'مدیریت فعالیت های PM · کابلان',
    load: () =>
      import('./features/maintenance-activities/maintenance-activities-page').then(
        (m) => m.MaintenanceActivitiesPage,
      ),
  }),
  // Production QC (issue #119).
  guardedRoute({
    path: 'qc-activities',
    title: 'فعالیت‌های QC · کابلان',
    load: () =>
      import('./features/qc-activities/qc-activities-page').then((m) => m.QcActivitiesPage),
  }),
  guardedRoute({
    path: 'qc-equipment',
    title: 'پرونده QC تجهیزات · کابلان',
    load: () => import('./features/qc-equipment/qc-equipment-page').then((m) => m.QcEquipmentPage),
  }),
  // One equipment's QC folder, opened from the shelf above — `within` it in `navigation.ts`.
  guardedRoute({
    path: 'qc-equipment/:equipmentId',
    title: 'پرونده QC تجهیز · کابلان',
    load: () =>
      import('./features/qc-equipment/qc-equipment-folder-page').then(
        (m) => m.QcEquipmentFolderPage,
      ),
  }),
  guardedRoute({
    path: 'qc-inspection',
    title: 'بازرسی حین تولید · کابلان',
    load: () =>
      import('./features/qc-inspection/qc-inspection-page').then((m) => m.QcInspectionPage),
  }),
  guardedRoute({
    path: 'qc-executions',
    title: 'پایش بازرسی حین تولید · کابلان',
    load: () =>
      import('./features/qc-executions/qc-executions-page').then((m) => m.QcExecutionsPage),
  }),
  guardedRoute({
    path: 'pm-dashboard',
    title: 'داشبورد مدیریتی فنی · کابلان',
    load: () => import('./features/pm-dashboard/pm-dashboard-page').then((m) => m.PmDashboardPage),
  }),
  guardedRoute({
    path: 'pm-plans',
    title: 'پرونده فنی تجهیزات · کابلان',
    load: () => import('./features/pm-plans/pm-plans-page').then((m) => m.PmPlansPage),
  }),
  // One equipment's folder, opened from the board above. `navigation.ts` lists it `within` that
  // page, so it follows the board's rule and keeps the board's place in the drawer and breadcrumb.
  guardedRoute({
    path: 'pm-plans/:equipmentId',
    title: 'پرونده فنی تجهیز · کابلان',
    load: () =>
      import('./features/pm-plans/equipment-folder-page').then((m) => m.EquipmentFolderPage),
  }),
  guardedRoute({
    path: 'pm-schedule/daily',
    title: 'برنامه روزانه PM · کابلان',
    load: () =>
      import('./features/pm-schedule/daily-pm-schedule-page').then((m) => m.DailyPmSchedulePage),
  }),
  guardedRoute({
    path: 'pm-schedule/overview',
    title: 'برنامه PM · کابلان',
    load: () => import('./features/pm-schedule/pm-overview-page').then((m) => m.PmOverviewPage),
  }),
  // Finance area 6: the sales cash plan, by Jalali month or day.
  guardedRoute({
    path: 'finance/sales-plan',
    title: 'تراز فروش · کابلان',
    load: () => import('./features/finance/sales-plan-page').then((m) => m.SalesPlanPage),
  }),
  // Finance area 8: everything to act on, by kind, and further down the received cheques.
  guardedRoute({
    path: 'finance/follow-ups',
    title: 'پیگیری‌ها · کابلان',
    load: () => import('./features/finance/follow-ups-page').then((m) => m.FollowUpsPage),
  }),
  // Finance area 0 (ADR 0012): while finance is off, a bookmark here lands home (`guardedRoute`).
  guardedRoute({
    path: 'finance/proformas',
    title: 'پیش‌فاکتورها · کابلان',
    load: () => import('./features/finance/proformas-page').then((m) => m.ProformasPage),
  }),
  // Finance area 1: one pro-forma, `:reference` bound as the page's input; the list's rule
  // (`within` in navigation.ts), so a bookmark lands home while finance is off.
  guardedRoute({
    path: 'finance/proformas/:reference',
    title: 'پیش‌فاکتور · کابلان',
    load: () => import('./features/finance/proforma-page').then((m) => m.ProformaPage),
  }),
  // Finance area 3b: the sales invoices without a pro-forma, and one of them by its reference.
  guardedRoute({
    path: 'finance/invoices',
    title: 'فاکتورهای بدون پیش‌فاکتور · کابلان',
    load: () => import('./features/finance/invoices-page').then((m) => m.InvoicesPage),
  }),
  guardedRoute({
    path: 'finance/invoices/:reference',
    title: 'فاکتور بدون پیش‌فاکتور · کابلان',
    load: () => import('./features/finance/invoice-page').then((m) => m.InvoicePage),
  }),
  // Finance area 4: the customer accounts, and one account by its detail code — which holds «/», so
  // a link encodes it into the one segment `:detailCode` binds as the page's input.
  guardedRoute({
    path: 'finance/customer-accounts',
    title: 'حساب‌های مشتریان · کابلان',
    load: () =>
      import('./features/finance/customer-accounts-page').then((m) => m.CustomerAccountsPage),
  }),
  guardedRoute({
    path: 'finance/customer-accounts/:detailCode',
    title: 'حساب مشتری · کابلان',
    load: () =>
      import('./features/finance/customer-account-page').then((m) => m.CustomerAccountPage),
  }),
  guardedRoute({
    path: 'finance/cheques',
    title: 'چک‌های دریافتی · کابلان',
    load: () => import('./features/finance/cheques-page').then((m) => m.ChequesPage),
  }),
  guardedRoute({
    path: 'finance/receipt-triage',
    title: 'دریافت پرداخت · کابلان',
    load: () => import('./features/finance/receipt-triage-page').then((m) => m.ReceiptTriagePage),
  }),
  guardedRoute({
    path: 'audit-log',
    title: 'رویداد های سیستم · کابلان',
    load: () => import('./features/audit-log/audit-log-page').then((m) => m.AuditLogPage),
  }),
  guardedRoute({
    path: 'shift-programs',
    title: 'برنامه شیفت · کابلان',
    load: () =>
      import('./features/shift-programs/shift-programs-page').then((m) => m.ShiftProgramsPage),
  }),
  notFoundRoute(),
];
