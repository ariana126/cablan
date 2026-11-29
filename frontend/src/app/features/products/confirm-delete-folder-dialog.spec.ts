import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { ConfirmDeleteFolderDialog } from './confirm-delete-folder-dialog';

const NET = {
  id: 'f1',
  parentId: null,
  name: 'شبکه',
  code: '02',
  fullName: 'شبکه',
  fullCode: '02',
};

function setUp() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: { folder: NET } },
    ],
  });
  const fixture = TestBed.createComponent(ConfirmDeleteFolderDialog);
  const httpMock = TestBed.inject(HttpTestingController);
  TestBed.inject(ApplicationRef).tick();
  return { fixture, close, httpMock, root: fixture.nativeElement as HTMLElement };
}

function button(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (candidate) => candidate.textContent?.trim() === text,
  );
}

describe('ConfirmDeleteFolderDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('asks how many folders go first, and says so before anything is deleted', async () => {
    const { fixture, root, httpMock } = setUp();

    expect(button(root, 'حذف')?.disabled).toBe(true);
    httpMock
      .expectOne({ method: 'GET', url: '/api/product-folders/f1/deletion' })
      .flush({ folderCount: 4 });
    await fixture.whenStable();

    expect(root.textContent).toContain('۴ پوشه حذف خواهند شد');
    expect(root.querySelector('h2')?.textContent?.trim()).toBe('حذف پوشه «شبکه»');
    expect(button(root, 'حذف')?.disabled).toBe(false);
  });

  it('says the one folder going in the singular', async () => {
    const { fixture, root, httpMock } = setUp();
    httpMock.expectOne('/api/product-folders/f1/deletion').flush({ folderCount: 1 });
    await fixture.whenStable();

    expect(root.textContent).toContain('۱ پوشه حذف خواهد شد.');
    expect(root.textContent).not.toContain('خواهند');
  });

  it('deletes on «حذف» and closes with true', async () => {
    const { fixture, root, close, httpMock } = setUp();
    httpMock.expectOne('/api/product-folders/f1/deletion').flush({ folderCount: 1 });
    await fixture.whenStable();

    button(root, 'حذف')?.click();
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-folders/f1' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('closes with false on «انصراف», deleting nothing', async () => {
    const { fixture, root, close, httpMock } = setUp();
    httpMock.expectOne('/api/product-folders/f1/deletion').flush({ folderCount: 2 });
    await fixture.whenStable();

    button(root, 'انصراف')?.click();

    expect(close).toHaveBeenCalledWith(false);
  });

  it('shows the products below a refused folder, and stays open', async () => {
    const { fixture, root, close, httpMock } = setUp();
    httpMock.expectOne('/api/product-folders/f1/deletion').flush({ folderCount: 3 });
    await fixture.whenStable();

    button(root, 'حذف')?.click();
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/product-folders/f1' })
      .flush(
        recordHasDependentsBody(
          [{ kind: 'product', count: 1, names: ['شبکه UTP مس LEGRAND'] }],
          'ProductFolder',
        ),
        CONFLICT,
      );
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'امکان حذف این پوشه وجود ندارد، زیرا ۱ محصول («شبکه UTP مس LEGRAND») زیر آن ثبت شده است.',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('says so when the count cannot be read, offering nothing to delete', async () => {
    const { fixture, root, httpMock } = setUp();
    httpMock
      .expectOne('/api/product-folders/f1/deletion')
      .flush(null, { status: 500, statusText: 'Server Error' });
    await fixture.whenStable();

    expect(root.textContent).toContain('تعداد پوشه‌های در حال حذف خوانده نشد.');
    expect(button(root, 'حذف')?.disabled).toBe(true);
  });
});
