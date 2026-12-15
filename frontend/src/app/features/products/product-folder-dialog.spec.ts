import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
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

function setUp(folder: AppProductFolder = UTP) {
  const data: ProductFolderDialogData = { folder };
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

  it('is titled «ویرایش کد پوشه», says which folder, and asks for its code alone', async () => {
    const { fixture, root } = setUp();
    await fixture.whenStable();

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('ویرایش کد پوشه');
    expect(root.textContent).toContain('شبکه UTP');
    expect(findByLabel(root, 'کد')?.value).toBe('03');
    expect(root.querySelectorAll('input')).toHaveLength(1);
  });

  it('sends a new code in Latin digits, whatever digits it was typed in', async () => {
    const { fixture, root, httpMock } = setUp();
    await fixture.whenStable();
    setValue(findByLabel(root, 'کد'), ' ۰۷ ');
    await fixture.whenStable();

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' });
    expect(request.request.body).toEqual({ code: '07' });
    request.flush(null, NO_CONTENT);
    await submitted;
  });

  it.each(['', '5', '00', '100', 'ABC', 'TMP-4'])(
    'refuses a code changed to «%s» before sending anything',
    async (code) => {
      const { fixture, root, close } = setUp();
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

  it('closes without sending anything when the code stays', async () => {
    const { fixture, close } = setUp();
    await fixture.whenStable();

    await (fixture.componentInstance as unknown as Submittable).onSubmit();

    expect(close).toHaveBeenCalledWith(false);
  });

  it('shows a folder in use refused, in the open dialog, naming the product and its standard BOM', async () => {
    const { fixture, root, close, httpMock } = setUp();
    await signInAs(Role.management, httpMock);
    await fixture.whenStable();
    setValue(findByLabel(root, 'کد'), '04');
    await fixture.whenStable();

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' }).flush(IN_USE, CONFLICT);
    await submitted;
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ محصول زیر این پوشه («شبکه UTP LEGRAND») و ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it("re-sends the System Admin's correction with applyToRelatedRecords once confirmed", async () => {
    const { fixture, root, close, httpMock } = setUp();
    const open = answerCorrectionConfirmation(true);
    await signInAs(Role.system_admin, httpMock);
    await fixture.whenStable();
    setValue(findByLabel(root, 'کد'), '04');
    await fixture.whenStable();

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' }).flush(IN_USE, CONFLICT);
    const corrected = await vi.waitFor(() =>
      httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' }),
    );
    expect(corrected.request.body).toEqual({
      code: '04',
      applyToRelatedRecords: true,
    });
    corrected.flush(null, NO_CONTENT);
    await submitted;

    expect(askedToConfirm(open)).toBe(true);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('sends nothing more and stays open when the System Admin declines', async () => {
    const { fixture, root, close, httpMock } = setUp();
    answerCorrectionConfirmation(false);
    await signInAs(Role.system_admin, httpMock);
    await fixture.whenStable();
    setValue(findByLabel(root, 'کد'), '04');
    await fixture.whenStable();

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock.expectOne({ method: 'PATCH', url: '/api/product-folders/f2' }).flush(IN_USE, CONFLICT);
    await submitted;

    expect(close).not.toHaveBeenCalled();
  });
});
