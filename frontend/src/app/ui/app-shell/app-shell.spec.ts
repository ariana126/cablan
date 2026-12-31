import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { Role } from '../../api/model';
import { FeatureFlagsStore } from '../../core/features/feature-flags-store';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { SessionStore } from '../../core/identity/session-store';
import { AppShell } from './app-shell';
import { fakeAccessToken } from '../../core/identity/testing/fake-access-token';

const PAGE_PATHS = [
  'boms',
  'standard-boms',
  'boms/dashboard',
  'products',
  'components',
  'materials',
  'audit-log',
  'users',
  'pm-plans',
  'pm-plans/:equipmentId',
  'qc-equipment',
  'qc-equipment/:equipmentId',
  'finance/sales-plan',
  'finance/follow-ups',
  'finance/proformas',
  'finance/proformas/:reference',
  'finance/invoices',
  'finance/customer-accounts',
  'finance/cheques',
];

describe('AppShell', () => {
  let httpMock: HttpTestingController;
  let session: SessionStore;

  beforeEach(() => {
    localStorage.clear();

    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        // Real routes, so `routerLinkActive` has a navigation to compare against and every link the
        // drawer offers resolves rather than failing to match.
        provideRouter([
          { path: '', children: [] },
          { path: 'login', children: [] },
          ...PAGE_PATHS.map((path) => ({ path, children: [] })),
        ]),
      ],
    });

    httpMock = TestBed.inject(HttpTestingController);
    session = TestBed.inject(SessionStore);
  });

  afterEach(() => {
    httpMock.verify();
  });

  async function renderShell(url = '/'): Promise<HTMLElement> {
    const fixture = TestBed.createComponent(AppShell);
    // `routerLinkActive` only resolves once a navigation has happened; without this the router sits
    // at its initial state and no link is ever active.
    await TestBed.inject(Router).navigateByUrl(url);
    await fixture.whenStable();

    return fixture.nativeElement as HTMLElement;
  }

  async function renderShellFor(
    role: Role,
    url = '/',
    name = 'Sina Ghadrdan',
  ): Promise<HTMLElement> {
    session.store(fakeAccessToken());
    const pending = TestBed.inject(CurrentUserStore).load();
    httpMock
      .expectOne({ method: 'GET', url: '/api/users/me' })
      .flush({ id: '1', name, username: 'sina.q', role });
    await pending;

    return renderShell(url);
  }

  /** The drawer's entries a sighted user can see right now — collapsed branches excluded. */
  function visibleEntries(shell: HTMLElement): HTMLElement[] {
    return [...shell.querySelectorAll<HTMLElement>('nav a, nav button')].filter(
      (entry) => entry.closest('[hidden]') === null,
    );
  }

  function visibleLabels(shell: HTMLElement): string[] {
    return visibleEntries(shell).map((entry) => entry.textContent?.trim() ?? '');
  }

  function categoryButton(shell: HTMLElement, label: string): HTMLButtonElement {
    const button = [...shell.querySelectorAll<HTMLButtonElement>('nav button')].find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (button === undefined) {
      throw new Error(`no category button "${label}"`);
    }
    return button;
  }

  async function settle(): Promise<void> {
    await new Promise((resolve) => setTimeout(resolve, 0));
  }

  /** As `guardedRoute` does before a page renders: the startup-toggled sections, read once. */
  async function switchOn(features: { finance: boolean }): Promise<void> {
    const loaded = TestBed.inject(FeatureFlagsStore).load();
    httpMock.expectOne({ method: 'GET', url: '/api/features' }).flush(features);
    await loaded;
  }

  // Finance area 0 (ADR 0012).
  describe('the finance folders', () => {
    it('offers a Sales Accountant only «فروش» and «مالی», holding their six pages, while finance is on', async () => {
      session.store(fakeAccessToken());
      await switchOn({ finance: true });
      const shell = await renderShellFor(Role.sales_accountant);

      expect(visibleLabels(shell)).toEqual(['فروش', 'مالی']);
      expect(categoryButton(shell, 'فروش').getAttribute('aria-expanded')).toBe('false');

      categoryButton(shell, 'فروش').click();
      categoryButton(shell, 'مالی').click();
      await settle();

      expect(visibleLabels(shell)).toEqual([
        'فروش',
        'پیگیری‌ها',
        'پیش‌فاکتورها',
        'فاکتورهای بدون پیش‌فاکتور',
        'حساب‌های مشتریان',
        'چک‌های دریافتی',
        'مالی',
        'تراز فروش',
      ]);
      const links = visibleEntries(shell).filter((entry) => entry.tagName === 'A');
      expect(links.map((link) => link.getAttribute('href'))).toEqual([
        '/finance/follow-ups',
        '/finance/proformas',
        '/finance/invoices',
        '/finance/customer-accounts',
        '/finance/cheques',
        '/finance/sales-plan',
      ]);
    });

    it('offers all three to a System Admin while finance is on', async () => {
      session.store(fakeAccessToken());
      await switchOn({ finance: true });
      const shell = await renderShellFor(Role.system_admin);

      expect(visibleLabels(shell)).toEqual(expect.arrayContaining(['فروش', 'خزانه', 'مالی']));
    });

    it.each([Role.system_admin, Role.sales_manager])(
      'offers a %s none of them while finance is off',
      async (role) => {
        session.store(fakeAccessToken());
        await switchOn({ finance: false });
        const shell = await renderShellFor(role);

        for (const folder of ['فروش', 'خزانه', 'مالی']) {
          expect(visibleLabels(shell)).not.toContain(folder);
        }
      },
    );
  });

  it('offers a System Admin every top-level category, collapsed, in menu order', async () => {
    const shell = await renderShellFor(Role.system_admin);

    // Finance is off here, so its three folders are missing.
    const categories = [
      'برنامه ریزی',
      'مهندسی محصول',
      'کنترل مصرف مواد',
      'کنترل کیفیت حین تولید',
      'نگهداری پیشگیرانه (PM)',
      'اطلاعات پایه',
      'مدیریت سیستم',
    ];
    expect(visibleLabels(shell)).toEqual(categories);
    for (const label of categories) {
      expect(categoryButton(shell, label).getAttribute('aria-expanded')).toBe('false');
    }
  });

  it('expands a category to show its pages', async () => {
    const shell = await renderShellFor(Role.system_admin);

    categoryButton(shell, 'کنترل مصرف مواد').click();
    await settle();

    expect(categoryButton(shell, 'کنترل مصرف مواد').getAttribute('aria-expanded')).toBe('true');
    expect(visibleLabels(shell)).toEqual([
      'برنامه ریزی',
      'مهندسی محصول',
      'کنترل مصرف مواد',
      'آنالیز های روزانه',
      'داشبورد روزانه',
      'کنترل کیفیت حین تولید',
      'نگهداری پیشگیرانه (PM)',
      'اطلاعات پایه',
      'مدیریت سیستم',
    ]);
  });

  it('collapses an expanded category again', async () => {
    const shell = await renderShellFor(Role.system_admin);

    categoryButton(shell, 'اطلاعات پایه').click();
    await settle();
    categoryButton(shell, 'اطلاعات پایه').click();
    await settle();

    expect(categoryButton(shell, 'اطلاعات پایه').getAttribute('aria-expanded')).toBe('false');
    expect(visibleLabels(shell)).not.toContain('محصولات');
  });

  // The disclosure button has to name what it shows and hides, or `aria-expanded` says "expanded"
  // about nothing in particular.
  it('points each category button at the group it controls', async () => {
    const shell = await renderShellFor(Role.system_admin);
    const button = categoryButton(shell, 'مدیریت سیستم');
    const group = shell.querySelector(`#${button.getAttribute('aria-controls')}`);

    expect(group?.textContent).toContain('کاربران');
  });

  it('withholds the system administration category from Management', async () => {
    const shell = await renderShellFor(Role.management);

    expect(visibleLabels(shell)).toEqual([
      'برنامه ریزی',
      'مهندسی محصول',
      'کنترل مصرف مواد',
      'کنترل کیفیت حین تولید',
      'اطلاعات پایه',
    ]);
  });

  // Issue #101: the Reporter reads the orders under «برنامه ریزی» (issue #130: the QC Inspector no longer does).
  it('offers a Reporter planning, product engineering and material consumption', async () => {
    expect(visibleLabels(await renderShellFor(Role.reporter))).toEqual([
      'برنامه ریزی',
      'مهندسی محصول',
      'کنترل مصرف مواد',
    ]);
  });

  // Home is reachable through the brand instead; the drawer holds the tree and nothing else.
  it('lists no home entry in the drawer, and links the brand to home', async () => {
    const shell = await renderShellFor(Role.system_admin);
    const brand = shell.querySelector('mat-toolbar a');

    expect(shell.querySelector('nav a[href="/"]')).toBeNull();
    expect(brand?.getAttribute('href')).toBe('/');
    expect(brand?.textContent).toContain('کابلان');
  });

  it('opens the category that holds the current page', async () => {
    const shell = await renderShellFor(Role.reporter, '/boms/dashboard');

    expect(categoryButton(shell, 'کنترل مصرف مواد').getAttribute('aria-expanded')).toBe('true');
    expect(visibleLabels(shell)).toContain('داشبورد روزانه');
  });

  // Colour alone cannot say "you are here" — `aria-current` is what carries it to a screen reader,
  // and Material's `activated` state is what carries it to everyone else. `/boms` is a prefix of
  // `/boms/dashboard`, so only exact matching keeps it from claiming the dashboard too.
  it('marks only the page the visitor is currently on', async () => {
    const shell = await renderShellFor(Role.reporter, '/boms/dashboard');
    const current = [...shell.querySelectorAll('nav a')].filter(
      (link) => link.getAttribute('aria-current') === 'page',
    );

    expect(current).toHaveLength(1);
    expect(current[0].textContent?.trim()).toBe('داشبورد روزانه');
  });

  // A page opened from another has no entry of its own; the one it is opened from stands in.
  it.each([
    ['/pm-plans/e1', 'نگهداری پیشگیرانه (PM)', 'پرونده فنی تجهیزات'],
    ['/qc-equipment/3', 'کنترل کیفیت حین تولید', 'پرونده QC تجهیزات'],
    ['/finance/proformas/P-1', 'فروش', 'پیش‌فاکتورها'],
  ])('opens %s’s folder «%s» and marks «%s» as current', async (url, folder, page) => {
    session.store(fakeAccessToken());
    await switchOn({ finance: true });
    const shell = await renderShellFor(Role.system_admin, url);
    const current = [...shell.querySelectorAll('nav a')].filter(
      (link) => link.getAttribute('aria-current') === 'page',
    );

    expect(categoryButton(shell, folder).getAttribute('aria-expanded')).toBe('true');
    expect(current.map((link) => link.textContent?.trim())).toEqual([page]);
  });

  it('navigates to a page when its entry is selected', async () => {
    const shell = await renderShellFor(Role.system_admin);

    categoryButton(shell, 'اطلاعات پایه').click();
    await settle();
    visibleEntries(shell)
      .find((entry) => entry.textContent?.trim() === 'محصولات')
      ?.click();
    await settle();

    expect(TestBed.inject(Router).url).toBe('/products');
  });

  // /login renders inside the shell too, and a drawer there would offer a signed-out visitor a
  // menu of pages that would only bounce them back.
  it('renders no navigation at all for an anonymous visitor', async () => {
    const shell = await renderShell();

    expect(shell.querySelector('nav')).toBeNull();
    expect(shell.querySelector('mat-toolbar')).toBeNull();
  });

  it('names the navigation landmark, so a screen reader can tell it from any other', async () => {
    const nav = (await renderShellFor(Role.reporter)).querySelector('nav');

    expect(nav?.getAttribute('aria-label')).toBeTruthy();
  });

  describe('the toolbar', () => {
    it('shows the app wordmark as a link home', async () => {
      const shell = await renderShellFor(Role.system_admin);

      const brand = shell.querySelector('mat-toolbar a.brand');
      expect(brand?.textContent?.trim()).toBe('کابلان');
      expect(brand?.getAttribute('href')).toBe('/');
    });

    function breadcrumb(shell: HTMLElement): HTMLElement | null {
      return shell.querySelector<HTMLElement>('mat-toolbar nav[aria-label="مسیر"]');
    }

    function crumbLabels(shell: HTMLElement): (string | undefined)[] {
      return [...(breadcrumb(shell)?.querySelectorAll('li') ?? [])].map((item) =>
        item.textContent?.trim(),
      );
    }

    function crumbLink(shell: HTMLElement, label: string): HTMLAnchorElement {
      const link = [...(breadcrumb(shell)?.querySelectorAll<HTMLAnchorElement>('a') ?? [])].find(
        (candidate) => candidate.textContent?.trim() === label,
      );
      if (link === undefined) {
        throw new Error(`no breadcrumb link "${label}"`);
      }
      return link;
    }

    it('shows the way from home down the tree to the current page as a breadcrumb', async () => {
      const shell = await renderShellFor(Role.system_admin, '/boms/dashboard');

      expect(crumbLabels(shell)).toEqual(['صفحهٔ اصلی', 'کنترل مصرف مواد', 'داشبورد روزانه']);
      expect(breadcrumb(shell)?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe(
        'داشبورد روزانه',
      );
    });

    // Home has no level per category any more (issue #79), so a category crumb has nowhere to go.
    it('links home only, leaving the categories above the current page as plain text', async () => {
      const shell = await renderShellFor(Role.system_admin, '/boms/dashboard');

      const links = [...(breadcrumb(shell)?.querySelectorAll('a') ?? [])];
      expect(links.map((link) => link.textContent?.trim())).toEqual(['صفحهٔ اصلی']);
      expect(crumbLink(shell, 'صفحهٔ اصلی').getAttribute('href')).toBe('/');
    });

    it('takes the visitor home from the breadcrumb', async () => {
      const shell = await renderShellFor(Role.system_admin, '/products');

      crumbLink(shell, 'صفحهٔ اصلی').click();
      await settle();

      expect(TestBed.inject(Router).url).toBe('/');
      expect(breadcrumb(shell)).toBeNull();
    });

    it('leads to the board from inside an equipment folder', async () => {
      const shell = await renderShellFor(Role.system_admin, '/pm-plans/e1');

      expect(crumbLabels(shell)).toEqual([
        'صفحهٔ اصلی',
        'نگهداری پیشگیرانه (PM)',
        'پرونده فنی تجهیزات',
      ]);
    });

    it('shows no breadcrumb on home', async () => {
      const shell = await renderShellFor(Role.system_admin, '/');

      expect(breadcrumb(shell)).toBeNull();
    });

    // The old drill-down URL is not a level of home any more; it must not conjure a trail.
    it('shows no breadcrumb for a leftover ?category= on home', async () => {
      const shell = await renderShellFor(Role.system_admin, '/?category=quality-control');

      expect(breadcrumb(shell)).toBeNull();
    });

    it('names the account button after the person and their role', async () => {
      const shell = await renderShellFor(Role.system_admin);

      const account = shell.querySelector('mat-toolbar button[aria-haspopup="menu"]');
      expect(account?.getAttribute('aria-label')).toBe('حساب کاربری: Sina Ghadrdan، مدیر سیستم');
    });

    it('shows the initials of the first two words of the name on the avatar', async () => {
      const shell = await renderShellFor(Role.reporter, '/', 'مریم احمدی');

      expect(shell.querySelector('.avatar')?.textContent?.trim()).toBe('م\u200cا');
    });

    it('keeps logging out behind the account menu rather than as a bare toolbar button', async () => {
      const shell = await renderShellFor(Role.system_admin);

      const bareLogout = [...shell.querySelectorAll('mat-toolbar button')].find((button) =>
        button.textContent?.includes('خروج'),
      );
      expect(bareLogout).toBeUndefined();
    });
  });

  it('logs the user out through the account menu and sends them to the login page', async () => {
    const shell = await renderShellFor(Role.system_admin);

    shell.querySelector<HTMLButtonElement>('mat-toolbar button[aria-haspopup="menu"]')?.click();
    await settle();
    const logout = [...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (item) => item.textContent?.includes('خروج از سیستم'),
    );
    logout?.click();
    // Navigation is asynchronous; `router.url` still reads the old page until it settles.
    await settle();

    expect(session.isAuthenticated()).toBe(false);
    expect(TestBed.inject(Router).url).toBe('/login');
  });

  // jsdom has no media queries, so the shell sees a narrow viewport: the drawer floats over the page.
  describe('the floating drawer on a narrow viewport', () => {
    function menuButton(shell: HTMLElement): HTMLButtonElement {
      return shell.querySelector<HTMLButtonElement>(
        'mat-toolbar button[aria-controls="app-drawer"]',
      )!;
    }

    it('starts closed and opens from the menu button', async () => {
      const shell = await renderShellFor(Role.system_admin);

      expect(menuButton(shell).getAttribute('aria-expanded')).toBe('false');
      menuButton(shell).click();
      await settle();

      expect(menuButton(shell).getAttribute('aria-expanded')).toBe('true');
    });

    it('closes on Escape, and the menu button says so', async () => {
      const shell = await renderShellFor(Role.system_admin);
      menuButton(shell).click();
      await settle();

      shell
        .querySelector('mat-sidenav')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
        );
      await settle();

      expect(menuButton(shell).getAttribute('aria-expanded')).toBe('false');
    });

    it('returns focus to the menu button when it closes', async () => {
      const shell = await renderShellFor(Role.system_admin);
      menuButton(shell).focus();
      menuButton(shell).click();
      await settle();

      shell
        .querySelector('mat-sidenav')
        ?.dispatchEvent(
          new KeyboardEvent('keydown', { key: 'Escape', keyCode: 27, bubbles: true }),
        );
      await settle();

      expect(document.activeElement).toBe(menuButton(shell));
    });

    it('closes when the scrim is pressed', async () => {
      const shell = await renderShellFor(Role.system_admin);
      menuButton(shell).click();
      await settle();

      shell.querySelector<HTMLElement>('.mat-drawer-backdrop')?.click();
      await settle();

      expect(menuButton(shell).getAttribute('aria-expanded')).toBe('false');
    });

    it('closes after a page is chosen, so it does not cover the page just opened', async () => {
      const shell = await renderShellFor(Role.system_admin);
      menuButton(shell).click();
      await settle();
      categoryButton(shell, 'اطلاعات پایه').click();
      await settle();

      visibleEntries(shell)
        .find((entry) => entry.textContent?.trim() === 'محصولات')
        ?.click();
      await settle();

      expect(menuButton(shell).getAttribute('aria-expanded')).toBe('false');
    });
  });

  // Issue #171. jsdom sees a narrow viewport (above) and lays nothing out, so the document's
  // scroll range is stubbed: a page five screens long on a 812px screen.
  describe('the top bar on a narrow viewport', () => {
    const root = document.documentElement;

    beforeEach(() => {
      Object.defineProperty(root, 'scrollHeight', { configurable: true, value: 5812 });
      Object.defineProperty(root, 'clientHeight', { configurable: true, value: 812 });
    });

    afterEach(() => {
      delete (root as { scrollHeight?: number }).scrollHeight;
      delete (root as { clientHeight?: number }).clientHeight;
      root.scrollTop = 0;
    });

    async function scrollDocument(top: number): Promise<void> {
      root.scrollTop = top;
      document.dispatchEvent(new Event('scroll'));
      await settle();
    }

    function isTucked(shell: HTMLElement): boolean {
      return shell.querySelector('mat-toolbar')!.classList.contains('toolbar--tucked');
    }

    it('is shown at the top', async () => {
      const shell = await renderShellFor(Role.system_admin);

      expect(isTucked(shell)).toBe(false);
    });

    it('tucks away while scrolling down, and comes back on a small pull up', async () => {
      const shell = await renderShellFor(Role.system_admin);

      await scrollDocument(100);
      await scrollDocument(1000);
      expect(isTucked(shell)).toBe(true);

      await scrollDocument(990);
      expect(isTucked(shell)).toBe(false);
    });

    // An element's scroll event doesn't bubble: a table scrolled inside the page is not the page.
    it('ignores a scroll inside the page', async () => {
      const shell = await renderShellFor(Role.system_admin);
      const inner = document.createElement('div');
      shell.querySelector('mat-sidenav-content')!.appendChild(inner);

      inner.scrollTop = 1000;
      inner.dispatchEvent(new Event('scroll'));
      await settle();

      expect(isTucked(shell)).toBe(false);
    });

    // Its «بستن منو» stays reachable, and the drawer hangs from the bar's lower edge.
    it('stays while the drawer is open', async () => {
      const shell = await renderShellFor(Role.system_admin);
      shell
        .querySelector<HTMLButtonElement>('mat-toolbar button[aria-controls="app-drawer"]')!
        .click();
      await settle();

      await scrollDocument(100);
      await scrollDocument(1000);

      expect(isTucked(shell)).toBe(false);
    });

    // The account menu's overlay is anchored to the account button.
    it('stays while the account menu is open', async () => {
      const shell = await renderShellFor(Role.system_admin);
      shell.querySelector<HTMLButtonElement>('mat-toolbar button[aria-haspopup="menu"]')!.click();
      await settle();

      await scrollDocument(100);
      await scrollDocument(1000);

      expect(isTucked(shell)).toBe(false);
    });

    it('starts shown on the next page', async () => {
      const shell = await renderShellFor(Role.system_admin);
      await scrollDocument(100);
      await scrollDocument(1000);
      expect(isTucked(shell)).toBe(true);

      await TestBed.inject(Router).navigateByUrl('/boms');
      await settle();

      expect(isTucked(shell)).toBe(false);
    });
  });
});
