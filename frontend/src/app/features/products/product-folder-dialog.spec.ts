import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { PROBLEM } from '../../core/http/problem-details';
import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import {
  answerCorrectionConfirmation,
  askedToConfirm,
} from '../../ui/correction-confirmation/testing/answer-correction-confirmation';
import { ProductFolderDialog, ProductFolderDialogData } from './product-folder-dialog';

interface Submittable {
  onSubmit(): Promise<unknown>;
}

function setValue(element: Element | null, value: string): void {
  const input = element as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function findByLabel(root: HTMLElement, label: string): HTMLInputElement | null {
  const labels = Array.from(root.querySelectorAll('label'));
  const match = labels.find((element) => element.textContent?.trim() === label);
  const forAttr = match?.getAttribute('for');
  return forAttr ? root.querySelector(`#${forAttr}`) : null;
}

const UTP: AppProductFolder = {
  id: 'f2',
  parentId: 'f1',
  name: 'UTP',
  code: '03',
  fullName: 'شبکه UTP',
  fullCode: '02/03',
};

const IN_USE = recordHasDependentsBody(
  [
    { kind: 'product-in-use', count: 1, names: ['شبکه UTP LEGRAND'] },
    { kind: 'standard-bom', count: 1, names: ['MI-100'] },
  ],
  'ProductFolder',
);

const NO_CONTENT = { status: 204, statusText: 'No Content' } as const;

function setUp(data: ProductFolderDialogData) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(ProductFolderDialog);
  return {
    fixture,
    close,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

describe('ProductFolderDialog', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('a new folder', () => {
    it('is titled «پوشه جدید» and says where it goes', async () => {
      const { fixture, root } = setUp({ mode: 'create', parent: UTP });
      await fixture.whenStable();

      expect(root.querySelector('h2')?.textContent?.trim()).toBe('پوشه جدید');
      expect(root.textContent).toContain('در پوشهٔ «شبکه UTP»');
      expect(findByLabel(root, 'نام')?.value).toBe('');
    });

    it('says a folder without a parent goes at the root', async () => {
      const { fixture, root } = setUp({ mode: 'create', parent: null });
      await fixture.whenStable();

      expect(root.textContent).toContain('در ریشهٔ درخت');
    });

    it('registers the folder in its parent and closes', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', parent: UTP });
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'مس');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/product-folders' });
      expect(request.request.body).toEqual({ parentId: 'f2', name: 'مس' });
      request.flush({ id: 'f3' }, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('registers at the root with a null parent', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', parent: null });
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'شبکه');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/product-folders' });
      expect(request.request.body).toEqual({ parentId: null, name: 'شبکه' });
      request.flush({ id: 'f1' });
      await submitted;
    });

    it('asks for no code, saying the system assigns it', async () => {
      const { fixture, root } = setUp({ mode: 'create', parent: UTP });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')).toBeNull();
      expect(root.textContent).toContain('کد پوشه را سیستم هنگام ثبت تعیین می‌کند.');
    });

    it('asks for a name before sending anything', async () => {
      const { fixture, root, close } = setUp({ mode: 'create', parent: null });
      await fixture.whenStable();

      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();

      expect(root.textContent).toContain('نام را وارد کنید.');
      expect(close).not.toHaveBeenCalled();
    });

    it("says a full parent in the dialog's alert, and stays open", async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', parent: UTP });
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'مس');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/product-folders' })
        .flush({ type: PROBLEM.productTreeParentFull, folderId: 'f2' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'ظرفیت این پوشه تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.',
      );
      expect(close).not.toHaveBeenCalled();
    });

    it("says a name taken under the same parent in the dialog's alert, and stays open", async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', parent: UTP });
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'مس');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/product-folders' })
        .flush({ type: PROBLEM.productTreeNameTaken, name: 'مس' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'این نام در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      );
      expect(close).not.toHaveBeenCalled();
    });
  });

  describe('editing a folder', () => {
    it('is titled «ویرایش پوشه», filled with the folder', async () => {
      const { fixture, root } = setUp({ mode: 'edit', folder: UTP });
      await fixture.whenStable();

      expect(root.querySelector('h2')?.textContent?.trim()).toBe('ویرایش پوشه');
      expect(findByLabel(root, 'نام')?.value).toBe('UTP');
      expect(findByLabel(root, 'کد')?.value).toBe('03');
    });

    it('sends a new code in Latin digits, whatever digits it was typed in', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'edit', folder: UTP });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد'), ' ۰۷ ');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' });
      expect(request.request.body).toEqual({ name: 'UTP', code: '07' });
      request.flush(null, NO_CONTENT);
      await submitted;
    });

    it('renames a folder still coded tmp-3 without sending its code', async () => {
      const { fixture, root, close, httpMock } = setUp({
        mode: 'edit',
        folder: { ...UTP, code: 'tmp-3', fullCode: '02/tmp-3' },
      });
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'UTP Cat6');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' });
      expect(request.request.body).toEqual({ name: 'UTP Cat6' });
      request.flush(null, NO_CONTENT);
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it.each(['', '5', '00', '100', 'ABC', 'tmp-4'])(
      'refuses a code changed to «%s» before sending anything',
      async (code) => {
        const { fixture, root, close } = setUp({ mode: 'edit', folder: UTP });
        await fixture.whenStable();
        setValue(findByLabel(root, 'کد'), code);

        await (fixture.componentInstance as unknown as Submittable).onSubmit();
        await fixture.whenStable();

        expect(root.querySelector('mat-error')?.textContent).toContain(
          'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.',
        );
        expect(close).not.toHaveBeenCalled();
      },
    );

    it('saves the new name alone when the code stays', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', folder: UTP });
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'UTP Cat6');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' });
      expect(request.request.body).toEqual({ name: 'UTP Cat6' });
      request.flush(null, NO_CONTENT);
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('shows a folder in use refused, in the open dialog, naming the product and its standard BOM', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', folder: UTP });
      await signInAs(Role.management, httpMock);
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'Network');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'PATCH', url: '/api/product-folders/f2' })
        .flush(IN_USE, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ محصول زیر این پوشه («شبکه UTP LEGRAND») و ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
      );
      expect(close).not.toHaveBeenCalled();
    });

    it("re-sends the System Admin's correction with applyToRelatedRecords once confirmed", async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', folder: UTP });
      const open = answerCorrectionConfirmation(true);
      await signInAs(Role.system_admin, httpMock);
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد'), '04');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'PATCH', url: '/api/product-folders/f2' })
        .flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() =>
        httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' }),
      );
      expect(corrected.request.body).toEqual({
        name: 'UTP',
        code: '04',
        applyToRelatedRecords: true,
      });
      corrected.flush(null, NO_CONTENT);
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('sends nothing more and stays open when the System Admin declines', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', folder: UTP });
      answerCorrectionConfirmation(false);
      await signInAs(Role.system_admin, httpMock);
      await fixture.whenStable();
      setValue(findByLabel(root, 'نام'), 'UTP Cat6');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'PATCH', url: '/api/product-folders/f2' })
        .flush(IN_USE, CONFLICT);
      await submitted;

      expect(close).not.toHaveBeenCalled();
    });
  });
});
