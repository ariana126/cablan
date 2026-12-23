import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { provideRouter, Router } from '@angular/router';
import { of, Subject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { SessionStore } from '../../core/identity/session-store';
import { fakeAccessToken } from '../../core/identity/testing/fake-access-token';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { aProduct } from '../../core/products/testing/classification-fixtures';
import { OfferDialog } from '../../ui/offer-dialog/offer-dialog';
import { MiFormDialog } from '../manufacturing-instructions/mi-form-dialog';
import { miReadModel } from '../manufacturing-instructions/testing/mi-fixtures';
import { ConfirmDeleteProductDialog } from './confirm-delete-product-dialog';
import { ProductFolderDialog } from './product-folder-dialog';
import { ProductFormDialog } from './product-form-dialog';
import { ProductsPage } from './products-page';
import { anMi, COAX, FOLDERS, FTP, NYY, PRODUCTS, UTP } from './testing/catalog-fixtures';

const MIS = [
  anMi(),
  anMi({ id: 'mi-2', miCode: 'MI-200' }),
  anMi({ id: 'mi-3', miCode: 'MI-300', productId: 'ftp-1' }),
];

interface Answers {
  folders?: readonly AppProductFolder[];
  products?: readonly AppProduct[];
  mis?: readonly AppManufacturingInstruction[] | 'fails';
}

const http = (): HttpTestingController => TestBed.inject(HttpTestingController);
const tick = (): void => TestBed.inject(ApplicationRef).tick();

function answer({ folders = FOLDERS, products = PRODUCTS, mis = MIS }: Answers = {}): void {
  tick();
  http().expectOne({ method: 'GET', url: '/api/product-folders' }).flush(folders);
  http().expectOne({ method: 'GET', url: '/api/products' }).flush(products);
  answerMis(mis);
}

function answerMis(mis: NonNullable<Answers['mis']>): void {
  const read = http().expectOne({ method: 'GET', url: '/api/manufacturing-instructions' });
  if (mis === 'fails') {
    read.flush(null, { status: 500, statusText: 'Server Error' });
  } else {
    read.flush({ items: mis.map(miReadModel), total: mis.length });
  }
}

/** Creates the page as `role`; its catalog is read beside it. */
function createPage(): ComponentFixture<ProductsPage> {
  const fixture = TestBed.createComponent(ProductsPage);
  document.body.append(fixture.nativeElement);
  tick();
  for (const url of ['/api/components', '/api/materials']) {
    http().expectOne({ method: 'GET', url }).flush([]);
  }
  return fixture;
}

async function openPage(answers: Answers = {}, role: Role = Role.management) {
  await signInAs(role, http());
  const fixture = createPage();
  answer(answers);
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

/** Leaves the page and opens it again, as coming back from a product's page does. */
async function comeBack(fixture: ComponentFixture<ProductsPage>, answers: Answers = {}) {
  await TestBed.inject(Router).navigateByUrl('/products/utp-1');
  fixture.destroy();
  const back = createPage();
  answer(answers);
  await back.whenStable();
  return { fixture: back, root: back.nativeElement as HTMLElement };
}

const text = (element: Element | null | undefined): string =>
  (element?.textContent ?? '').replace(/\s+/g, ' ').trim();
const all = <E extends HTMLElement>(root: ParentNode, selector: string): E[] =>
  Array.from(root.querySelectorAll<E>(selector));

const folders = (root: HTMLElement): string[] =>
  all(root, '[role="treeitem"]').map(
    (node) =>
      `${node.ariaLabel ?? node.getAttribute('aria-label')} ${text(node.querySelector('.tree-row__count'))}`,
  );
const folderNode = (root: HTMLElement, name: string): HTMLElement =>
  root.querySelector<HTMLElement>(`[role="treeitem"][aria-label="${name}"]`)!;
const rootButton = (root: HTMLElement, label: string): HTMLElement | undefined =>
  all(root, 'button.tree-root').find((button) => button.getAttribute('aria-label') === label);
const names = (root: HTMLElement): string[] => all(root, 'td.mat-column-fullName a').map(text);
const count = (root: HTMLElement): string => text(root.querySelector('.product-count'));
const path = (root: HTMLElement): string[] =>
  all(root, 'nav[aria-label="مسیر در درخت"] :is(button, [aria-current])').map(text);
const button = (root: ParentNode, label: string): HTMLButtonElement | undefined =>
  all<HTMLButtonElement>(root, 'button').find(
    (candidate) => text(candidate) === label || candidate.getAttribute('aria-label') === label,
  );
const selectNamed = (root: HTMLElement, label: string): HTMLElement | undefined =>
  all(root, 'mat-form-field')
    .find((field) => text(field.querySelector('mat-label')) === label)
    ?.querySelector<HTMLElement>('mat-select') ?? undefined;

async function search(fixture: ComponentFixture<unknown>, term: string): Promise<void> {
  const box = (fixture.nativeElement as HTMLElement).querySelector<HTMLInputElement>(
    'app-table-search input',
  )!;
  box.value = term;
  box.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

async function choose(
  fixture: ComponentFixture<unknown>,
  select: string,
  option: string,
): Promise<void> {
  selectNamed(fixture.nativeElement as HTMLElement, select)!.click();
  tick();
  all(document.body, 'mat-option')
    .find((candidate) => text(candidate) === option)!
    .click();
  await fixture.whenStable();
}

async function click(fixture: ComponentFixture<unknown>, element?: HTMLElement): Promise<void> {
  element!.click();
  await fixture.whenStable();
}

async function chooseRowAction(
  fixture: ComponentFixture<unknown>,
  of_: string,
  action: string,
): Promise<void> {
  button(fixture.nativeElement as HTMLElement, `گزینه‌های ${of_}`)!.click();
  tick();
  all(document.body, '[role="menuitem"]')
    .find((item) => text(item) === action)!
    .click();
  tick();
}

function answerDialogs(answers: Map<unknown, unknown>) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockImplementation(
      (component: unknown) =>
        ({ afterClosed: () => of(answers.get(component)) }) as MatDialogRef<unknown, unknown>,
    );
}

describe('ProductsPage', () => {
  beforeEach(() => {
    localStorage.clear();
    Element.prototype.scrollIntoView = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([{ path: '**', children: [] }]),
      ],
    });
    // jsdom has no ResizeObserver, which the data sheet's bar follows its list with on a desktop.
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly observe = vi.fn();
        readonly unobserve = vi.fn();
        readonly disconnect = vi.fn();
      },
    );
    // Nor a matchMedia: the page is as wide as a desktop's.
    vi.stubGlobal('matchMedia', (media: string) => ({
      media,
      matches: !media.includes('width <'),
      addListener: vi.fn(),
      removeListener: vi.fn(),
    }));
  });

  afterEach(() => {
    http().verify();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  describe('the tree', () => {
    it('holds folders only, each with the products under it, folded at first', async () => {
      const { fixture, root } = await openPage();

      expect(folders(root)).toEqual(['شبکه ۲', 'کواکسیال ۱']);

      await click(fixture, button(root, 'باز کردن شبکه'));

      expect(folders(root)).toEqual(['شبکه ۲', 'UTP ۱', 'FTP ۱', 'کواکسیال ۱']);
      expect(count(root)).toBe('۴ محصول');

      await click(fixture, button(root, 'بستن شبکه'));
      expect(folders(root)).toHaveLength(2);
    });

    it('narrows the list to a folder and opens it', async () => {
      const { fixture, root } = await openPage();
      await click(fixture, folderNode(root, 'شبکه'));

      expect(folderNode(root, 'شبکه').getAttribute('aria-selected')).toBe('true');
      expect(folders(root)).toHaveLength(4);
      expect(names(root)).toEqual([UTP.fullName, FTP.fullName]);
      expect(path(root)).toEqual(['تمام محصولات', 'شبکه']);
    });

    it.each(['Enter', ' '])('chooses the focused folder with «%s»', async (key) => {
      const { fixture, root } = await openPage();
      const node = folderNode(root, 'کواکسیال');
      node.focus();
      const keyCode = key === 'Enter' ? 13 : 32;
      node.dispatchEvent(new KeyboardEvent('keydown', { key, keyCode, bubbles: true }));
      await fixture.whenStable();

      expect(names(root)).toEqual([COAX.fullName]);
    });

    it('goes back up by the path, and to everything by its first part', async () => {
      const { fixture, root } = await openPage();
      for (const name of ['شبکه', 'UTP', 'مس']) {
        await click(fixture, folderNode(root, name));
      }
      expect(path(root)).toEqual(['تمام محصولات', 'شبکه', 'UTP', 'مس']);

      await click(fixture, button(root.querySelector('nav')!, 'شبکه'));
      expect(path(root)).toEqual(['تمام محصولات', 'شبکه']);

      await click(fixture, button(root.querySelector('nav')!, 'تمام محصولات'));
      expect(path(root)).toEqual(['تمام محصولات']);
      expect(names(root)).toHaveLength(4);
      expect(rootButton(root, 'تمام محصولات')?.getAttribute('aria-current')).toBe('true');
    });

    it('keeps the unclassified products in a section of their own, while there are any', async () => {
      const { fixture, root } = await openPage();
      const section = rootButton(root, 'محصولات طبقه‌بندی‌نشده');
      expect(text(section?.querySelector('.tree-root__count'))).toBe('۱');

      await click(fixture, section);

      expect(names(root)).toEqual([NYY.fullName]);
      expect(text(root.querySelector('td.mat-column-fullName'))).toContain('طبقه‌بندی‌نشده');
      expect(path(root)).toEqual(['تمام محصولات', 'محصولات طبقه‌بندی‌نشده']);
    });

    it('has no such section once every product is classified', async () => {
      const { root } = await openPage({ products: [UTP] });

      expect(rootButton(root, 'محصولات طبقه‌بندی‌نشده')).toBeUndefined();
    });

    it('hides and shows again', async () => {
      const { fixture, root } = await openPage();
      expect(button(root, 'پنهان کردن درخت')?.getAttribute('aria-expanded')).toBe('true');

      await click(fixture, button(root, 'پنهان کردن درخت'));

      expect(root.querySelector('[role="tree"]')).toBeNull();
      expect(button(root, 'نمایش درخت')?.getAttribute('aria-expanded')).toBe('false');
    });

    it('lets the System Admin alone edit a folder’s code', async () => {
      const { fixture, root } = await openPage({}, Role.system_admin);
      const open = answerDialogs(new Map([[ProductFolderDialog, true]]));
      await chooseRowAction(fixture, 'شبکه', 'ویرایش کد');

      expect(open).toHaveBeenCalledWith(ProductFolderDialog, {
        data: { folder: FOLDERS[0] },
        restoreFocus: button(root, 'گزینه‌های شبکه'),
      });
      // The menu's click chose no folder.
      expect(path(root)).toEqual(['تمام محصولات']);
      answer();
    });

    it('offers nobody else a folder menu', async () => {
      const { root } = await openPage();

      expect(button(root, 'گزینه‌های شبکه')).toBeUndefined();
    });
  });

  describe('choosing a folder', () => {
    /** The calls to scroll the list into view, at this width. */
    async function chooseAt(width: 'stacked' | 'two panes', reducedMotion = false) {
      const scrolled: unknown[] = [];
      Element.prototype.scrollIntoView = function (this: Element, options) {
        scrolled.push([this.className.includes('panes__list'), options]);
      };
      vi.stubGlobal('matchMedia', (media: string) => ({
        media,
        matches: media.includes('width <') ? width === 'stacked' : reducedMotion,
        addListener: vi.fn(),
        removeListener: vi.fn(),
      }));
      const { fixture, root } = await openPage();
      if (width === 'stacked') {
        await click(fixture, button(root, 'نمایش درخت'));
      }
      await click(fixture, folderNode(root, 'شبکه'));
      expect(folderNode(root, 'شبکه').getAttribute('aria-selected')).toBe('true');
      return scrolled;
    }

    it('brings the list, below the open tree on a narrow screen, into view', async () => {
      expect(await chooseAt('stacked')).toEqual([[true, { block: 'start', behavior: 'smooth' }]]);
    });

    it('jumps there for a visitor who prefers reduced motion', async () => {
      expect(await chooseAt('stacked', true)).toEqual([
        [true, { block: 'start', behavior: 'instant' }],
      ]);
    });

    it('scrolls nothing where the panes stand side by side', async () => {
      expect(await chooseAt('two panes')).toEqual([]);
    });
  });

  describe('the list', () => {
    it('shows each product with its path, full code and number of MIs, linked to its page', async () => {
      const { root } = await openPage();
      const row = root.querySelector('tbody tr')!;

      expect(row.querySelector('a')?.getAttribute('href')).toBe('/products/utp-1');
      expect(text(row.querySelector('a'))).toBe(UTP.fullName);
      expect(text(row.querySelector('.product-row__path'))).toBe('شبکه › UTP › مس');
      expect(row.querySelector('.mat-column-fullCode')?.textContent?.trim()).toBe('01/01/01/01');
      expect(text(row.querySelector('.mat-column-miCount'))).toBe('۲');
    });

    // A product's name speaks for itself: its card title shows no column name beside it.
    it('leaves its card title unlabelled on a phone', async () => {
      const { root } = await openPage();

      expect(root.querySelector('table')?.classList).not.toContain('table--labelled-title');
    });

    it('finds a product by an MI code', async () => {
      const { fixture, root } = await openPage();
      await search(fixture, 'MI-300');

      expect(names(root)).toEqual([FTP.fullName]);
      expect(count(root)).toBe('۱ محصول');
    });

    it('asks where to look only inside a branch', async () => {
      const { fixture, root } = await openPage();
      expect(selectNamed(root, 'محدوده جستجو')).toBeUndefined();

      await click(fixture, folderNode(root, 'شبکه'));
      await search(fixture, 'مس');
      expect(names(root)).toEqual([UTP.fullName, FTP.fullName]);

      await choose(fixture, 'محدوده جستجو', 'تمام محصولات');
      expect(names(root)).toEqual([UTP.fullName, FTP.fullName, COAX.fullName]);
    });

    it('unfolds its filters, each chosen value a chip to remove', async () => {
      const { fixture, root } = await openPage();
      expect(selectNamed(root, 'جنس هادی')).toBeUndefined();
      await click(fixture, button(root, 'فیلترها'));
      await choose(fixture, 'جنس هادی', 'مس');
      await choose(fixture, 'ساختار کابل', 'UTP');

      expect(names(root)).toEqual([UTP.fullName]);

      await click(fixture, button(root, 'حذف فیلتر ساختار کابل: UTP'));
      expect(names(root)).toEqual([UTP.fullName, FTP.fullName, COAX.fullName]);

      await click(fixture, button(root, 'پاک کردن همه'));
      expect(names(root)).toHaveLength(4);
    });

    it('says nothing matches, and lifts the search and filters on request', async () => {
      const { fixture, root } = await openPage();
      await search(fixture, 'فیبر نوری');

      expect(root.textContent).toContain('محصولی با این شرایط پیدا نشد.');
      expect(root.querySelector('table')).toBeNull();

      await click(fixture, button(root, 'پاک کردن جستجو و فیلترها'));
      expect(names(root)).toHaveLength(4);
    });

    it('sorts by a column’s header', async () => {
      const { fixture, root } = await openPage();
      const header = root.querySelector<HTMLElement>('th.mat-column-miCount')!;
      await click(fixture, header);
      await click(fixture, header);

      expect(names(root)[0]).toBe(UTP.fullName);
      expect(header.getAttribute('aria-sort')).toBe('descending');
    });
  });

  describe('when something can’t be read', () => {
    it('offers a retry in place of the list and the tree', async () => {
      await signInAs(Role.management, http());
      const fixture = createPage();
      const root = fixture.nativeElement as HTMLElement;
      http().expectOne('/api/product-folders').flush(FOLDERS);
      http().expectOne('/api/products').flush(null, { status: 500, statusText: 'Server Error' });
      answerMis(MIS);
      await fixture.whenStable();

      expect(text(root.querySelector('[role="alert"]'))).toContain('فهرست محصولات بارگذاری نشد.');
      expect(root.querySelector('[role="tree"]')).toBeNull();

      button(root, 'تلاش دوباره')!.click();
      answer();
      await fixture.whenStable();
      expect(names(root)).toHaveLength(4);
    });

    it('tells a visitor the API refuses so, with nothing to register', async () => {
      await signInAs(Role.management, http());
      const fixture = createPage();
      const root = fixture.nativeElement as HTMLElement;
      for (const url of ['product-folders', 'products', 'manufacturing-instructions']) {
        http().expectOne(`/api/${url}`).flush(null, { status: 403, statusText: 'Forbidden' });
      }
      await fixture.whenStable();

      expect(text(root.querySelector('[role="alert"]'))).toBe(
        'شما دسترسی لازم برای مشاهده این بخش را ندارید.',
      );
      expect(button(root, 'محصول جدید')).toBeUndefined();
    });

    it('never takes unread MIs for none: no count, no filter, a retry', async () => {
      const { fixture, root } = await openPage({ mis: 'fails' });
      expect(all(root, 'td.mat-column-miCount').map(text)).toEqual(Array(4).fill('نامشخص'));
      await click(fixture, button(root, 'فیلترها'));
      expect(selectNamed(root, 'روش تولید (MI)')?.getAttribute('aria-disabled')).toBe('true');

      button(root, 'تلاش دوباره')!.click();
      tick();
      answerMis(MIS);
      await fixture.whenStable();

      expect(text(root.querySelector('td.mat-column-miCount'))).toBe('۲');
      expect(root.querySelector('[role="alert"]')).toBeNull();
    });

    it('does not apply a filter on MIs kept from before', async () => {
      const { fixture, root } = await openPage();
      await click(fixture, button(root, 'فیلترها'));
      await choose(fixture, 'روش تولید (MI)', 'فاقد روش تولید');
      expect(names(root)).toEqual([COAX.fullName, NYY.fullName]);

      const { root: after } = await comeBack(fixture, { mis: 'fails' });

      expect(names(after)).toHaveLength(4);
    });

    it('says when no product is registered', async () => {
      const { root } = await openPage({ folders: [], products: [], mis: [] });

      expect(root.textContent).toContain('هیچ محصولی ثبت نشده است.');
    });
  });

  describe('coming back from a product’s page', () => {
    it('finds the branch, open folders, search, scope, filters, sort and page as they were', async () => {
      const many = Array.from({ length: 30 }, (_, index) =>
        aProduct({ ...UTP, id: `p${index}`, fullName: `شبکه UTP ${index}` }),
      );
      const { fixture, root } = await openPage({ products: many });
      await click(fixture, folderNode(root, 'شبکه'));
      await choose(fixture, 'محدوده جستجو', 'تمام محصولات');
      await click(fixture, button(root, 'فیلترها'));
      await choose(fixture, 'جنس هادی', 'مس');
      await search(fixture, 'utp');
      await click(fixture, root.querySelector<HTMLElement>('th.mat-column-fullName')!);
      await click(fixture, root.querySelector<HTMLElement>('.mat-mdc-paginator-navigation-next')!);
      const before = names(root);
      expect(before).toHaveLength(5);
      document.documentElement.scrollTop = 240;

      const { root: after } = await comeBack(fixture, { products: many });

      expect(names(after)).toEqual(before);
      expect(path(after)).toEqual(['تمام محصولات', 'شبکه']);
      expect(folders(after)).toHaveLength(4);
      expect(after.querySelector<HTMLInputElement>('app-table-search input')?.value).toBe('utp');
      expect(text(selectNamed(after, 'محدوده جستجو'))).toBe('تمام محصولات');
      expect(button(after, 'حذف فیلتر جنس هادی: مس')).toBeDefined();
      expect(after.querySelector('th.mat-column-fullName')?.getAttribute('aria-sort')).toBe(
        'ascending',
      );
      expect(document.documentElement.scrollTop).toBe(240);
    });

    it('shows another user the page from the start', async () => {
      const { fixture, root } = await openPage();
      await click(fixture, folderNode(root, 'شبکه'));
      await search(fixture, 'utp');

      TestBed.inject(SessionStore).store(fakeAccessToken({ subject: 'another' }));
      const { root: after } = await comeBack(fixture);

      expect(path(after)).toEqual(['تمام محصولات']);
      expect(names(after)).toHaveLength(4);
    });

    it.each([
      ['is gone', FOLDERS.filter(({ id }) => !id.startsWith('coax'))],
      ['holds no product any more', FOLDERS],
    ])('falls back to every product when the chosen folder %s', async (_case, left) => {
      const { fixture, root } = await openPage();
      await click(fixture, folderNode(root, 'کواکسیال'));

      const { root: after } = await comeBack(fixture, { folders: left, products: [UTP, NYY] });

      expect(path(after)).toEqual(['تمام محصولات']);
      expect(names(after)).toEqual([UTP.fullName, NYY.fullName]);
    });
  });

  describe('writing', () => {
    const registered = aProduct({ ...FTP, id: 'new', fullName: 'شبکه FTP مس ۲' });

    it('opens the form with the family and values of the chosen branch', async () => {
      const { fixture, root } = await openPage();
      await click(fixture, folderNode(root, 'شبکه'));
      await click(fixture, folderNode(root, 'FTP'));
      const open = answerDialogs(new Map());
      await click(fixture, button(root, 'محصول جدید'));

      expect(open).toHaveBeenCalledWith(ProductFormDialog, {
        data: {
          mode: 'create',
          branch: { familyId: 'net', attributes: [FTP.attributes[0]] },
        },
      });
    });

    it('shows a product just registered in its folder, marked and announced', async () => {
      const { fixture, root } = await openPage();
      await search(fixture, 'کواکسیال');
      answerDialogs(new Map([[ProductFormDialog, registered]]));
      button(root, 'محصول جدید')!.click();
      answer({ products: [...PRODUCTS, registered] });
      await fixture.whenStable();

      expect(path(root)).toEqual(['تمام محصولات', 'شبکه', 'FTP', 'مس']);
      expect(folderNode(root, 'FTP')).not.toBeNull();
      expect(names(root)).toEqual([FTP.fullName, registered.fullName]);
      const row = all(root, 'tbody tr').find((candidate) =>
        text(candidate).includes(registered.fullName),
      );
      expect(text(row)).toContain('تازه ثبت شد');
      expect(text(root.querySelector('.list-note'))).toContain(`«${registered.fullName}» ثبت شد`);
    });

    // Issue #152: the unclassified section is not in the tree until the first such product is read.
    it.each([
      ['the first', []],
      ['another', [aProduct({ id: 'old', fullName: 'کابل قدیمی *', fullCode: 'TMP-1' })]],
    ])('selects the unclassified products for %s temporary one', async (_which, before) => {
      const temporary = aProduct({ id: 'new', fullName: 'کابل تازه *', fullCode: 'TMP-2' });
      const { fixture, root } = await openPage({ products: [UTP, FTP, ...before] });
      answerDialogs(new Map([[ProductFormDialog, temporary]]));
      button(root, 'محصول جدید')!.click();
      answer({ products: [UTP, FTP, ...before, temporary] });
      await fixture.whenStable();

      expect(names(root)).toEqual([...before, temporary].map(({ fullName }) => fullName));
      expect(text(root.querySelector('tbody tr:last-child'))).toContain('تازه ثبت شد');
      expect(text(root.querySelector('.tree-root[aria-current="true"]'))).toContain(
        'محصولات طبقه‌بندی‌نشده',
      );
    });

    it('turns to the page the new product is on', async () => {
      const many = Array.from({ length: 30 }, (_, index) =>
        aProduct({ ...FTP, id: `p${index}`, fullCode: `01/02/01/${index + 10}` }),
      );
      const last = { ...registered, fullCode: '01/02/01/99' };
      const { fixture, root } = await openPage({ products: many });
      answerDialogs(new Map([[ProductFormDialog, last]]));
      button(root, 'محصول جدید')!.click();
      answer({ products: [...many, last] });
      await fixture.whenStable();

      expect(names(root).at(-1)).toBe(last.fullName);
    });

    it('offers the new product’s MI to a role that manages them, and re-reads the MIs', async () => {
      const { fixture, root } = await openPage();
      const open = answerDialogs(
        new Map<unknown, unknown>([
          [ProductFormDialog, registered],
          [OfferDialog, true],
          [MiFormDialog, anMi({ productId: 'new' })],
        ]),
      );
      button(root, 'محصول جدید')!.click();
      answer({ products: [...PRODUCTS, registered] });
      await fixture.whenStable();

      expect(open.mock.calls.map(([dialog]) => dialog).slice(0, 3)).toEqual([
        ProductFormDialog,
        OfferDialog,
        MiFormDialog,
      ]);
      expect(open.mock.calls[2][1]?.data).toMatchObject({
        lockedProductId: 'new',
        products: [registered],
      });
    });

    // A bare `mat-dialog-close` closes with '', Escape and the backdrop with undefined.
    it.each([
      ['«انصراف» or ×', ''],
      ['Escape', undefined],
    ])('stays as it was when the product form is closed with %s', async (_way, closedWith) => {
      const { fixture, root } = await openPage();
      await click(fixture, folderNode(root, 'شبکه'));
      await search(fixture, 'utp');
      const before = names(root);
      const open = answerDialogs(new Map([[ProductFormDialog, closedWith]]));
      button(root, 'محصول جدید')!.click();
      tick();

      expect(open.mock.calls.map(([dialog]) => dialog)).toEqual([ProductFormDialog]);
      await fixture.whenStable();
      expect(path(root)).toEqual(['تمام محصولات', 'شبکه']);
      expect(root.querySelector<HTMLInputElement>('app-table-search input')?.value).toBe('utp');
      expect(names(root)).toEqual(before);
    });

    it('offers no standard BOM when the new product’s MI form is cancelled', async () => {
      const { fixture, root } = await openPage();
      const open = answerDialogs(
        new Map<unknown, unknown>([
          [ProductFormDialog, registered],
          [OfferDialog, true],
          [MiFormDialog, ''],
        ]),
      );
      button(root, 'محصول جدید')!.click();
      answer({ products: [...PRODUCTS, registered] });
      await fixture.whenStable();

      expect(open.mock.calls.map(([dialog]) => dialog)).toEqual([
        ProductFormDialog,
        OfferDialog,
        MiFormDialog,
      ]);
    });

    it('marks an edited product’s row, focus back on its menu', async () => {
      const { fixture, root } = await openPage();
      const open = answerDialogs(new Map([[ProductFormDialog, true]]));
      await chooseRowAction(fixture, UTP.fullName, 'ویرایش');
      expect(open).toHaveBeenCalledWith(ProductFormDialog, {
        data: { mode: 'edit', product: UTP },
        restoreFocus: button(root, `گزینه‌های ${UTP.fullName}`),
      });
      const renamed = { ...UTP, fullName: 'شبکه UTP تازه' };
      answer({ products: [renamed, FTP, COAX, NYY] });
      await fixture.whenStable();

      expect(text(root.querySelector('tbody tr'))).toContain('ویرایش شد');
      expect(text(root.querySelector('.list-note'))).toContain('«شبکه UTP تازه» ویرایش شد');
    });

    it('says so when the edited product left the searched list', async () => {
      const { fixture, root } = await openPage();
      await search(fixture, 'UTP');
      answerDialogs(new Map([[ProductFormDialog, true]]));
      await chooseRowAction(fixture, UTP.fullName, 'ویرایش');
      answer({ products: [{ ...UTP, fullName: 'کابل دیگر' }, FTP, COAX, NYY] });
      await fixture.whenStable();

      expect(text(root.querySelector('.list-note'))).toContain('در فهرست نیست');
    });

    it('defines a similar product from a row', async () => {
      const { fixture } = await openPage();
      const open = answerDialogs(new Map());
      await chooseRowAction(fixture, UTP.fullName, 'تعریف محصول مشابه');

      expect(open.mock.calls[0][1]?.data).toEqual({ mode: 'create', source: UTP });
    });

    it('shows the page before once the last row of the last page is deleted', async () => {
      const many = Array.from({ length: 26 }, (_, index) =>
        aProduct({
          ...UTP,
          id: `p${index}`,
          fullName: `کابل ${index}`,
          fullCode: `01/${index + 10}`,
        }),
      );
      const { fixture, root } = await openPage({ products: many });
      await click(fixture, root.querySelector<HTMLElement>('.mat-mdc-paginator-navigation-next')!);
      expect(names(root)).toEqual(['کابل 25']);

      answerDialogs(new Map([[ConfirmDeleteProductDialog, true]]));
      await chooseRowAction(fixture, 'کابل 25', 'حذف');
      answer({ products: many.slice(0, 25) });
      await fixture.whenStable();

      expect(names(root)).toHaveLength(25);
    });

    describe('over several pages', () => {
      const many = Array.from({ length: 60 }, (_, index) =>
        aProduct({
          ...UTP,
          id: `p${index}`,
          fullName: `کابل ${index}`,
          fullCode: `01/${index + 10}`,
        }),
      );

      /** The second page, with a product on it just edited. */
      async function editOnSecondPage(after: readonly AppProduct[]) {
        const opened = await openPage({ products: many });
        const { fixture, root } = opened;
        await search(fixture, 'کابل');
        await click(
          fixture,
          root.querySelector<HTMLElement>('.mat-mdc-paginator-navigation-next')!,
        );
        answerDialogs(
          new Map<unknown, unknown>([
            [ProductFormDialog, true],
            [ConfirmDeleteProductDialog, true],
          ]),
        );
        await chooseRowAction(fixture, 'کابل 30', 'ویرایش');
        answer({ products: after });
        await fixture.whenStable();
        return opened;
      }

      it('stays on the page once the product just edited there is deleted', async () => {
        const { fixture, root } = await editOnSecondPage(many);
        await chooseRowAction(fixture, 'کابل 30', 'حذف');
        answer({ products: many.filter(({ id }) => id !== 'p30') });
        await fixture.whenStable();

        expect(names(root)[0]).toBe('کابل 25');
      });

      it('stays on the page once an edit takes the product out of the results', async () => {
        const { root } = await editOnSecondPage(
          many.map((product) => (product.id === 'p30' ? { ...product, fullName: 'سیم' } : product)),
        );

        expect(names(root)[0]).toBe('کابل 25');
      });
    });

    it('moves focus to «محصول جدید» once a row is deleted', async () => {
      const { fixture, root } = await openPage();
      // Answered once the row's menu is closed, which takes focus back to its button.
      const closed = new Subject<true>();
      vi.spyOn(TestBed.inject(MatDialog), 'open').mockReturnValue({
        afterClosed: () => closed,
      } as unknown as MatDialogRef<unknown, unknown>);
      await chooseRowAction(fixture, UTP.fullName, 'حذف');
      await fixture.whenStable();
      closed.next(true);
      answer({ products: [FTP, COAX, NYY] });
      await fixture.whenStable();

      expect(document.activeElement).toBe(button(root, 'محصول جدید'));
    });

    it('says nothing of an earlier edit on the next visit', async () => {
      const { fixture } = await openPage();
      answerDialogs(new Map([[ProductFormDialog, true]]));
      await chooseRowAction(fixture, UTP.fullName, 'ویرایش');
      answer();
      await fixture.whenStable();

      const { root } = await comeBack(fixture);

      expect(text(root.querySelector('.list-note'))).toBe('');
      expect(text(root.querySelector('tbody'))).not.toContain('ویرایش شد');
    });

    it('re-reads nothing when a dialog is cancelled', async () => {
      const { fixture } = await openPage();
      answerDialogs(new Map());
      await chooseRowAction(fixture, UTP.fullName, 'حذف');

      // `verify()` in `afterEach` would find a read.
      expect(names(fixture.nativeElement as HTMLElement)).toHaveLength(4);
    });
  });
});
