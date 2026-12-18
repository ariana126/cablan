import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';
import { provideRouter, Router } from '@angular/router';
import { EMPTY, of } from 'rxjs';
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
import { EquipmentQrSheet } from '../../core/qc/equipment-qr-sheet';
import { ConfirmDeleteEquipmentDialog } from './confirm-delete-equipment-dialog';
import { ConfirmRetireEquipmentDialog } from './confirm-retire-equipment-dialog';
import { EquipmentFormDialog } from './equipment-form-dialog';
import { EquipmentPage } from './equipment-page';
import { ReactivateEquipmentDialog } from './reactivate-equipment-dialog';

const EQUIPMENT = [
  { id: '1', name: 'اکسترودر 1', retired: false, activePlanItemCount: 0 },
  { id: '2', name: 'اکسترودر 2', retired: true, activePlanItemCount: 0 },
];

function setUp() {
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const fixture = TestBed.createComponent(EquipmentPage);
  TestBed.inject(ApplicationRef).tick();
  return {
    fixture,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

async function loaded(list = EQUIPMENT) {
  const context = setUp();
  context.httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(list);
  await context.fixture.whenStable();
  return context;
}

function stubDialog(result: unknown) {
  return vi
    .spyOn(TestBed.inject(MatDialog), 'open')
    .mockReturnValue({ afterClosed: () => of(result) } as MatDialogRef<unknown, unknown>);
}

function stubSnackBar(action: 'taken' | 'dismissed') {
  return vi.spyOn(TestBed.inject(MatSnackBar), 'open').mockReturnValue({
    onAction: () => (action === 'taken' ? of(undefined) : EMPTY),
  } as unknown as MatSnackBarRef<TextOnlySnackBar>);
}

function byLabel(root: HTMLElement, label: string): HTMLButtonElement | null {
  return root.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`);
}

function cellsOfRow(root: HTMLElement, index: number): string[] {
  return Array.from(root.querySelectorAll('tr.mat-mdc-row')[index].querySelectorAll('td')).map(
    (cell) => cell.textContent?.trim() ?? '',
  );
}

async function loadedAs(role: Role) {
  localStorage.clear();
  TestBed.configureTestingModule({
    providers: [provideHttpClient(), provideHttpClientTesting(), provideRouter([])],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  await signInAs(role, httpMock);
  const fixture = TestBed.createComponent(EquipmentPage);
  TestBed.inject(ApplicationRef).tick();
  httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
  await fixture.whenStable();
  return { fixture, httpMock, root: fixture.nativeElement as HTMLElement };
}

describe('EquipmentPage', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('opens with «مدیریت تجهیزات / دستگاه» as its heading', async () => {
    const { root } = await loaded();

    expect(root.querySelector('h1')?.textContent?.trim()).toBe('مدیریت تجهیزات / دستگاه');
  });

  it('shows a progress bar until the list arrives', () => {
    const { httpMock, root } = setUp();

    expect(root.querySelector('mat-progress-bar')).not.toBeNull();

    httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush([]);
  });

  it('lists each piece of equipment by name, a retired one marked as such', async () => {
    const { root } = await loaded();

    expect(cellsOfRow(root, 0).slice(0, 2)).toEqual(['اکسترودر 1', 'فعال']);
    expect(cellsOfRow(root, 1).slice(0, 2)).toEqual(['اکسترودر 2', 'کنار گذاشته شده']);
  });

  it('says so when nothing is registered yet', async () => {
    const { root } = await loaded([]);

    expect(root.textContent).toContain('هیچ تجهیزی ثبت نشده است.');
  });

  // Status is a word and an icon, never colour alone, and quieter than the name.
  it('draws each status as a pill with its own icon', async () => {
    const { root } = await loaded();

    const pills = Array.from(root.querySelectorAll('td app-equipment-status'));
    expect(pills.map((pill) => pill.textContent?.trim())).toEqual(['فعال', 'کنار گذاشته شده']);
    expect(pills.every((pill) => pill.querySelector('svg[aria-hidden="true"]') !== null)).toBe(
      true,
    );
    // A row's pill is no live region: a list of them would announce every row.
    expect(root.querySelector('td [role="status"]')).toBeNull();
  });

  it('opens the add dialog from «افزودن تجهیز» and reloads once one is registered', async () => {
    const { fixture, httpMock, root } = await loaded();
    const open = stubDialog({ id: '9' });

    Array.from(root.querySelectorAll('button'))
      .find((button) => button.textContent?.trim() === 'افزودن تجهیز')
      ?.click();
    TestBed.inject(ApplicationRef).tick();

    expect(open).toHaveBeenCalledWith(EquipmentFormDialog, { data: { mode: 'create' } });
    httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
    await fixture.whenStable();
  });

  it('opens the edit dialog from the row’s «ویرایش {name}»', async () => {
    const { fixture, root } = await loaded();
    const open = stubDialog(false);

    byLabel(root, 'ویرایش اکسترودر 1')?.click();
    await fixture.whenStable();

    expect(open).toHaveBeenCalledWith(EquipmentFormDialog, {
      data: { mode: 'edit', equipment: EQUIPMENT[0] },
    });
  });

  it('offers retiring in the row’s actions menu, behind a confirmation', async () => {
    const { fixture, httpMock, root } = await loaded();
    const open = stubDialog(true);

    const trigger = byLabel(root, 'عملیات بیشتر برای اکسترودر 1');
    trigger?.click();
    await fixture.whenStable();
    Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'))
      .find((item) => item.textContent?.trim() === 'کنار گذاشتن')
      ?.click();
    TestBed.inject(ApplicationRef).tick();

    // The menu item that opened it is gone once the menu closes, so focus is handed back to the
    // row's menu trigger rather than lost to <body>.
    expect(open).toHaveBeenCalledWith(ConfirmRetireEquipmentDialog, {
      data: { equipment: EQUIPMENT[0] },
      restoreFocus: trigger,
    });
    httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
    await fixture.whenStable();
  });

  // A retired piece of equipment can be neither renamed nor retired again.
  it('offers no actions on retired equipment', async () => {
    const { root } = await loaded();

    expect(byLabel(root, 'ویرایش اکسترودر 2')).toBeNull();
    expect(byLabel(root, 'عملیات بیشتر برای اکسترودر 2')).toBeNull();
  });

  describe('the way to each equipment’s folder', () => {
    const folderLink = (root: HTMLElement, name: string) =>
      root.querySelector<HTMLAnchorElement>(`a[aria-label="مشاهده پرونده فنی ${name}"]`);

    it('links every row, retired equipment included, to its folder', async () => {
      const { root } = await loadedAs(Role.technical_manager);

      expect(folderLink(root, 'اکسترودر 1')?.getAttribute('href')).toBe('/pm-plans/1');
      expect(folderLink(root, 'اکسترودر 2')?.getAttribute('href')).toBe('/pm-plans/2');
      // The visible words are the start of the accessible name (WCAG 2.5.3).
      expect(folderLink(root, 'اکسترودر 1')?.textContent?.trim()).toBe('مشاهده پرونده فنی');
    });

    it('offers no folder link to a role that cannot open the folders', async () => {
      const { root } = await loaded();

      expect(folderLink(root, 'اکسترودر 1')).toBeNull();
    });

    it('confirms a registration and offers the new equipment’s folder', async () => {
      const { fixture, httpMock, root } = await loadedAs(Role.technical_manager);
      stubDialog({ id: '9' });
      const snackBar = stubSnackBar('taken');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);

      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن تجهیز')
        ?.click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
      await fixture.whenStable();

      expect(snackBar).toHaveBeenCalledWith('تجهیز ثبت شد.', 'مشاهده پرونده فنی', {
        duration: 8000,
      });
      expect(navigate).toHaveBeenCalledWith(['/pm-plans', '9']);
    });

    it('stays on the list when the offer is not taken', async () => {
      const { fixture, httpMock, root } = await loadedAs(Role.technical_manager);
      stubDialog({ id: '9' });
      stubSnackBar('dismissed');
      const navigate = vi.spyOn(TestBed.inject(Router), 'navigate');

      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن تجهیز')
        ?.click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
      await fixture.whenStable();

      expect(navigate).not.toHaveBeenCalled();
    });

    it('confirms an edit without offering anything', async () => {
      const { fixture, httpMock, root } = await loadedAs(Role.technical_manager);
      stubDialog({ id: '1' });
      const snackBar = stubSnackBar('dismissed');

      byLabel(root, 'ویرایش اکسترودر 1')?.click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
      await fixture.whenStable();

      expect(snackBar).toHaveBeenCalledWith('تغییرات ذخیره شد.', undefined, { duration: 5000 });
    });
  });

  // Issue #119: the sticker an inspector scans, printed from the equipment's own row.
  describe('«دانلود QR تجهیز»', () => {
    const chooseMenuItem = (label: string) =>
      Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === label)
        ?.click();

    const stubSheet = () => vi.spyOn(TestBed.inject(EquipmentQrSheet), 'download');

    it('downloads the PDF of the row’s equipment', async () => {
      const { fixture, root } = await loadedAs(Role.technical_manager);
      const download = stubSheet().mockResolvedValue(undefined);

      byLabel(root, 'عملیات بیشتر برای اکسترودر 1')?.click();
      await fixture.whenStable();
      chooseMenuItem('دانلود QR تجهیز');
      await fixture.whenStable();

      expect(download).toHaveBeenCalledWith(EQUIPMENT[0]);
    });

    it('says so when the PDF could not be made', async () => {
      const { fixture, root } = await loadedAs(Role.technical_manager);
      stubSheet().mockRejectedValue(new Error('no canvas'));
      const snackBar = vi.spyOn(TestBed.inject(MatSnackBar), 'open');

      byLabel(root, 'عملیات بیشتر برای اکسترودر 1')?.click();
      await fixture.whenStable();
      chooseMenuItem('دانلود QR تجهیز');
      await vi.waitFor(() =>
        expect(snackBar).toHaveBeenCalledWith('فایل QR ساخته نشد. دوباره تلاش کنید.', undefined, {
          duration: 5000,
        }),
      );
    });
  });

  describe("the System Admin's retired equipment (issue #110)", () => {
    const menuItems = () =>
      Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]')).map((item) =>
        item.textContent?.trim(),
      );

    const chooseMenuItem = (label: string) =>
      Array.from(document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'))
        .find((item) => item.textContent?.trim() === label)
        ?.click();

    it('keeps retired equipment renamable and offers deleting and reactivating it', async () => {
      const { fixture, root } = await loadedAs(Role.system_admin);

      expect(byLabel(root, 'ویرایش اکسترودر 2')).not.toBeNull();
      byLabel(root, 'عملیات بیشتر برای اکسترودر 2')?.click();
      await fixture.whenStable();

      expect(menuItems()).toEqual(['کپی شناسه', 'فعال سازی دوباره', 'حذف تجهیز']);
    });

    it('offers neither on equipment in service', async () => {
      const { fixture, root } = await loadedAs(Role.system_admin);

      byLabel(root, 'عملیات بیشتر برای اکسترودر 1')?.click();
      await fixture.whenStable();

      expect(menuItems()).toEqual(['دانلود QR تجهیز', 'کپی شناسه', 'کنار گذاشتن']);
    });

    it('deletes behind a confirmation, then reloads the list', async () => {
      const { fixture, httpMock, root } = await loadedAs(Role.system_admin);
      const open = stubDialog(true);

      const trigger = byLabel(root, 'عملیات بیشتر برای اکسترودر 2');
      trigger?.click();
      await fixture.whenStable();
      chooseMenuItem('حذف تجهیز');
      TestBed.inject(ApplicationRef).tick();

      expect(open).toHaveBeenCalledWith(ConfirmDeleteEquipmentDialog, {
        data: { equipment: EQUIPMENT[1] },
        restoreFocus: trigger,
      });
      httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush([EQUIPMENT[0]]);
      await fixture.whenStable();
    });

    it('reactivates through its dialog, then reloads the list', async () => {
      const { fixture, httpMock, root } = await loadedAs(Role.system_admin);
      const open = stubDialog(true);

      const trigger = byLabel(root, 'عملیات بیشتر برای اکسترودر 2');
      trigger?.click();
      await fixture.whenStable();
      chooseMenuItem('فعال سازی دوباره');
      TestBed.inject(ApplicationRef).tick();

      expect(open).toHaveBeenCalledWith(ReactivateEquipmentDialog, {
        data: { equipment: EQUIPMENT[1] },
        restoreFocus: trigger,
      });
      httpMock.expectOne({ method: 'GET', url: '/api/equipment' }).flush(EQUIPMENT);
      await fixture.whenStable();
    });

    it('still offers a Technical Manager nothing on retired equipment', async () => {
      const { root } = await loadedAs(Role.technical_manager);

      expect(byLabel(root, 'ویرایش اکسترودر 2')).toBeNull();
      expect(byLabel(root, 'عملیات بیشتر برای اکسترودر 2')).toBeNull();
    });
  });

  it('says access is denied when the API refuses the list', async () => {
    const { fixture, httpMock, root } = setUp();

    httpMock
      .expectOne({ method: 'GET', url: '/api/equipment' })
      .flush({ title: 'Forbidden' }, { status: 403, statusText: 'Forbidden' });
    await fixture.whenStable();

    expect(root.textContent).toContain('شما دسترسی لازم برای مشاهده این بخش را ندارید.');
    expect(root.textContent).not.toContain('افزودن تجهیز');
  });

  describe('pages', () => {
    const MANY_RECORDS = manyRecords((n) => ({
      id: n,
      name: `تجهیز ${n}`,
      retired: false,
      activePlanItemCount: 0,
    }));
    const keys = (from: number, to: number) => numbers(from, to).map((n) => `تجهیز ${n}`);

    const loadedWith = (list: typeof EQUIPMENT) => loaded(list);

    it('shows the first 20 in the API’s order, and the rest on the next page', async () => {
      const { fixture, root } = await loadedWith(MANY_RECORDS);

      expect(columnTexts(root, 'name')).toEqual(keys(1, 20));

      await nextPage(fixture, root);

      expect(columnTexts(root, 'name')).toEqual(keys(21, 25));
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

      await searchFor(fixture, root, 'تجهیز 001');

      expect(columnTexts(root, 'name')).toEqual(keys(1, 1));
    });
  });
});
