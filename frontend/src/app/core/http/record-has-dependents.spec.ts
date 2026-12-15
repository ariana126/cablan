import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from './problem-details';
import {
  correctionConfirmationMessage,
  RecordDependents,
  recordHasDependentsMessage,
} from './record-has-dependents';

function refusal(
  dependents: readonly RecordDependents[],
  recordType = 'Material',
): HttpErrorResponse {
  return new HttpErrorResponse({
    status: 409,
    url: '/api/materials/1',
    error: {
      type: PROBLEM.recordHasDependents,
      title: 'Record has dependents',
      status: 409,
      detail: 'Material 1 cannot be edited or deleted: it is referenced by 1 product.',
      recordType,
      dependents,
    },
  });
}

describe('recordHasDependentsMessage', () => {
  // Issue #101: a standard BOM whose MI code an order holds; the names are order numbers.
  it('names the order a refused standard BOM edit is assigned to', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'order', count: 1, names: ['ORD-5001'] }]),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ سفارش («ORD-5001») استفاده شده است.',
    );
  });

  it('names the one product a refused delete is used in, its count in Persian digits', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'product', count: 1, names: ['کابل NYY'] }]),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۱ محصول («کابل NYY») استفاده شده است.',
    );
  });

  // Product tree: a folder in use — a product below it holds a standard BOM — names that product by
  // its full name, then the standard BOM by its MI code.
  it('names the product in use below a refused folder, and its standard BOM', () => {
    const message = recordHasDependentsMessage(
      refusal(
        [
          { kind: 'product-in-use', count: 1, names: ['شبکه UTP مس LEGRAND'] },
          { kind: 'standard-bom', count: 1, names: ['MI-100'] },
        ],
        'ProductFolder',
      ),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ محصول زیر این پوشه («شبکه UTP مس LEGRAND») و ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
    );
  });

  // Product classification (issue #149).
  it('says a refused family has products, rather than being used in them', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'product', count: 1, names: ['کابل شبکه مس 0.52'] }], 'ProductFamily'),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا این خانواده ۱ محصول («کابل شبکه مس 0.52») دارد.',
    );
  });

  it('names the families a refused attribute is in, and the products a value is chosen for', () => {
    const message = recordHasDependentsMessage(
      refusal(
        [
          { kind: 'product-family', count: 2, names: ['کابل شبکه', 'کابل کواکسیال'] },
          { kind: 'product', count: 1, names: ['کابل شبکه مس'] },
        ],
        'ProductAttribute',
      ),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۲ خانواده محصول («کابل شبکه، کابل کواکسیال») و ۱ محصول («کابل شبکه مس») استفاده شده است.',
    );
  });

  it('speaks of no folder where products in use refuse a change of another record', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'product-in-use', count: 1, names: ['کابل شبکه مس'] }], 'ProductFamily'),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا این خانواده ۱ محصول دارای روش تولید («کابل شبکه مس») دارد.',
    );
  });

  // A product, component or material an MI's composition or product holds, named by MI code.
  it('names the MI a refused product delete is used in', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'manufacturing-instruction', count: 2, names: ['MI-100', 'MI-200'] }]),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۲ روش تولید («MI-100، MI-200») استفاده شده است.',
    );
  });

  it('says ویرایش for a refused edit', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'product', count: 1, names: ['کابل NYY'] }]),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ محصول («کابل NYY») استفاده شده است.',
    );
  });

  it('joins several names of one kind with a Persian comma', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'standard-bom', count: 2, names: ['MI-100', 'MI-200'] }]),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۲ آنالیز استاندارد («MI-100، MI-200») استفاده شده است.',
    );
  });

  it('joins several kinds with و, in the order the API lists them', () => {
    const message = recordHasDependentsMessage(
      refusal([
        { kind: 'product', count: 1, names: ['کابل NYY'] },
        { kind: 'standard-bom', count: 1, names: ['MI-100'] },
        { kind: 'daily-bom', count: 3, names: ['ORD-1', 'ORD-2', 'ORD-3'] },
      ]),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ محصول («کابل NYY») و ۱ آنالیز استاندارد («MI-100») و ۳ آنالیز روزانه («ORD-1، ORD-2، ORD-3») استفاده شده است.',
    );
  });

  it('phrases an equipment PM plan as «برنامه PM N تجهیز»', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'equipment-pm-plan', count: 1, names: ['اکسترودر 1'] }]),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در برنامه PM ۱ تجهیز («اکسترودر 1») استفاده شده است.',
    );
  });

  // Issue #119: a QC activity is used where it is assigned and where it was recorded.
  it('names the equipment a refused QC activity is assigned to and counts its QC records', () => {
    const message = recordHasDependentsMessage(
      refusal([
        { kind: 'qc-assigned-equipment', count: 2, names: ['اکسترودر 1', 'اکسترودر 2'] },
        { kind: 'qc-activity-execution', count: 3, names: [] },
      ]),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۲ تجهیز («اکسترودر 1، اکسترودر 2») و ۳ سابقه انجام QC استفاده شده است.',
    );
  });

  // Issue #119: equipment is used by the QC activities assigned to it and by its QC records.
  it('names the QC activities assigned to refused equipment and counts its QC records', () => {
    const message = recordHasDependentsMessage(
      refusal([
        { kind: 'qc-assigned-activity', count: 1, names: ['بازرسی ابعادی'] },
        { kind: 'qc-equipment-execution', count: 4, names: [] },
      ]),
      'edit',
    );

    expect(message).toBe(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در فعالیت های QC («بازرسی ابعادی») و سوابق انجام QC (۴ سابقه) استفاده شده است.',
    );
  });

  it('states a re-sampled daily BOM as a clause of its own, without a count', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'resampled-daily-bom', count: 1, names: ['ORD-1'] }]),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا از این آنالیز روزانه نمونه گیری مجدد شده است.',
    );
  });

  it('joins a usage and a re-sampling with و', () => {
    const message = recordHasDependentsMessage(
      refusal([
        { kind: 'daily-bom', count: 1, names: ['ORD-9'] },
        { kind: 'resampled-daily-bom', count: 1, names: ['ORD-1'] },
      ]),
      'delete',
    );

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در ۱ آنالیز روزانه («ORD-9») استفاده شده است و از این آنالیز روزانه نمونه گیری مجدد شده است.',
    );
  });

  it('leaves the parentheses out when the API names nothing', () => {
    const message = recordHasDependentsMessage(
      refusal([{ kind: 'product', count: 2, names: [] }]),
      'delete',
    );

    expect(message).toBe('امکان حذف این اطلاعات وجود ندارد، زیرا در ۲ محصول استفاده شده است.');
  });

  it('still refuses in words when the list of dependents is missing', () => {
    const message = recordHasDependentsMessage(refusal([]), 'delete');

    expect(message).toBe(
      'امکان حذف این اطلاعات وجود ندارد، زیرا در اطلاعات دیگری استفاده شده است.',
    );
  });

  it('answers nothing for any other refusal, so the caller keeps its own message', () => {
    const otherConflict = new HttpErrorResponse({
      status: 409,
      error: { type: PROBLEM.materialNameAlreadyExists },
    });

    expect(recordHasDependentsMessage(otherConflict, 'edit')).toBeUndefined();
    expect(recordHasDependentsMessage(new Error('boom'), 'edit')).toBeUndefined();
  });
});

describe('correctionConfirmationMessage', () => {
  it('names where the record is used, in the refusal’s words, and says the change reaches all of it', () => {
    const message = correctionConfirmationMessage(
      refusal([
        { kind: 'product', count: 1, names: ['کابل NYY'] },
        { kind: 'standard-bom', count: 2, names: ['MI-100', 'MI-200'] },
      ]),
    );

    expect(message).toBe(
      'این اطلاعات در ۱ محصول («کابل NYY») و ۲ آنالیز استاندارد («MI-100، MI-200») استفاده شده است. ' +
        'با تایید، این تغییر در همهٔ اطلاعات و سوابق مرتبط هم اعمال می‌شود.',
    );
  });

  it('answers nothing for any other refusal', () => {
    const otherConflict = new HttpErrorResponse({
      status: 409,
      error: { type: PROBLEM.materialCodeAlreadyExists },
    });

    expect(correctionConfirmationMessage(otherConflict)).toBeUndefined();
    expect(correctionConfirmationMessage(new Error('boom'))).toBeUndefined();
  });
});
