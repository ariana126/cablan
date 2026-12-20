import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { ConfirmDeleteMiDialog } from './confirm-delete-mi-dialog';
import { MI } from './testing/mi-fixtures';

describe('ConfirmDeleteMiDialog', () => {
  let close: ReturnType<typeof vi.fn>;
  let httpMock: HttpTestingController;
  let fixture: ReturnType<typeof TestBed.createComponent<ConfirmDeleteMiDialog>>;
  let root: HTMLElement;

  const deleteButton = () =>
    Array.from(root.querySelectorAll('button')).find(
      (button) => button.textContent?.trim() === 'حذف روش تولید (MI)',
    );

  beforeEach(async () => {
    close = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: MatDialogRef, useValue: { close } },
        { provide: MAT_DIALOG_DATA, useValue: { mi: MI } },
      ],
    });
    fixture = TestBed.createComponent(ConfirmDeleteMiDialog);
    httpMock = TestBed.inject(HttpTestingController);
    await fixture.whenStable();
    root = fixture.nativeElement as HTMLElement;
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('is headed «حذف روش تولید (MI)»', () => {
    expect(root.querySelector('h2')?.textContent?.trim()).toBe('حذف روش تولید (MI)');
  });

  it('names the MI and its product, and says its product and catalog stay', () => {
    expect(root.textContent).toContain('روش تولید «MI-100» محصول «کابل NYY» حذف می‌شود.');
    expect(root.textContent).toContain('محصول، اجزا و مواد اولیهٔ آن می‌مانند.');
  });

  it('deletes the MI and closes with true', async () => {
    deleteButton()?.click();
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/manufacturing-instructions/mi-1' })
      .flush(null, { status: 204, statusText: 'No Content' });
    await fixture.whenStable();

    expect(close).toHaveBeenCalledWith(true);
  });

  it('says where an MI in use is used, and stays open', async () => {
    deleteButton()?.click();
    httpMock
      .expectOne({ method: 'DELETE', url: '/api/manufacturing-instructions/mi-1' })
      .flush(
        recordHasDependentsBody(
          [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
          'ManufacturingInstruction',
        ),
        CONFLICT,
      );
    await fixture.whenStable();

    expect(close).not.toHaveBeenCalled();
    expect(root.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
    );
  });
});
