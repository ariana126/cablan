import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Role } from '../../api/model';
import { FeatureFlagsStore } from '../../core/features/feature-flags-store';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { SessionStore } from '../../core/identity/session-store';
import { HomePage } from './home-page';
import { fakeAccessToken } from '../../core/identity/testing/fake-access-token';

const PAGE_PATHS = [
  'orders',
  'boms',
  'qc-inspection',
  'pm-dashboard',
  'standard-boms',
  'boms/dashboard',
  'products',
  'audit-log',
  'pm-plans',
  'pm-schedule/daily',
  'pm-schedule/overview',
  'finance/proformas',
];

describe('HomePage', () => {
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: '', component: HomePage },
          ...PAGE_PATHS.map((path) => ({ path, children: [] })),
        ]),
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    TestBed.inject(SessionStore).store(fakeAccessToken());
  });

  afterEach(() => {
    httpMock.verify();
  });

  /** Opens home for a signed-in user of the given role. */
  async function openHomeAs(
    role: Role,
    features?: { finance: boolean },
  ): Promise<{ harness: RouterTestingHarness; page: HTMLElement }> {
    const pending = TestBed.inject(CurrentUserStore).load();
    httpMock
      .expectOne({ method: 'GET', url: '/api/users/me' })
      .flush({ id: '1', name: 'Sina Ghadrdan', username: 'sina.q', role });
    await pending;
    // As `guardedRoute` does before it renders home: the startup-toggled sections, read once.
    if (features !== undefined) {
      const loaded = TestBed.inject(FeatureFlagsStore).load();
      httpMock.expectOne({ method: 'GET', url: '/api/features' }).flush(features);
      await loaded;
    }

    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/', HomePage);
    await harness.fixture.whenStable();

    return { harness, page: harness.routeNativeElement as HTMLElement };
  }

  /** Every group section, as the region a screen reader names it: by the heading it points at. */
  function groups(page: HTMLElement): HTMLElement[] {
    return [...page.querySelectorAll<HTMLElement>('section[aria-labelledby]')];
  }

  function groupName(page: HTMLElement, section: HTMLElement): string | undefined {
    const id = section.getAttribute('aria-labelledby') ?? '';
    return page.querySelector(`[id="${id}"]`)?.textContent?.trim();
  }

  /** The shortcuts as `group: shortcut` lines — the pairs the acceptance scenarios compare. */
  function shortcutLines(page: HTMLElement): string[] {
    return groups(page).flatMap((section) =>
      [...section.querySelectorAll('a')].map(
        (link) => `${groupName(page, section)}: ${link.textContent?.trim()}`,
      ),
    );
  }

  function shortcut(page: HTMLElement, label: string): HTMLAnchorElement {
    const link = [...page.querySelectorAll<HTMLAnchorElement>('section a')].find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (link === undefined) {
      throw new Error(`no shortcut "${label}"`);
    }
    return link;
  }

  it('greets the signed-in user by name in its one level-one heading', async () => {
    const { page } = await openHomeAs(Role.system_admin);

    const headings = page.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent?.trim()).toBe('خوش آمدید، Sina Ghadrdan');
  });

  // Issue #130: the standards are gone from the QC Inspector's work; the inspection and its scan came.
  // Issue #131: the scan follows the registration, the two operational actions leading.
  it('offers a QC Inspector registration, the scan, the daily list and the inspection, under their two folders', async () => {
    const { page } = await openHomeAs(Role.qc_inspector);

    expect(shortcutLines(page)).toEqual([
      'کنترل مصرف مواد: ثبت آنالیز روزانه جدید',
      'کنترل مصرف مواد: آنالیز های روزانه',
      'کنترل کیفیت حین تولید: اسکن QR تجهیز',
      'کنترل کیفیت حین تولید: بازرسی حین تولید',
    ]);
  });

  // Issue #131: the two operational actions share the action colour; reading a page does not.
  it('draws a QC Inspector’s registration and scan as primary actions, apart from the rest', async () => {
    const { page } = await openHomeAs(Role.qc_inspector);

    const primary = (label: string) =>
      shortcut(page, label).classList.contains('shortcut--primary');
    expect(primary('ثبت آنالیز روزانه جدید')).toBe(true);
    expect(primary('اسکن QR تجهیز')).toBe(true);
    expect(primary('آنالیز های روزانه')).toBe(false);
    expect(primary('بازرسی حین تولید')).toBe(false);
  });

  it('offers a Factory Manager its shortcuts across six groups, planning first', async () => {
    const { page } = await openHomeAs(Role.factory_manager);

    expect(groups(page).map((section) => groupName(page, section))).toEqual([
      'برنامه ریزی',
      'مهندسی محصول',
      'کنترل مصرف مواد',
      'کنترل کیفیت حین تولید',
      'نگهداری پیشگیرانه (PM)',
      'مدیریت سیستم',
    ]);
    expect(shortcutLines(page)).toEqual([
      'برنامه ریزی: سفارشات',
      'مهندسی محصول: آنالیز های استاندارد',
      'کنترل مصرف مواد: داشبورد روزانه',
      'کنترل کیفیت حین تولید: بازرسی حین تولید',
      'نگهداری پیشگیرانه (PM): وضعیت تعمیرات و نگهداری',
      'نگهداری پیشگیرانه (PM): داشبورد مدیریتی فنی',
      'مدیریت سیستم: رویداد های سیستم',
    ]);
  });

  it('opens the in-production inspection with its scanner started from «اسکن QR تجهیز»', async () => {
    const { page } = await openHomeAs(Role.qc_inspector);

    expect(shortcut(page, 'اسکن QR تجهیز').getAttribute('href')).toBe('/qc-inspection?scan=true');
    expect(shortcut(page, 'بازرسی حین تولید').getAttribute('href')).toBe('/qc-inspection');
  });

  it('groups a System Admin’s shortcuts in menu order, one section per category', async () => {
    const { page } = await openHomeAs(Role.system_admin);

    expect(groups(page).map((section) => groupName(page, section))).toEqual([
      'مهندسی محصول',
      'کنترل مصرف مواد',
      'نگهداری پیشگیرانه (PM)',
      'مدیریت سیستم',
    ]);
    expect(shortcutLines(page)).toEqual([
      'مهندسی محصول: آنالیز های استاندارد',
      'کنترل مصرف مواد: داشبورد روزانه',
      'نگهداری پیشگیرانه (PM): وضعیت تعمیرات و نگهداری',
      'مدیریت سیستم: رویداد های سیستم',
    ]);
  });

  // Finance area 0 (ADR 0012): «فروش» after the System Admin's work areas, before system administration.
  it('adds «فروش › پیش‌فاکتورها» to a System Admin’s shortcuts while finance is on', async () => {
    const { page } = await openHomeAs(Role.system_admin, { finance: true });

    expect(shortcutLines(page)).toEqual([
      'مهندسی محصول: آنالیز های استاندارد',
      'کنترل مصرف مواد: داشبورد روزانه',
      'نگهداری پیشگیرانه (PM): وضعیت تعمیرات و نگهداری',
      'فروش: پیش‌فاکتورها',
      'مدیریت سیستم: رویداد های سیستم',
    ]);
    expect(shortcut(page, 'پیش‌فاکتورها').getAttribute('href')).toBe('/finance/proformas');
  });

  it.each([Role.sales_accountant, Role.sales_manager])(
    'offers a %s exactly «فروش › پیش‌فاکتورها» while finance is on',
    async (role) => {
      const { page } = await openHomeAs(role, { finance: true });

      expect(shortcutLines(page)).toEqual(['فروش: پیش‌فاکتورها']);
    },
  );

  it('offers a treasurer exactly «خزانه › دریافت پرداخت» while finance is on', async () => {
    const { page } = await openHomeAs(Role.treasurer, { finance: true });

    expect(shortcutLines(page)).toEqual(['خزانه: دریافت پرداخت']);
    expect(shortcut(page, 'دریافت پرداخت').getAttribute('href')).toBe('/finance/receipt-triage');
  });

  it.each([Role.system_admin, Role.sales_accountant])(
    'offers a %s no finance shortcut while finance is off',
    async (role) => {
      const { page } = await openHomeAs(role, { finance: false });

      expect(shortcutLines(page).filter((line) => /^(فروش|خزانه|مالی):/.test(line))).toEqual([]);
    },
  );

  it('names each group with a level-two heading holding exactly the category label', async () => {
    const { page } = await openHomeAs(Role.management);

    const headings = groups(page).map((section) => {
      const id = section.getAttribute('aria-labelledby') ?? '';
      return page.querySelector(`[id="${id}"]`);
    });
    expect(headings.map((heading) => heading?.tagName)).toEqual(['H2', 'H2', 'H2']);
    expect(headings.map((heading) => heading?.textContent?.trim())).toEqual([
      'مهندسی محصول',
      'کنترل مصرف مواد',
      'اطلاعات پایه',
    ]);
  });

  // Issue #161: a PM is recorded only after a scan, so the scan leads the PM Inspector's home.
  it('offers a PM Inspector the equipment scan, then the daily PM list', async () => {
    const { page } = await openHomeAs(Role.pm_inspector);

    expect(shortcutLines(page)).toEqual([
      'نگهداری پیشگیرانه (PM): اسکن QR تجهیز',
      'نگهداری پیشگیرانه (PM): برنامه روزانه PM',
    ]);
  });

  it('draws a PM Inspector’s scan as the primary action, apart from the daily list', async () => {
    const { page } = await openHomeAs(Role.pm_inspector);

    expect(shortcut(page, 'اسکن QR تجهیز').classList.contains('shortcut--primary')).toBe(true);
    expect(shortcut(page, 'برنامه روزانه PM').classList.contains('shortcut--primary')).toBe(false);
  });

  it('opens the daily PM list with its scanner started from a PM Inspector’s «اسکن QR تجهیز»', async () => {
    const { page } = await openHomeAs(Role.pm_inspector);

    expect(shortcut(page, 'اسکن QR تجهیز').getAttribute('href')).toBe(
      '/pm-schedule/daily?scan=true',
    );
    expect(shortcut(page, 'برنامه روزانه PM').getAttribute('href')).toBe('/pm-schedule/daily');
  });

  // The accessible name is the label alone: the icon is decoration.
  it('hides each shortcut’s icon from assistive technology', async () => {
    const { page } = await openHomeAs(Role.technical_manager);

    const link = shortcut(page, 'برنامه PM تجهیزات');
    const icons = [...link.querySelectorAll('mat-icon, svg')];
    expect(icons.length).toBeGreaterThan(0);
    expect(icons.every((icon) => icon.closest('[aria-hidden="true"]') !== null)).toBe(true);
  });

  it('opens the page a shortcut names', async () => {
    const { harness, page } = await openHomeAs(Role.management);

    shortcut(page, 'داشبورد روزانه').click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/boms/dashboard');
  });

  it('starts a daily-BOM registration through the daily BOMs page', async () => {
    const { page } = await openHomeAs(Role.qc_inspector);

    expect(shortcut(page, 'ثبت آنالیز روزانه جدید').getAttribute('href')).toBe(
      '/boms?register=true',
    );
    expect(shortcut(page, 'آنالیز های روزانه').getAttribute('href')).toBe('/boms');
  });

  // The menu tree is the drawer's job now; home has no drill-down of its own.
  it('draws no category cards and no drill-down links', async () => {
    const { page } = await openHomeAs(Role.system_admin);

    expect(page.querySelector('a[href*="category="]')).toBeNull();
  });
});
