import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import {
  FolderCodeFormModel,
  isOutdatedChoice,
  mapDeleteError,
  mapFolderCodeError,
  mapProductFormError,
  ProductFormModel,
} from './server-errors';

function problemResponse(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, url: '/api/products' });
}

const MODEL: ProductFormModel = {
  way: 'classified',
  familyId: 'network',
  values: [{ attributeId: 'conductor', attributeName: 'جنس هادی', valueId: 'cu' }],
  naming: 'manual',
  name: 'ویجت',
  temporaryName: '',
  code: '07',
};

const productForm = () =>
  TestBed.runInInjectionContext(() => form(signal<ProductFormModel>(MODEL)));

const folderForm = () =>
  TestBed.runInInjectionContext(() => form(signal<FolderCodeFormModel>({ code: '07' })));

/** The one refusal at the form root — the form's alert. */
const refused = (status: number, body: unknown): string | undefined => {
  const errors = mapProductFormError(problemResponse(status, body), productForm());
  expect(errors).toHaveLength(1);
  expect(errors[0].fieldTree).toBeUndefined();
  return errors[0].message;
};

describe('mapProductFormError', () => {
  it.each([
    ['name', 'نام کامل را وارد کنید.'],
    ['code', 'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.'],
  ] as const)("puts the API's refusal of «%s» on its field", (field, message) => {
    const tree = productForm();

    expect(
      mapProductFormError(
        problemResponse(400, { type: PROBLEM.validationError, errors: [{ field }] }),
        tree,
      ),
    ).toEqual([{ fieldTree: tree[field], kind: 'server', message }]);
  });

  it('names the attribute left without a value, and the value its branch does not allow', () => {
    expect(
      refused(400, { type: PROBLEM.productAttributeValueMissing, attributeName: 'مارک' }),
    ).toBe('مقدار ویژگی «مارک» انتخاب نشده است.');
    expect(
      refused(400, {
        type: PROBLEM.productAttributeValueNotAllowed,
        attributeName: 'مقطع هادی',
        valueName: '0.60',
      }),
    ).toBe('مقدار «0.60» برای ویژگی «مقطع هادی» در این شاخه مجاز نیست.');
  });

  it('says what the product tree refuses', () => {
    expect(
      refused(409, { type: PROBLEM.productFullNameTaken, fullName: 'کابل شبکه مس 0.52' }),
    ).toBe('نام کامل «کابل شبکه مس 0.52» قبلاً برای محصول دیگری ثبت شده است.');
    expect(refused(409, { type: PROBLEM.productTreeCodeTaken, code: '07' })).toBe(
      'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
    );
    expect(refused(409, { type: PROBLEM.productTreeParentFull, folderId: 'f1' })).toBe(
      'ظرفیت یکی از پوشه‌های مسیر تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.',
    );
    expect(refused(409, { type: PROBLEM.productTreeParentFull, folderId: null })).toBe(
      'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.',
    );
  });

  it('says a family or a product that is gone', () => {
    expect(refused(404, { type: PROBLEM.productFamilyNotFound })).toBe(
      'این خانواده محصول دیگر وجود ندارد. صفحه را تازه‌سازی کنید.',
    );
    expect(refused(404, { type: PROBLEM.entityNotFound })).toBe(
      'این محصول دیگر وجود ندارد. فهرست را تازه‌سازی کنید.',
    );
  });

  it('says a chosen value is gone', () => {
    const [error] = mapProductFormError(
      problemResponse(404, { type: PROBLEM.entityNotFound }),
      productForm(),
      'choice',
    );

    expect(error.message).toBe(
      'یکی از مقادیر انتخاب شده دیگر وجود ندارد. انتخاب‌ها را بازبینی کنید.',
    );
  });

  it('says a product that has a family by now', () => {
    expect(refused(409, { type: PROBLEM.productAlreadyClassified, productId: 'p1' })).toBe(
      'این محصول پیش‌تر طبقه‌بندی شده است. صفحه را تازه‌سازی کنید.',
    );
  });

  it('names the MI a product in use is used in', () => {
    expect(
      refused(409, {
        type: PROBLEM.recordHasDependents,
        recordType: 'Product',
        dependents: [{ kind: 'manufacturing-instruction', count: 1, names: ['MI-100'] }],
      }),
    ).toBe('امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ روش تولید («MI-100») استفاده شده است.');
  });

  it('reports a 403, an unreachable server and anything unrecognised', () => {
    expect(refused(403, { title: 'Forbidden' })).toBe('شما اجازهٔ انجام این عملیات را ندارید.');
    expect(refused(0, new ProgressEvent('error'))).toBe(
      'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.',
    );
    expect(refused(409, { type: 'urn:unknown' })).toBe('خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.');
  });
});

describe('isOutdatedChoice', () => {
  const gone = problemResponse(404, { type: PROBLEM.entityNotFound, entityId: 'p1' });

  it('takes a record that is gone for a chosen value', () => {
    expect(isOutdatedChoice(gone)).toBe(true);
    expect(isOutdatedChoice(gone, 'p2')).toBe(true);
  });

  it('does not take the product itself for one', () => {
    expect(isOutdatedChoice(gone, 'p1')).toBe(false);
  });
});

describe('mapFolderCodeError', () => {
  const refusedCode = (status: number, body: unknown) =>
    mapFolderCodeError(problemResponse(status, body), folderForm())[0].message;

  it('puts a refused code on its field', () => {
    const tree = folderForm();

    expect(
      mapFolderCodeError(
        problemResponse(400, { type: PROBLEM.validationError, errors: [{ field: 'code' }] }),
        tree,
      ),
    ).toEqual([
      { fieldTree: tree.code, kind: 'server', message: 'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.' },
    ]);
  });

  it('says everything else at the root: taken, in use, gone, forbidden', () => {
    expect(refusedCode(409, { type: PROBLEM.productTreeCodeTaken, code: '07' })).toBe(
      'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
    );
    expect(
      refusedCode(409, {
        type: PROBLEM.recordHasDependents,
        recordType: 'ProductFolder',
        dependents: [{ kind: 'product-in-use', count: 1, names: ['کابل شبکه مس'] }],
      }),
    ).toContain('در ۱ محصول زیر این پوشه («کابل شبکه مس») استفاده شده است');
    expect(refusedCode(404, { type: PROBLEM.productFolderNotFound })).toBe(
      'این پوشه دیگر وجود ندارد. صفحه را تازه‌سازی کنید.',
    );
    expect(refusedCode(403, {})).toBe('شما اجازهٔ انجام این عملیات را ندارید.');
  });
});

describe('mapDeleteError', () => {
  it('reports an access-denied message for a 403, regardless of body', () => {
    expect(mapDeleteError(problemResponse(403, { title: 'Forbidden' }))).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
  });

  it('reports an already-deleted message for a 404', () => {
    expect(mapDeleteError(problemResponse(404, { type: PROBLEM.entityNotFound }))).toBe(
      'این محصول پیش‌تر حذف شده است. فهرست را تازه‌سازی کنید.',
    );
  });

  it('falls back to a generic message for anything else', () => {
    expect(
      mapDeleteError(
        new HttpErrorResponse({
          status: 0,
          error: new ProgressEvent('error'),
          url: '/api/products/1',
        }),
      ),
    ).toBe('حذف محصول ممکن نشد. دوباره تلاش کنید.');
  });
});
