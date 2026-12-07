import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { mapDeleteError, mapStandardBomFormError, StandardBomFormModel } from './server-errors';

function problemResponse(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, url: '/api/standard-boms' });
}

const baseModel: StandardBomFormModel = {
  manufacturingInstructionId: 'mi-1',
  active: 'true',
  description: '',
  components: [
    {
      componentId: 'component-1',
      name: 'پیچ شش‌گوش',
      materials: [{ materialId: 'material-1', name: 'میلگرد فولادی', weight: 150 }],
    },
  ],
};

function standardBomForm(model: StandardBomFormModel = baseModel) {
  return TestBed.runInInjectionContext(() => form(signal<StandardBomFormModel>(model)));
}

describe('mapStandardBomFormError', () => {
  it('attaches a validation error for the active field onto that field', () => {
    const formTree = standardBomForm();

    const errors = mapStandardBomFormError(
      problemResponse(400, {
        type: PROBLEM.validationError,
        errors: [{ field: 'active', message: 'active must be a boolean value' }],
      }),
      formTree,
    );

    expect(errors).toEqual([
      {
        fieldTree: formTree.active,
        kind: 'server',
        message: 'وضعیت فعال بودن را مشخص کنید.',
      },
    ]);
  });

  it('attaches a validation error on the MI onto its picker', () => {
    const formTree = standardBomForm();

    const [error] = mapStandardBomFormError(
      problemResponse(400, {
        type: PROBLEM.validationError,
        errors: [{ field: 'manufacturingInstructionId', message: 'x' }],
      }),
      formTree,
    );

    expect(error).toEqual({
      fieldTree: formTree.manufacturingInstructionId,
      kind: 'server',
      message: 'روش تولید را انتخاب کنید.',
    });
  });

  it('reports a since-deleted MI at the form root', () => {
    const formTree = standardBomForm();

    const [error] = mapStandardBomFormError(
      problemResponse(400, { type: PROBLEM.standardBomManufacturingInstructionNotFound }),
      formTree,
    );

    expect(error.fieldTree).toBeUndefined();
    expect(error.message).toBe('این روش تولید دیگر وجود ندارد. فهرست را تازه‌سازی کنید.');
  });

  it('names every line of the MI left without a weight', () => {
    const [error] = mapStandardBomFormError(
      problemResponse(400, {
        type: PROBLEM.standardBomWeightMissing,
        missing: [{ componentName: 'مغزی', materialName: 'مسی' }],
      }),
      standardBomForm(),
    );

    expect(error).toEqual({
      kind: 'server',
      message: 'وزن استاندارد «مسی» جز «مغزی» وارد نشده است.',
    });
  });

  it.each([PROBLEM.standardBomWeightRepeated, PROBLEM.standardBomLineNotInMi])(
    'says the MI changed under the form for %s',
    (type) => {
      const [error] = mapStandardBomFormError(problemResponse(400, { type }), standardBomForm());

      expect(error.message).toContain(
        'اجزا و مواد اولیهٔ این روش تولید در این فاصله تغییر کرده است.',
      );
    },
  );

  it('says an MI never changes', () => {
    const [error] = mapStandardBomFormError(
      problemResponse(400, { type: PROBLEM.standardBomManufacturingInstructionImmutable }),
      standardBomForm(),
    );

    expect(error.message).toBe('روش تولید آنالیز استاندارد قابل تغییر نیست.');
  });

  it('reports a since-deleted standard BOM on the form root', () => {
    const formTree = standardBomForm();

    const errors = mapStandardBomFormError(
      problemResponse(404, { type: PROBLEM.entityNotFound }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'این آنالیز استاندارد دیگر وجود ندارد. فهرست را تازه‌سازی کنید.' },
    ]);
  });

  it('reports a 403 as an access-denied message on the form root, whatever the body carries', () => {
    const formTree = standardBomForm();

    const errors = mapStandardBomFormError(problemResponse(403, { title: 'Forbidden' }), formTree);

    expect(errors).toEqual([{ kind: 'server', message: 'شما اجازهٔ انجام این عملیات را ندارید.' }]);
  });

  it('falls back to a root message for a network failure or anything unrecognised', () => {
    const formTree = standardBomForm();

    const errors = mapStandardBomFormError(
      new HttpErrorResponse({
        status: 0,
        error: new ProgressEvent('error'),
        url: '/api/standard-boms',
      }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.' },
    ]);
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
      'این آنالیز استاندارد پیش‌تر حذف شده است. فهرست را تازه‌سازی کنید.',
    );
  });

  it('falls back to a generic message for anything else', () => {
    expect(
      mapDeleteError(
        new HttpErrorResponse({
          status: 0,
          error: new ProgressEvent('error'),
          url: '/api/standard-boms/1',
        }),
      ),
    ).toBe('حذف آنالیز استاندارد ممکن نشد. دوباره تلاش کنید.');
  });
});
