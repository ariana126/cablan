import { Clipboard } from '@angular/cdk/clipboard';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { provideRouter } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { MiFormDialog } from '../manufacturing-instructions/mi-form-dialog';
import { MI } from '../manufacturing-instructions/testing/mi-fixtures';
import { StandardBomFormDialog } from '../standard-boms/standard-bom-form-dialog';
import { ConfirmDeleteFolderDialog } from './confirm-delete-folder-dialog';
import { ConfirmDeleteProductDialog } from './confirm-delete-product-dialog';
import { MoveTreeNodeDialog } from './move-tree-node-dialog';
import { OfferDialog } from '../../ui/offer-dialog/offer-dialog';
import { ProductDetailsDialog } from './product-details-dialog';
import { ProductFolderDialog } from './product-folder-dialog';
import { ProductFormDialog } from './product-form-dialog';
import { ProductsPage } from './products-page';

/** product-tree.feature's search outline: «شبکه › UTP › مس › LEGRAND» (02/03/04/07) and
 * «کواکسیال › RG6» (05/01), and at the root «کابل NYY», still coded tmp-1. */
const folders: AppProductFolder[] = [
  { id: 'net', parentId: null, name: 'شبکه', code: '02', fullName: 'شبکه', fullCode: '02' },
  {
    id: 'utp',
    parentId: 'net',
    name: 'UTP',
    code: '03',
    fullName: 'شبکه UTP',
    fullCode: '02/03',
  },
  {
    id: 'cu',
    parentId: 'utp',
    name: 'مس',
    code: '04',
    fullName: 'شبکه UTP مس',
    fullCode: '02/03/04',
  },
  {
    id: 'coax',
    parentId: null,
    name: 'کواکسیال',
    code: '05',
    fullName: 'کواکسیال',
    fullCode: '05',
  },
];

const product = (
  id: string,
  folderId: string | null,
  name: string,
  code: string,
  fullName: string,
  fullCode: string,
): AppProduct => ({
  id,
  folderId,
  name,
  naming: 'path',
  code,
  fullName,
  fullCode,
});

const products: AppProduct[] = [
  product('legrand', 'cu', 'LEGRAND', '07', 'شبکه UTP مس LEGRAND', '02/03/04/07'),
  product('rg6', 'coax', 'RG6', '01', 'کواکسیال RG6', '05/01'),
  product('nyy', null, 'کابل NYY', 'tmp-1', 'کابل NYY', 'tmp-1'),
];

const registeredComponents = [{ id: 'c1', name: 'پیچ شش‌گوش' }];
const registeredMaterials = [{ id: 'm1', name: 'میلگرد فولادی', code: 'RM-001' }];

/** The product `POST /api/products` answered with, as the create dialog closes with it. */
const registeredProduct = product('new', null, 'کابل تازه', '09', 'کابل تازه', '09');

function configure() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
}

function createPage() {
  const fixture = TestBed.createComponent(ProductsPage);
  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.inject(ApplicationRef).tick();

  httpMock.expectOne({ method: 'GET', url: '/api/components' }).flush(registeredComponents);
  httpMock.expectOne({ method: 'GET', url: '/api/materials' }).flush(registeredMaterials);

  return { fixture, httpMock, root: fixture.nativeElement as HTMLElement };
}

function setUp() {
  configure();
  return createPage();
}

async function setUpAs(role: Role) {
  configure();
  await signInAs(role, TestBed.inject(HttpTestingController));
  return createPage();
}

/** Answers the tree's two reads — on opening, and on every reload after a write. */
function flushTree(
  httpMock: HttpTestingController,
  withFolders: readonly AppProductFolder[] = folders,
  withProducts: readonly AppProduct[] = products,
): void {
  httpMock.expectOne({ method: 'GET', url: '/api/product-folders' }).flush(withFolders);
  httpMock.expectOne({ method: 'GET', url: '/api/products' }).flush(withProducts);
}

/** Opens the page with the tree answered and rendered. */
async function openPage(role?: Role) {
  const page = role === undefined ? setUp() : await setUpAs(role);
  flushTree(page.httpMock);
  await page.fixture.whenStable();
  return page;
}

function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

/** The names of the tree's nodes, in order — each `treeitem` is named by its own name. */
function shownNodes(root: HTMLElement): string[] {
  return Array.from(root.querySelectorAll('[role="tree"] [role="treeitem"]')).map(
    (node) => node.getAttribute('aria-label') ?? '',
  );
}

/** The «کد کامل» value of the named product's row. */
function fullCodeOf(root: HTMLElement, name: string): HTMLElement | null {
  return treeitem(root, name)?.querySelector<HTMLElement>('.tree-row__full-code bdi') ?? null;
}

function treeitem(root: HTMLElement, name: string): HTMLElement | null {
  return root.querySelector<HTMLElement>(`[role="treeitem"][aria-label="${name}"]`);
}

function buttonWithText(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

async function search(
  fixture: { whenStable(): Promise<unknown> },
  root: HTMLElement,
  term: string,
) {
  const box = root.querySelector<HTMLInputElement>('app-table-search input')!;
  box.value = term;
  box.dispatchEvent(new Event('input'));
  await fixture.whenStable();
  await fixture.whenStable();
}

function answerDialogs(answers: Map<unknown, unknown>) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockImplementation(
      (component: unknown) =>
        ({ afterClosed: () => of(answers.get(component)) }) as MatDialogRef<unknown, unknown>,
    );
}

function openedDialogs(openSpy: ReturnType<typeof answerDialogs>): unknown[] {
  return openSpy.mock.calls.map(([component]) => component);
}

function menuButton(root: HTMLElement, name: string): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>(`[aria-label="گزینه‌های ${name}"]`);
}

function menuItems(): string[] {
  return Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).map(
    (item) => item.textContent?.trim() ?? '',
  );
}

function chooseNodeAction(root: HTMLElement, name: string, action: string): void {
  menuButton(root, name)?.dispatchEvent(new Event('click'));
  tick();
  Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    .find((item) => item.textContent?.trim() === action)
    ?.dispatchEvent(new Event('click'));
}

describe('ProductsPage', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('the tree', () => {
    it('opens under its one level-one heading, the tree named «درخت محصولات»', async () => {
      const { root } = await openPage();

      expect(root.querySelectorAll('h1')).toHaveLength(1);
      expect(root.querySelector('h1')?.textContent?.trim()).toBe('مدیریت محصولات');
      expect(root.querySelector('[role="tree"]')?.getAttribute('aria-label')).toBe('درخت محصولات');
    });

    it('shows the root, its «tmp» code last, with everything below folded away', async () => {
      const { root } = await openPage();

      expect(shownNodes(root)).toEqual(['شبکه', 'کواکسیال', 'کابل NYY']);
      expect(treeitem(root, 'شبکه')?.getAttribute('aria-expanded')).toBe('false');
    });

    it('lists folders and products of one parent together, by code', async () => {
      const page = setUp();
      flushTree(page.httpMock, folders, [
        product('flat', null, 'کابل تخت', '03', 'کابل تخت', '03'),
        ...products,
      ]);
      await page.fixture.whenStable();

      expect(shownNodes(page.root)).toEqual(['شبکه', 'کابل تخت', 'کواکسیال', 'کابل NYY']);
    });

    it('shows a product with its own code and its full code, a folder with its code', async () => {
      const { root } = await openPage();

      expect(treeitem(root, 'کابل NYY')?.textContent).toContain('tmp-1');
      expect(treeitem(root, 'شبکه')?.textContent).toContain('02');
    });

    it('opens a folder to show what is in it', async () => {
      const { fixture, root } = await openPage();

      treeitem(root, 'شبکه')
        ?.querySelector<HTMLButtonElement>('[aria-label="باز کردن شبکه"]')
        ?.click();
      await fixture.whenStable();

      expect(shownNodes(root)).toEqual(['شبکه', 'UTP', 'کواکسیال', 'کابل NYY']);
      expect(treeitem(root, 'شبکه')?.getAttribute('aria-expanded')).toBe('true');
    });

    it('shows a product from before the tree, with no code yet, as «-»', async () => {
      const page = setUp();
      flushTree(page.httpMock, [], [{ ...products[2], code: null, fullCode: null }]);
      await page.fixture.whenStable();

      expect(treeitem(page.root, 'کابل NYY')?.textContent).toContain('-');
      expect(fullCodeOf(page.root, 'کابل NYY')?.textContent).toBe('-');
    });

    describe('a product’s full code (issue #140)', () => {
      async function openWithFullCode(fullCode: string) {
        const page = setUp();
        flushTree(page.httpMock, [], [product('x', null, 'کابل X', '04', 'کابل X', fullCode)]);
        await page.fixture.whenStable();
        return fullCodeOf(page.root, 'کابل X');
      }

      it('renders each segment on its own, a separator between each two', async () => {
        const fullCode = await openWithFullCode('02/03/04');

        expect(
          Array.from(fullCode?.querySelectorAll('.tree-row__code-segment') ?? []).map(
            (segment) => segment.textContent,
          ),
        ).toEqual(['02', '03', '04']);
        expect(
          Array.from(fullCode?.querySelectorAll('.tree-row__code-separator') ?? []).map(
            (separator) => separator.textContent,
          ),
        ).toEqual(['/', '/']);
      });

      it('keeps its text exactly the code — the spacing is styling, not characters', async () => {
        const fullCode = await openWithFullCode('02/03/04');

        expect(fullCode?.textContent).toBe('02/03/04');
      });

      it('isolates the code left to right inside the RTL page', async () => {
        const fullCode = await openWithFullCode('02/03/04');

        expect(fullCode?.tagName).toBe('BDI');
        expect(fullCode?.getAttribute('dir')).toBe('ltr');
      });

      it('shows a single-segment code with no separator', async () => {
        const fullCode = await openWithFullCode('tmp-1');

        expect(fullCode?.textContent).toBe('tmp-1');
        expect(fullCode?.querySelector('.tree-row__code-separator')).toBeNull();
      });
    });

    it('says when nothing is registered', async () => {
      const page = setUp();
      flushTree(page.httpMock, [], []);
      await page.fixture.whenStable();

      expect(page.root.textContent).toContain('هیچ پوشه یا محصولی ثبت نشده است.');
      expect(page.root.querySelector('[role="tree"]')).toBeNull();
    });

    it('shows an access-denied message on a 403', async () => {
      const page = setUp();
      page.httpMock
        .expectOne('/api/product-folders')
        .flush({ title: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
      page.httpMock.expectOne('/api/products').flush(products);
      await page.fixture.whenStable();

      expect(page.root.querySelector('[role="alert"]')?.textContent).toContain('دسترسی');
      expect(buttonWithText(page.root, 'محصول جدید')).toBeUndefined();
    });

    it('offers a retry for any other failure', async () => {
      const page = setUp();
      page.httpMock
        .expectOne('/api/product-folders')
        .flush(null, { status: 500, statusText: 'Server Error' });
      page.httpMock.expectOne('/api/products').flush(products);
      await page.fixture.whenStable();

      buttonWithText(page.root, 'تلاش دوباره')?.dispatchEvent(new Event('click'));
      tick();
      flushTree(page.httpMock);
      await page.fixture.whenStable();

      expect(shownNodes(page.root)).toEqual(['شبکه', 'کواکسیال', 'کابل NYY']);
    });
  });

  describe('searching the tree (R13)', () => {
    it.each([
      ['LEGRAND', ['شبکه', 'UTP', 'مس', 'LEGRAND']],
      ['UTP مس', ['شبکه', 'UTP', 'مس', 'LEGRAND']],
      ['03/04', ['شبکه', 'UTP', 'مس', 'LEGRAND']],
      ['RG6', ['کواکسیال', 'RG6']],
      ['TMP', ['کابل NYY']],
    ])('shows only what «%s» matches, its folders opened', async (term, expected) => {
      const { fixture, root } = await openPage();

      await search(fixture, root, term);

      expect(shownNodes(root)).toEqual(expected);
    });

    it('is a text box named «جستجو در محصولات»', async () => {
      const { root } = await openPage();

      const box = root.querySelector<HTMLInputElement>('app-table-search input');
      expect(box?.getAttribute('type')).toBe('text');
      expect(root.querySelector(`label[for="${box?.id}"]`)?.textContent?.trim()).toBe(
        'جستجو در محصولات',
      );
    });

    it('says nothing matched, and clears the search on request', async () => {
      const { fixture, root } = await openPage();
      await search(fixture, root, 'چیزی که نیست');

      expect(root.textContent).toContain('موردی یافت نشد');
      buttonWithText(root, 'پاک کردن جستجو')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(shownNodes(root)).toContain('کابل NYY');
    });
  });

  describe('folders', () => {
    it('opens «پوشه جدید» at the root and reloads the tree once registered', async () => {
      const { fixture, httpMock, root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map([[ProductFolderDialog, true]]));

      buttonWithText(root, 'پوشه جدید')?.dispatchEvent(new Event('click'));
      tick();

      expect(openSpy).toHaveBeenCalledWith(ProductFolderDialog, {
        data: { mode: 'create', parent: null },
      });
      flushTree(httpMock);
      await fixture.whenStable();
    });

    it('offers a folder’s own menu', async () => {
      const { root } = await openPage(Role.system_admin);

      menuButton(root, 'شبکه')?.dispatchEvent(new Event('click'));
      tick();

      expect(menuItems()).toEqual([
        'پوشه جدید در اینجا',
        'محصول جدید در اینجا',
        'ویرایش',
        'انتقال',
        'حذف',
      ]);
    });

    it('registers a folder inside the one its menu was opened on, focus back on that menu', async () => {
      const { fixture, httpMock, root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map([[ProductFolderDialog, true]]));

      chooseNodeAction(root, 'شبکه', 'پوشه جدید در اینجا');
      tick();

      expect(openSpy).toHaveBeenCalledWith(ProductFolderDialog, {
        data: { mode: 'create', parent: folders[0] },
        restoreFocus: menuButton(root, 'شبکه'),
      });
      flushTree(httpMock);
      await fixture.whenStable();
      await fixture.whenStable();

      expect(treeitem(root, 'شبکه')?.getAttribute('aria-expanded')).toBe('true');
    });

    it('opens a product form in the folder for «محصول جدید در اینجا»', async () => {
      const { root } = await openPage();
      const openSpy = answerDialogs(new Map());

      chooseNodeAction(root, 'شبکه', 'محصول جدید در اینجا');

      expect(openSpy).toHaveBeenCalledWith(ProductFormDialog, {
        data: {
          mode: 'create',
          folderId: 'net',
          folders,
        },
        restoreFocus: menuButton(root, 'شبکه'),
      });
    });

    it('edits a folder and reloads', async () => {
      const { fixture, httpMock, root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map([[ProductFolderDialog, true]]));

      chooseNodeAction(root, 'کواکسیال', 'ویرایش');
      tick();

      expect(openSpy).toHaveBeenCalledWith(ProductFolderDialog, {
        data: { mode: 'edit', folder: folders[3] },
        restoreFocus: menuButton(root, 'کواکسیال'),
      });
      flushTree(httpMock);
      await fixture.whenStable();
    });

    it('moves a folder, given every folder to choose from', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      chooseNodeAction(root, 'کواکسیال', 'انتقال');

      expect(openSpy).toHaveBeenCalledWith(MoveTreeNodeDialog, {
        data: { kind: 'folder', folder: folders[3], folders },
        restoreFocus: menuButton(root, 'کواکسیال'),
      });
    });

    it('confirms deleting a folder, and reloads once deleted', async () => {
      const { fixture, httpMock, root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map([[ConfirmDeleteFolderDialog, true]]));

      chooseNodeAction(root, 'کواکسیال', 'حذف');
      tick();

      expect(openSpy).toHaveBeenCalledWith(ConfirmDeleteFolderDialog, {
        data: { folder: folders[3] },
        restoreFocus: menuButton(root, 'کواکسیال'),
      });
      flushTree(httpMock);
      await fixture.whenStable();
    });

    it('reloads nothing when a folder dialog is cancelled', async () => {
      const { fixture, httpMock, root } = await openPage(Role.system_admin);
      answerDialogs(new Map([[ConfirmDeleteFolderDialog, false]]));

      chooseNodeAction(root, 'کواکسیال', 'حذف');
      tick();
      await fixture.whenStable();

      httpMock.expectNone('/api/product-folders');
    });
  });

  describe('products', () => {
    it('offers a product’s own menu', async () => {
      const { root } = await openPage(Role.system_admin);

      menuButton(root, 'کابل NYY')?.dispatchEvent(new Event('click'));
      tick();

      expect(menuItems()).toEqual(['ویرایش', 'انتقال', 'تعریف محصول مشابه', 'کپی شناسه', 'حذف']);
    });

    it('opens «محصول جدید» at the root, and reloads the tree once registered', async () => {
      const { fixture, httpMock, root } = await openPage(Role.reporter);
      const openSpy = answerDialogs(new Map([[ProductFormDialog, registeredProduct]]));

      buttonWithText(root, 'محصول جدید')?.dispatchEvent(new Event('click'));
      tick();

      expect(openSpy).toHaveBeenCalledWith(ProductFormDialog, {
        data: {
          mode: 'create',
          folders,
        },
      });
      flushTree(httpMock, folders, [...products, registeredProduct]);
      await fixture.whenStable();

      expect(shownNodes(root)).toContain('کابل تازه');
    });

    it('edits a product', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      chooseNodeAction(root, 'کابل NYY', 'ویرایش');

      expect(openSpy).toHaveBeenCalledWith(ProductFormDialog, {
        data: {
          mode: 'edit',
          product: products[2],
          canMove: true,
          folders,
        },
        restoreFocus: menuButton(root, 'کابل NYY'),
      });
    });

    it('moves a product', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      chooseNodeAction(root, 'کابل NYY', 'انتقال');

      expect(openSpy).toHaveBeenCalledWith(MoveTreeNodeDialog, {
        data: { kind: 'product', product: products[2], folders },
        restoreFocus: menuButton(root, 'کابل NYY'),
      });
    });

    it('defines a similar product from the source, in its folder (R12)', async () => {
      const { fixture, root } = await openPage();
      await search(fixture, root, 'LEGRAND');
      const openSpy = answerDialogs(new Map());

      chooseNodeAction(root, 'LEGRAND', 'تعریف محصول مشابه');

      expect(openSpy).toHaveBeenCalledWith(ProductFormDialog, {
        data: {
          mode: 'create',
          source: products[0],
          folders,
        },
        restoreFocus: menuButton(root, 'LEGRAND'),
      });
    });

    it('confirms deleting a product', async () => {
      const { root } = await openPage();
      const openSpy = answerDialogs(new Map());

      chooseNodeAction(root, 'کابل NYY', 'حذف');

      expect(openSpy).toHaveBeenCalledWith(ConfirmDeleteProductDialog, {
        data: { product: products[2] },
        restoreFocus: menuButton(root, 'کابل NYY'),
      });
    });

    it('copies a product’s id', async () => {
      const { root } = await openPage();
      vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue(
        {} as MatSnackBarRef<TextOnlySnackBar>,
      );
      vi.spyOn(TestBed.inject(MatSnackBar), 'openFromComponent').mockReturnValue(
        {} as MatSnackBarRef<unknown>,
      );
      const copy = vi.spyOn(TestBed.inject(Clipboard), 'copy').mockReturnValue(true);

      chooseNodeAction(root, 'کابل NYY', 'کپی شناسه');

      expect(copy).toHaveBeenCalledWith('nyy');
    });
  });

  // Issue #139: a product's row opens its details, from which it is edited or a similar one
  // defined — through the same dialogs as the row's menu.
  describe('a product’s details (issue #139)', () => {
    it('opens on a click on the product’s row, back to that row once closed', async () => {
      const { fixture, root } = await openPage(Role.management);
      await search(fixture, root, 'LEGRAND');
      const openSpy = answerDialogs(new Map());

      treeitem(root, 'LEGRAND')?.querySelector<HTMLElement>('.tree-row__name')?.click();

      expect(openSpy).toHaveBeenCalledWith(ProductDetailsDialog, {
        data: { product: products[0], folderName: 'شبکه UTP مس', canManage: true },
        restoreFocus: treeitem(root, 'LEGRAND'),
      });
    });

    it('names the root as the folder of a product filed there', async () => {
      const { root } = await openPage(Role.factory_manager);
      const openSpy = answerDialogs(new Map());

      treeitem(root, 'کابل NYY')?.click();

      expect(openSpy).toHaveBeenCalledWith(ProductDetailsDialog, {
        data: { product: products[2], folderName: null, canManage: true },
        restoreFocus: treeitem(root, 'کابل NYY'),
      });
    });

    it('opens on Enter while the product’s tree item has focus', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      const item = treeitem(root, 'کابل NYY')!;
      item.focus();
      item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));

      expect(openedDialogs(openSpy)).toEqual([ProductDetailsDialog]);
    });

    it('does not open from the row’s own «گزینه‌های …» button', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      menuButton(root, 'کابل NYY')?.click();
      tick();

      expect(openedDialogs(openSpy)).toEqual([]);
    });

    it('does not open for a folder’s row', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      treeitem(root, 'شبکه')?.click();

      expect(openedDialogs(openSpy)).toEqual([]);
    });

    it('edits the product when «ویرایش» is chosen, focus back on its row', async () => {
      const { root } = await openPage(Role.management);
      const openSpy = answerDialogs(new Map([[ProductDetailsDialog, 'edit']]));

      treeitem(root, 'کابل NYY')?.click();

      expect(openSpy).toHaveBeenLastCalledWith(ProductFormDialog, {
        data: {
          mode: 'edit',
          product: products[2],
          canMove: false,
          folders,
        },
        restoreFocus: treeitem(root, 'کابل NYY'),
      });
    });

    it('defines a similar product when «تعریف محصول مشابه» is chosen', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map([[ProductDetailsDialog, 'duplicate']]));

      treeitem(root, 'کابل NYY')?.click();

      expect(openSpy).toHaveBeenLastCalledWith(ProductFormDialog, {
        data: {
          mode: 'create',
          source: products[2],
          folders,
        },
        restoreFocus: treeitem(root, 'کابل NYY'),
      });
    });

    it('opens nothing more when the details are just closed', async () => {
      const { root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map());

      treeitem(root, 'کابل NYY')?.click();

      expect(openedDialogs(openSpy)).toEqual([ProductDetailsDialog]);
    });
  });

  // Issue #137: the tree's structure is the System Admin's alone. Management and the Factory
  // Manager keep the tree, the search and every product action but a move.
  describe.each([Role.management, Role.factory_manager])(
    'the tree’s structure, for %s (issue #137)',
    (role) => {
      it('offers «محصول جدید» but not «پوشه جدید»', async () => {
        const { root } = await openPage(role);

        expect(buttonWithText(root, 'محصول جدید')).toBeDefined();
        expect(buttonWithText(root, 'پوشه جدید')).toBeUndefined();
      });

      it('offers a folder’s menu with only «محصول جدید در اینجا»', async () => {
        const { root } = await openPage(role);

        menuButton(root, 'شبکه')?.dispatchEvent(new Event('click'));
        tick();

        expect(menuItems()).toEqual(['محصول جدید در اینجا']);
      });

      it('offers a product’s menu without «انتقال»', async () => {
        const { root } = await openPage(role);

        menuButton(root, 'کابل NYY')?.dispatchEvent(new Event('click'));
        tick();

        expect(menuItems()).toEqual(['ویرایش', 'تعریف محصول مشابه', 'کپی شناسه', 'حذف']);
      });

      it('edits a product with no move offered', async () => {
        const { root } = await openPage(role);
        const openSpy = answerDialogs(new Map());

        chooseNodeAction(root, 'کابل NYY', 'ویرایش');

        expect(openSpy).toHaveBeenCalledWith(ProductFormDialog, {
          data: {
            mode: 'edit',
            product: products[2],
            canMove: false,
            folders,
          },
          restoreFocus: menuButton(root, 'کابل NYY'),
        });
      });
    },
  );

  describe('offering an MI for the product just registered (MI design)', () => {
    async function register(role: Role, answers: Map<unknown, unknown>) {
      const page = await openPage(role);
      const openSpy = answerDialogs(answers);
      buttonWithText(page.root, 'محصول جدید')?.dispatchEvent(new Event('click'));
      tick();
      if (answers.get(ProductFormDialog) !== undefined) {
        flushTree(page.httpMock);
      }
      await page.fixture.whenStable();
      return openSpy;
    }

    it('asks once a role that manages MIs registers a product', async () => {
      const openSpy = await register(
        Role.management,
        new Map<unknown, unknown>([
          [ProductFormDialog, registeredProduct],
          [OfferDialog, false],
        ]),
      );

      expect(openedDialogs(openSpy)).toEqual([ProductFormDialog, OfferDialog]);
      expect(openSpy).toHaveBeenCalledWith(OfferDialog, {
        data: {
          question: 'محصول با موفقیت ثبت شد. آیا می‌خواهید برای این محصول روش تولید تعریف کنید؟',
          acceptLabel: 'بله، تعریف روش تولید',
        },
      });
    });

    it('opens the MI form with the new product locked when accepted', async () => {
      const openSpy = await register(
        Role.system_admin,
        new Map<unknown, unknown>([
          [ProductFormDialog, registeredProduct],
          [OfferDialog, true],
          [MiFormDialog, undefined],
        ]),
      );

      expect(openSpy).toHaveBeenCalledWith(MiFormDialog, {
        data: {
          mode: 'create',
          lockedProductId: 'new',
          products: [registeredProduct],
          components: registeredComponents,
          materials: registeredMaterials,
        },
      });
    });

    it('offers the standard BOM of the MI registered from it, its MI locked', async () => {
      const openSpy = await register(
        Role.system_admin,
        new Map<unknown, unknown>([
          [ProductFormDialog, registeredProduct],
          [OfferDialog, true],
          [MiFormDialog, MI],
          [StandardBomFormDialog, undefined],
        ]),
      );

      expect(openedDialogs(openSpy)).toEqual([
        ProductFormDialog,
        OfferDialog,
        MiFormDialog,
        OfferDialog,
        StandardBomFormDialog,
      ]);
      expect(openSpy).toHaveBeenCalledWith(StandardBomFormDialog, {
        data: { mode: 'create', mis: [MI], lockedMiId: 'mi-1' },
      });
    });

    it('does not ask a role that cannot manage MIs', async () => {
      const openSpy = await register(
        Role.qc_inspector,
        new Map<unknown, unknown>([[ProductFormDialog, registeredProduct]]),
      );

      expect(openedDialogs(openSpy)).toEqual([ProductFormDialog]);
    });

    it('does not ask when the product form was cancelled', async () => {
      const openSpy = await register(Role.system_admin, new Map());

      expect(openedDialogs(openSpy)).toEqual([ProductFormDialog]);
    });

    it('does not ask after an edit', async () => {
      const { fixture, httpMock, root } = await openPage(Role.system_admin);
      const openSpy = answerDialogs(new Map<unknown, unknown>([[ProductFormDialog, true]]));

      chooseNodeAction(root, 'کابل NYY', 'ویرایش');
      tick();
      flushTree(httpMock);
      await fixture.whenStable();

      expect(openedDialogs(openSpy)).toEqual([ProductFormDialog]);
    });
  });
});
