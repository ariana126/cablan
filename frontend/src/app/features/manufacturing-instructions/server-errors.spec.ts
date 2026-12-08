import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { recordHasDependentsBody } from '../../core/http/testing/record-has-dependents-problem';
import { MiFormModel } from './mi-form-model';
import { mapMiDeleteError, mapMiFormError, validateMiComposition } from './server-errors';

const MODEL: MiFormModel = {
  productId: 'p1',
  miCode: 'MI-100',
  standardLength: 500,
  components: [{ componentId: 'core', materials: [{ materialId: 'copper' }] }],
};

function miForm(model: MiFormModel = MODEL) {
  return TestBed.runInInjectionContext(() => form(signal<MiFormModel>(model)));
}

function refusal(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, url: '/api/manufacturing-instructions' });
}

describe('validateMiComposition', () => {
  it('is satisfied when every component has a material', () => {
    expect(validateMiComposition(MODEL, () => 'مغزی')).toBeUndefined();
  });

  it('asks for at least one component', () => {
    expect(validateMiComposition({ ...MODEL, components: [] }, () => '')?.message).toBe(
      'هر روش تولید باید حداقل یک جز داشته باشد.',
    );
  });

  it('names the first component with no material', () => {
    expect(
      validateMiComposition(
        { ...MODEL, components: [{ componentId: 'core', materials: [] }] },
        () => 'مغزی',
      )?.message,
    ).toBe('هر جز باید حداقل یک مواد اولیه داشته باشد. جز «مغزی» هیچ مواد اولیه‌ای ندارد.');
  });
});

describe('mapMiFormError', () => {
  // Issue #147: the System Admin's removal may still empty the composition; the API refuses it.
  it.each([
    [
      PROBLEM.manufacturingInstructionMustHaveAtLeastOneComponent,
      'هر روش تولید باید حداقل یک جز داشته باشد.',
    ],
    [
      PROBLEM.manufacturingInstructionComponentMustHaveAtLeastOneMaterial,
      'هر جز باید حداقل یک مواد اولیه داشته باشد.',
    ],
  ])('says the composition rule %s at the form root', (type, message) => {
    const [error] = mapMiFormError(refusal(400, { type }), miForm());

    expect(error).toEqual({ kind: 'server', message });
  });

  it('puts a taken MI code under «کد MI»', () => {
    const target = miForm();
    const [error] = mapMiFormError(
      refusal(409, { type: PROBLEM.miCodeAlreadyExists, miCode: 'MI-100' }),
      target,
    );

    expect(error).toMatchObject({
      fieldTree: target.miCode,
      message: 'این کد MI قبلاً برای روش تولید دیگری ثبت شده است.',
    });
  });

  it('says where an MI in use is used, at the form root', () => {
    const [error] = mapMiFormError(
      refusal(
        409,
        recordHasDependentsBody(
          [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
          'ManufacturingInstruction',
        ),
      ),
      miForm(),
    );

    expect(error.fieldTree).toBeUndefined();
    expect(error.message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
    );
  });

  it('puts the API’s field errors under their fields', () => {
    const target = miForm();
    const errors = mapMiFormError(
      refusal(400, {
        type: PROBLEM.validationError,
        errors: [
          { field: 'miCode', message: 'x' },
          { field: 'standardLength', message: 'x' },
          { field: 'productId', message: 'x' },
        ],
      }),
      target,
    );

    expect(errors.map((error) => error.fieldTree)).toEqual([
      target.miCode,
      target.standardLength,
      target.productId,
    ]);
  });

  it.each([
    [PROBLEM.manufacturingInstructionComponentNotFound, 'یکی از اجزای انتخاب‌شده دیگر ثبت نیست'],
    [
      PROBLEM.manufacturingInstructionMaterialNotFound,
      'یکی از مواد اولیهٔ انتخاب‌شده دیگر ثبت نیست',
    ],
    [PROBLEM.manufacturingInstructionProductNotFound, 'این محصول دیگر وجود ندارد'],
    [
      PROBLEM.miCompositionEntryClaimedTwice,
      'ترکیب این روش تولید با آنچه فرم نشان می‌دهد یکی نیست',
    ],
    [
      PROBLEM.manufacturingInstructionCompositionEntryNotFound,
      'ترکیب این روش تولید با آنچه فرم نشان می‌دهد یکی نیست',
    ],
  ])('says %s at the form root, in Persian', (type, words) => {
    const [error] = mapMiFormError(refusal(400, { type }), miForm());

    expect(error.fieldTree).toBeUndefined();
    expect(error.message).toContain(words);
  });

  it('names a component or material that would be in the MI twice', () => {
    const [component] = mapMiFormError(
      refusal(400, { type: PROBLEM.miCompositionDuplicateEntry, componentName: 'مغزی' }),
      miForm(),
    );
    const [material] = mapMiFormError(
      refusal(400, {
        type: PROBLEM.miCompositionDuplicateEntry,
        componentName: 'مغزی',
        materialName: 'مسی',
      }),
      miForm(),
    );

    expect(component.message).toBe('جز «مغزی» نمی‌تواند دو بار در روش تولید باشد.');
    expect(material.message).toBe('مواد اولیه «مسی» نمی‌تواند دو بار در جز «مغزی» باشد.');
  });

  it('names each standard BOM a correction left without a weight by when it was registered', () => {
    const [error] = mapMiFormError(
      refusal(400, {
        type: PROBLEM.standardWeightRequired,
        missing: [
          { standardBomId: 'sb-1', registeredAt: '2026-12-01T08:00:00.000Z' },
          { standardBomId: 'sb-1', registeredAt: '2026-12-01T08:00:00.000Z' },
        ],
      }),
      miForm(),
    );

    expect(error.message).toBe(
      'وزن استاندارد مواد اولیهٔ تازه برای آنالیز استاندارد «۱۴۰۵/۰۹/۱۰ ۱۱:۳۰» وارد نشده است.',
    );
  });

  it('says a 403 is no permission', () => {
    const [error] = mapMiFormError(refusal(403, {}), miForm());

    expect(error.message).toBe('شما اجازهٔ انجام این عملیات را ندارید.');
  });
});

describe('mapMiDeleteError', () => {
  it('says where an MI in use is used', () => {
    expect(
      mapMiDeleteError(
        refusal(
          409,
          recordHasDependentsBody(
            [{ kind: 'order', count: 1, names: ['ORD-1'] }],
            'ManufacturingInstruction',
          ),
        ),
      ),
    ).toBe('امکان حذف این اطلاعات وجود ندارد، زیرا در ۱ سفارش («ORD-1») استفاده شده است.');
  });

  it('says an MI already gone is gone', () => {
    expect(mapMiDeleteError(refusal(404, { type: PROBLEM.entityNotFound }))).toBe(
      'این روش تولید پیش‌تر حذف شده است. فهرست را تازه‌سازی کنید.',
    );
  });
});
