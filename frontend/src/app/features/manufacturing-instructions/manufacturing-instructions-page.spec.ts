import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  columnTexts,
  manyRecords,
  nextPage,
  numbers,
  paginator,
  resultCount,
  searchFor,
} from '../../ui/paged-rows/testing/paged-list';
import { Role } from '../../api/model';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { OfferDialog } from '../../ui/offer-dialog/offer-dialog';
import { StandardBomFormDialog } from '../standard-boms/standard-bom-form-dialog';
import { ConfirmDeleteMiDialog } from './confirm-delete-mi-dialog';
import { ManufacturingInstructionsPage } from './manufacturing-instructions-page';
import { MiFormDialog } from './mi-form-dialog';
import { STANDARD_BOM_OFFER } from './mi-offers';
import {
  COMPONENTS,
  MATERIALS,
  MI,
  miReadModel,
  OTHER_PRODUCT,
  PRODUCT,
} from './testing/mi-fixtures';

const OTHER_MI = {
  ...MI,
  id: 'mi-2',
  miCode: 'MI-200',
  standardLength: 1000,
  productId: 'p2',
  productName: 'کابل UTP',
  productCode: null,
};

const LIST = '/api/manufacturing-instructions';

function tick(): void {
  TestBed.inject(ApplicationRef).tick();
}

/** Opens the page as `role` with the MIs answered — and, for a writer, the catalog its form picks
 * from. */
async function openPage(
  role: Role = Role.management,
  mis: unknown[] = [miReadModel(), miReadModel(OTHER_MI)],
) {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting()],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  await signInAs(role, httpMock);
  const fixture = TestBed.createComponent(ManufacturingInstructionsPage);
  tick();
  httpMock.expectOne({ method: 'GET', url: LIST }).flush({ items: mis });
  if (role !== Role.reporter && role !== Role.qc_inspector) {
    httpMock.expectOne({ method: 'GET', url: '/api/products' }).flush([PRODUCT, OTHER_PRODUCT]);
    httpMock.expectOne({ method: 'GET', url: '/api/components' }).flush(COMPONENTS);
    httpMock.expectOne({ method: 'GET', url: '/api/materials' }).flush(MATERIALS);
  }
  await fixture.whenStable();
  return { fixture, httpMock, root: fixture.nativeElement as HTMLElement };
}

function buttonWithText(root: ParentNode, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

function menuButton(root: HTMLElement, miCode: string): HTMLButtonElement | null {
  return root.querySelector(`[aria-label="عملیات بیشتر برای ${miCode}"]`);
}

function menuItems(): string[] {
  return Array.from(document.body.querySelectorAll('[role="menuitem"]')).map(
    (item) => item.textContent?.trim() ?? '',
  );
}

function chooseRowAction(root: HTMLElement, miCode: string, action: string): void {
  menuButton(root, miCode)?.click();
  tick();
  Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'))
    .find((item) => item.textContent?.trim() === action)
    ?.click();
}

function answerDialogs(answers: Map<unknown, unknown>) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockImplementation(
      (component: unknown) =>
        ({ afterClosed: () => of(answers.get(component)) }) as MatDialogRef<unknown, unknown>,
    );
}

describe('ManufacturingInstructionsPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
    document.body.querySelectorAll('.cdk-overlay-container').forEach((node) => node.remove());
  });

  it('is headed «مدیریت روش‌های تولید (MI)»', async () => {
    const { root } = await openPage();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('مدیریت روش‌های تولید (MI)');
  });

  // Issue #167: one name for the MI — «روش تولید (MI)» on labels, never «دستور ساخت».
  it('describes an MI without «دستور ساخت» and offers «افزودن روش تولید (MI)»', async () => {
    const { root } = await openPage();

    expect(root.querySelector('.page-header__description')?.textContent?.trim()).toBe(
      'برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه',
    );
    expect(buttonWithText(root, 'افزودن روش تولید (MI)')).toBeDefined();
    expect(root.textContent).not.toContain('دستور ساخت');
  });

  it('lists every MI: its code, product, product code and standard length', async () => {
    const { root } = await openPage();

    const headers = Array.from(root.querySelectorAll('th')).map((cell) => cell.textContent?.trim());
    const rows = Array.from(root.querySelectorAll('tbody tr')).map((row) =>
      Array.from(row.querySelectorAll('td'))
        .slice(0, 4)
        .map((cell) => cell.textContent?.trim()),
    );
    expect(headers).toEqual(['کد MI', 'محصول', 'کد محصول', 'متراژ استاندارد', 'عملیات']);
    expect(rows).toEqual([
      ['MI-100', 'کابل NYY', '02/7', '۵۰۰'],
      ['MI-200', 'کابل UTP', '-', '۱٬۰۰۰'],
    ]);
  });

  // An MI code titles each card, so `styles/_stacked-table.scss` shows «کد MI» beside it.
  it('labels its card title on a phone', async () => {
    const { root } = await openPage();

    expect(root.querySelector('table')?.classList).toContain('table--labelled-title');
  });

  it('narrows the list by MI code or product', async () => {
    const { fixture, root } = await openPage();
    const search = root.querySelector<HTMLInputElement>('app-table-search input')!;

    search.value = 'UTP';
    search.dispatchEvent(new Event('input'));
    await fixture.whenStable();

    expect(Array.from(root.querySelectorAll('tbody tr'))).toHaveLength(1);
    expect(root.querySelector('tbody td')?.textContent?.trim()).toBe('MI-200');
  });

  it('says when no MI is registered', async () => {
    const { root } = await openPage(Role.management, []);

    expect(root.textContent).toContain('هیچ روش تولیدی ثبت نشده است.');
  });

  it('offers a row’s actions in its «عملیات بیشتر» menu', async () => {
    const { root } = await openPage(Role.system_admin);

    menuButton(root, 'MI-100')?.click();
    tick();

    expect(menuItems()).toEqual([
      'ویرایش',
      'تعریف روش تولید (MI) مشابه',
      'تعریف آنالیز استاندارد',
      'حذف',
    ]);
  });

  it('opens the registration form with the catalog to pick from, and re-reads once registered', async () => {
    const { fixture, httpMock, root } = await openPage();
    const open = answerDialogs(new Map<unknown, unknown>([[MiFormDialog, MI]]));

    buttonWithText(root, 'افزودن روش تولید (MI)')?.click();
    tick();

    expect(open).toHaveBeenCalledWith(MiFormDialog, {
      data: {
        mode: 'create',
        products: [PRODUCT, OTHER_PRODUCT],
        components: COMPONENTS,
        materials: MATERIALS,
      },
    });
    httpMock.expectOne({ method: 'GET', url: LIST }).flush({ items: [miReadModel()] });
    await fixture.whenStable();
  });

  it('offers the new MI’s standard BOM, the MI fixed in its form', async () => {
    const { fixture, httpMock, root } = await openPage();
    const open = answerDialogs(
      new Map<unknown, unknown>([
        [MiFormDialog, MI],
        [OfferDialog, true],
      ]),
    );

    buttonWithText(root, 'افزودن روش تولید (MI)')?.click();
    tick();
    httpMock.expectOne({ method: 'GET', url: LIST }).flush({ items: [miReadModel()] });
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(OfferDialog, { data: STANDARD_BOM_OFFER });
    expect(open).toHaveBeenCalledWith(StandardBomFormDialog, {
      data: { mode: 'create', mis: [MI], lockedMiId: 'mi-1' },
    });
  });

  // A bare `mat-dialog-close` closes with '', Escape and the backdrop with undefined.
  it.each([
    ['«انصراف» or ×', ''],
    ['Escape', undefined],
  ])('does not offer a standard BOM when the form is closed with %s', async (_way, closedWith) => {
    const { root } = await openPage();
    const open = answerDialogs(new Map([[MiFormDialog, closedWith]]));

    buttonWithText(root, 'افزودن روش تولید (MI)')?.click();
    tick();

    expect(open.mock.calls.map(([component]) => component)).toEqual([MiFormDialog]);
  });

  it('does not offer a standard BOM when a similar MI is cancelled', async () => {
    const { root } = await openPage();
    const open = answerDialogs(new Map([[MiFormDialog, '']]));

    chooseRowAction(root, 'MI-100', 'تعریف روش تولید (MI) مشابه');
    tick();

    expect(open.mock.calls.map(([component]) => component)).toEqual([MiFormDialog]);
  });

  it('edits an MI from its row, focus back on the row’s menu button, and re-reads once saved', async () => {
    const { fixture, httpMock, root } = await openPage();
    const open = answerDialogs(new Map<unknown, unknown>([[MiFormDialog, true]]));

    chooseRowAction(root, 'MI-100', 'ویرایش');
    tick();

    expect(open).toHaveBeenCalledWith(MiFormDialog, {
      data: {
        mode: 'edit',
        mi: MI,
        products: [PRODUCT, OTHER_PRODUCT],
        components: COMPONENTS,
        materials: MATERIALS,
      },
      restoreFocus: menuButton(root, 'MI-100'),
    });
    httpMock.expectOne({ method: 'GET', url: LIST }).flush({ items: [miReadModel()] });
    await fixture.whenStable();
  });

  it('defines a similar MI from a row as a pre-filled registration', async () => {
    const { root } = await openPage();
    const open = answerDialogs(new Map());

    chooseRowAction(root, 'MI-100', 'تعریف روش تولید (MI) مشابه');
    tick();

    expect(open).toHaveBeenCalledWith(MiFormDialog, {
      data: {
        mode: 'create',
        source: MI,
        products: [PRODUCT, OTHER_PRODUCT],
        components: COMPONENTS,
        materials: MATERIALS,
      },
      restoreFocus: menuButton(root, 'MI-100'),
    });
  });

  it('defines a standard BOM for the row’s MI', async () => {
    const { root } = await openPage();
    const open = answerDialogs(new Map());

    chooseRowAction(root, 'MI-100', 'تعریف آنالیز استاندارد');
    tick();

    expect(open).toHaveBeenCalledWith(StandardBomFormDialog, {
      data: { mode: 'create', mis: [MI], lockedMiId: 'mi-1' },
      restoreFocus: menuButton(root, 'MI-100'),
    });
  });

  it('confirms a delete, then re-reads and puts focus on «افزودن روش تولید (MI)»', async () => {
    const { fixture, httpMock, root } = await openPage();
    // Answered once the menu has closed, as a real confirmation is.
    const answer = new Subject<boolean>();
    const open = vi
      .spyOn(TestBed.inject(MatDialog), 'open')
      .mockReturnValue({ afterClosed: () => answer } as unknown as MatDialogRef<unknown, unknown>);

    chooseRowAction(root, 'MI-100', 'حذف');
    tick();
    await fixture.whenStable();
    answer.next(true);
    answer.complete();
    tick();

    expect(open).toHaveBeenCalledWith(ConfirmDeleteMiDialog, {
      data: { mi: MI },
      restoreFocus: menuButton(root, 'MI-100'),
    });
    httpMock.expectOne({ method: 'GET', url: LIST }).flush({ items: [miReadModel(OTHER_MI)] });
    await fixture.whenStable();
    expect(document.activeElement).toBe(buttonWithText(root, 'افزودن روش تولید (MI)'));
  });

  it('lists the MIs for a reader, offering no write action', async () => {
    const { root } = await openPage(Role.reporter);

    expect(root.textContent).toContain('MI-100');
    expect(buttonWithText(root, 'افزودن روش تولید (MI)')).toBeUndefined();
    expect(menuButton(root, 'MI-100')).toBeNull();
  });

  it('shows an access-denied message on a 403', async () => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    const httpMock = TestBed.inject(HttpTestingController);
    await signInAs(Role.reporter, httpMock);
    const fixture = TestBed.createComponent(ManufacturingInstructionsPage);
    tick();
    httpMock
      .expectOne({ method: 'GET', url: LIST })
      .flush(null, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('[role="alert"]')?.textContent,
    ).toContain('شما دسترسی لازم برای مشاهده این بخش را ندارید.');
  });

  describe('pages', () => {
    const MANY_RECORDS = manyRecords((n) =>
      miReadModel({ ...MI, id: `mi-${n}`, miCode: `MI-${n}` }),
    );
    const keys = (from: number, to: number) => numbers(from, to).map((n) => `MI-${n}`);

    const loadedWith = (mis: unknown[]) => openPage(Role.management, mis);

    it('shows the first 20 in the API’s order, and the rest on the next page', async () => {
      const { fixture, root } = await loadedWith(MANY_RECORDS);

      expect(columnTexts(root, 'miCode')).toEqual(keys(1, 20));

      await nextPage(fixture, root);

      expect(columnTexts(root, 'miCode')).toEqual(keys(21, 25));
    });

    it('counts every result', async () => {
      const { root } = await loadedWith(MANY_RECORDS);

      expect(resultCount(root)).toBe('۲۵ نتیجه');
    });

    it('has no paginator for 10 records', async () => {
      const { root } = await loadedWith(MANY_RECORDS.slice(0, 10));

      expect(paginator(root)).toBeNull();
    });

    it('searches every page and shows the result from the first', async () => {
      const { fixture, root } = await loadedWith(MANY_RECORDS);
      await nextPage(fixture, root);

      await searchFor(fixture, root, 'MI-001');

      expect(columnTexts(root, 'miCode')).toEqual(keys(1, 1));
    });
  });
});
