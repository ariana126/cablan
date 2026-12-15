import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { classificationErrorMessage, mapNamedFormError } from './server-errors';

const refusal = (status: number, error: unknown) => new HttpErrorResponse({ status, error });

describe('classificationErrorMessage', () => {
  it.each([
    [
      { type: PROBLEM.productFamilyNameTaken, name: 'کابل شبکه' },
      'خانواده دیگری با نام «کابل شبکه»',
    ],
    [{ type: PROBLEM.productAttributeNameTaken, name: 'مارک' }, 'ویژگی دیگری با نام «مارک»'],
    [{ type: PROBLEM.productAttributeValueNameTaken, name: 'مس' }, 'مقدار دیگری با نام «مس» دارد'],
    [
      { type: PROBLEM.productFullNamesClash, products: ['کابل شبکه مس', 'کابل شبکه CCA'] },
      'با این تغییر، محصولات «کابل شبکه مس» و «کابل شبکه CCA» هم‌نام می‌شوند.',
    ],
    [
      {
        type: PROBLEM.productFamilyAttributeValuesMissing,
        attributeName: 'نوع بسته بندی',
        products: ['کابل شبکه CCA'],
      },
      'مقدار «نوع بسته بندی» برای «کابل شبکه CCA» تعیین نشده است.',
    ],
    [
      { type: PROBLEM.productFamilyStructureIncomplete, branches: ['مس › 0.52'] },
      'ابتدا برای این شاخه‌ها مقدار مجاز تعیین کنید: «مس › 0.52».',
    ],
    [{ type: PROBLEM.productFamilyStructureTooLarge }, 'ابتدا مقادیر مجاز را کمتر کنید.'],
    [{ type: PROBLEM.productFamilyNotFound }, 'این خانواده محصول دیگر وجود ندارد.'],
    [{ type: PROBLEM.entityNotFound }, 'این مورد دیگر وجود ندارد.'],
    [
      { type: PROBLEM.validationError, errors: [{ field: 'values' }] },
      'دست‌کم یک مقدار مجاز انتخاب کنید',
    ],
    [{ type: 'urn:unknown' }, 'خطایی غیرمنتظره رخ داد.'],
  ])('words %o', (body, message) => {
    expect(classificationErrorMessage(refusal(409, body))).toContain(message);
  });

  it('counts the names beyond the first five', () => {
    const products = ['۱', '۲', '۳', '۴', '۵', '۶', '۷'];

    expect(
      classificationErrorMessage(refusal(409, { type: PROBLEM.productFullNamesClash, products })),
    ).toContain('«۵» و ۲ محصول دیگر هم‌نام می‌شوند');
  });

  it('says what a record is used in, for the change asked', () => {
    const inUse = refusal(409, {
      type: PROBLEM.recordHasDependents,
      recordType: 'ProductFamily',
      dependents: [{ kind: 'product', count: 1, names: ['کابل شبکه مس'] }],
    });

    expect(classificationErrorMessage(inUse, 'delete')).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا این خانواده ۱ محصول («کابل شبکه مس») دارد.',
    );
  });

  it('reports a 403 and an unreachable server', () => {
    expect(classificationErrorMessage(refusal(403, {}))).toContain('اجازهٔ انجام این عملیات');
    expect(classificationErrorMessage(new Error('boom'))).toContain('ارتباط با سرور');
  });
});

describe('mapNamedFormError', () => {
  it('puts an unusable name on its field and everything else at the root', () => {
    const tree = TestBed.runInInjectionContext(() => form(signal({ name: '' })));

    expect(
      mapNamedFormError(
        refusal(400, { type: PROBLEM.validationError, errors: [{ field: 'name' }] }),
        tree.name,
      ),
    ).toEqual([{ fieldTree: tree.name, kind: 'server', message: 'نام را وارد کنید.' }]);
    expect(mapNamedFormError(refusal(403, {}), tree.name)[0].fieldTree).toBeUndefined();
  });
});
