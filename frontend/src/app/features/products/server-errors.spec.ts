import { HttpErrorResponse } from '@angular/common/http';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form } from '@angular/forms/signals';
import { describe, expect, it } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import {
  FolderFormModel,
  mapDeleteError,
  mapFolderDeleteError,
  mapFolderFormError,
  mapMoveError,
  mapProductFormError,
  ProductFormModel,
} from './server-errors';

function problemResponse(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, url: '/api/products' });
}

function productForm(model: ProductFormModel) {
  return TestBed.runInInjectionContext(() => form(signal<ProductFormModel>(model)));
}

describe('mapProductFormError', () => {
  // Issue #141: the API refuses an empty full name on `name` — at the root with no closing phrase
  // in path naming, or an empty manual name. The field's own label says which it is.
  it('says an empty full name of a path-named product needs a closing phrase, on the name field', () => {
    const formTree = productForm({
      name: '',
      naming: 'path',
      code: '07',
      folderId: 'root',
    });

    const errors = mapProductFormError(
      problemResponse(400, {
        type: PROBLEM.validationError,
        errors: [{ field: 'name', message: 'name should not be empty' }],
      }),
      formTree,
    );

    expect(errors).toEqual([
      {
        fieldTree: formTree.name,
        kind: 'server',
        message: 'نام کامل محصول خالی است؛ عبارت تکمیلی را وارد کنید.',
      },
    ]);
  });

  it('says an empty manual name needs the full name, on the name field', () => {
    const formTree = productForm({
      name: '',
      naming: 'manual',
      code: '07',
      folderId: 'root',
    });

    const errors = mapProductFormError(
      problemResponse(400, {
        type: PROBLEM.validationError,
        errors: [{ field: 'name', message: 'name should not be empty' }],
      }),
      formTree,
    );

    expect(errors).toEqual([
      { fieldTree: formTree.name, kind: 'server', message: 'نام کامل را وارد کنید.' },
    ]);
  });

  it('reports a since-deleted product on the form root', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '07',
      folderId: 'root',
    });

    const errors = mapProductFormError(
      problemResponse(404, { type: PROBLEM.entityNotFound }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'این محصول دیگر وجود ندارد. فهرست را تازه‌سازی کنید.' },
    ]);
  });

  it('reports a 403 as an access-denied message on the form root, whatever the body carries', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '07',
      folderId: 'root',
    });

    const errors = mapProductFormError(problemResponse(403, { title: 'Forbidden' }), formTree);

    expect(errors).toEqual([{ kind: 'server', message: 'شما اجازهٔ انجام این عملیات را ندارید.' }]);
  });

  it('falls back to a root message for a network failure or anything unrecognised', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '07',
      folderId: 'root',
    });

    const errors = mapProductFormError(
      new HttpErrorResponse({ status: 0, error: new ProgressEvent('error'), url: '/api/products' }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.' },
    ]);
  });
});

describe('mapProductFormError in the product tree', () => {
  const model: ProductFormModel = {
    name: 'مس',
    naming: 'path',
    code: '05',
    folderId: 'f1',
  };

  it("says a name taken under the same folder at the form root — the form's alert", () => {
    const formTree = productForm(model);

    expect(
      mapProductFormError(
        problemResponse(409, { type: PROBLEM.productTreeNameTaken, name: 'مس' }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message: 'این نام در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      },
    ]);
  });

  it('says a code taken under the same folder at the form root', () => {
    const formTree = productForm(model);

    expect(
      mapProductFormError(
        problemResponse(409, { type: PROBLEM.productTreeCodeTaken, code: '05' }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message: 'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      },
    ]);
  });

  it('names the full name another product already has, at the form root', () => {
    const formTree = productForm(model);

    expect(
      mapProductFormError(
        problemResponse(409, { type: PROBLEM.productFullNameTaken, fullName: 'شبکه UTP مس' }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message: 'نام کامل «شبکه UTP مس» قبلاً برای محصول دیگری ثبت شده است.',
      },
    ]);
  });

  it.each([
    ['f1', 'ظرفیت این پوشه تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'],
    [null, 'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'],
  ])('says the parent %s is full at the form root', (folderId, message) => {
    expect(
      mapProductFormError(
        problemResponse(409, { type: PROBLEM.productTreeParentFull, folderId }),
        productForm(model),
      ),
    ).toEqual([{ kind: 'server', message }]);
  });

  it('puts a refused code on the code field', () => {
    const formTree = productForm(model);

    expect(
      mapProductFormError(
        problemResponse(400, {
          type: PROBLEM.validationError,
          errors: [{ field: 'code', message: 'code must be 01 to 99' }],
        }),
        formTree,
      ),
    ).toEqual([
      {
        fieldTree: formTree.code,
        kind: 'server',
        message: 'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.',
      },
    ]);
  });

  it('says a folder that is gone, or is a product, at the form root', () => {
    const formTree = productForm(model);

    expect(
      mapProductFormError(
        problemResponse(404, { type: PROBLEM.productFolderNotFound, folderId: 'f1' }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message: 'این پوشه دیگر وجود ندارد. صفحه را تازه‌سازی کنید.',
      },
    ]);
    expect(
      mapProductFormError(
        problemResponse(409, { type: PROBLEM.productCannotHaveChildren, productId: 'p1' }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message: 'زیر یک محصول نمی‌توان پوشه یا محصولی ثبت کرد.',
      },
    ]);
  });
});

function folderForm(model: FolderFormModel) {
  return TestBed.runInInjectionContext(() => form(signal<FolderFormModel>(model)));
}

describe('mapFolderFormError', () => {
  const model: FolderFormModel = { name: 'مس', code: '04' };

  it('says where a folder in use is used, at the form root', () => {
    const formTree = folderForm(model);

    expect(
      mapFolderFormError(
        problemResponse(409, {
          type: PROBLEM.recordHasDependents,
          recordType: 'ProductFolder',
          dependents: [
            { kind: 'product-in-use', count: 1, names: ['شبکه UTP مس LEGRAND'] },
            { kind: 'standard-bom', count: 1, names: ['MI-100'] },
          ],
        }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message:
          'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ محصول زیر این پوشه («شبکه UTP مس LEGRAND») و ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
      },
    ]);
  });

  it("says a taken name and a taken code at the root, the dialog's alert", () => {
    const formTree = folderForm(model);

    expect(
      mapFolderFormError(problemResponse(409, { type: PROBLEM.productTreeNameTaken }), formTree),
    ).toEqual([
      {
        kind: 'server',
        message: 'این نام در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      },
    ]);
    expect(
      mapFolderFormError(problemResponse(409, { type: PROBLEM.productTreeCodeTaken }), formTree),
    ).toEqual([
      {
        kind: 'server',
        message: 'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      },
    ]);
  });

  it('names a full name a product below would clash on', () => {
    const formTree = folderForm(model);

    expect(
      mapFolderFormError(
        problemResponse(409, { type: PROBLEM.productFullNameTaken, fullName: 'شبکه مس LEGRAND' }),
        formTree,
      ),
    ).toEqual([
      {
        kind: 'server',
        message: 'نام کامل «شبکه مس LEGRAND» قبلاً برای محصول دیگری ثبت شده است.',
      },
    ]);
  });

  it('refuses a folder under a product, and a parent that is gone, at the root', () => {
    const formTree = folderForm(model);

    expect(
      mapFolderFormError(
        problemResponse(409, { type: PROBLEM.productCannotHaveChildren }),
        formTree,
      ),
    ).toEqual([{ kind: 'server', message: 'زیر یک محصول نمی‌توان پوشه یا محصولی ثبت کرد.' }]);
    expect(
      mapFolderFormError(problemResponse(404, { type: PROBLEM.productFolderNotFound }), formTree),
    ).toEqual([{ kind: 'server', message: 'این پوشه دیگر وجود ندارد. صفحه را تازه‌سازی کنید.' }]);
  });

  it.each([
    ['f1', 'ظرفیت این پوشه تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'],
    [null, 'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'],
  ])('says the parent %s is full at the form root', (folderId, message) => {
    expect(
      mapFolderFormError(
        problemResponse(409, { type: PROBLEM.productTreeParentFull, folderId }),
        folderForm(model),
      ),
    ).toEqual([{ kind: 'server', message }]);
  });

  it('puts a refused name or code on its field', () => {
    const formTree = folderForm(model);

    expect(
      mapFolderFormError(
        problemResponse(400, {
          type: PROBLEM.validationError,
          errors: [{ field: 'name' }, { field: 'code' }],
        }),
        formTree,
      ),
    ).toEqual([
      { fieldTree: formTree.name, kind: 'server', message: 'نام را وارد کنید.' },
      {
        fieldTree: formTree.code,
        kind: 'server',
        message: 'کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.',
      },
    ]);
  });

  it('reports a 403 at the root', () => {
    expect(mapFolderFormError(new HttpErrorResponse({ status: 403 }), folderForm(model))).toEqual([
      { kind: 'server', message: 'شما اجازهٔ انجام این عملیات را ندارید.' },
    ]);
  });
});

describe('mapMoveError', () => {
  it('refuses a move into the folder itself or below it, at the root', () => {
    expect(
      mapMoveError(problemResponse(409, { type: PROBLEM.productFolderMoveIntoItself })),
    ).toEqual([
      {
        kind: 'server',
        message: 'پوشه را نمی‌توان به خودش یا یکی از زیرپوشه‌هایش منتقل کرد.',
      },
    ]);
  });

  it('says the destination already holds the name', () => {
    expect(mapMoveError(problemResponse(409, { type: PROBLEM.productTreeNameTaken }))).toEqual([
      {
        kind: 'server',
        message: 'در پوشهٔ مقصد، پوشه یا محصولی با همین نام وجود دارد.',
      },
    ]);
  });

  it('says where a record in use is used, at the root', () => {
    expect(
      mapMoveError(
        problemResponse(409, {
          type: PROBLEM.recordHasDependents,
          dependents: [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
        }),
      ),
    ).toEqual([
      {
        kind: 'server',
        message:
          'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
      },
    ]);
  });
});

describe('mapFolderDeleteError', () => {
  it('names the products below a folder that refuse its delete', () => {
    expect(
      mapFolderDeleteError(
        problemResponse(409, {
          type: PROBLEM.recordHasDependents,
          recordType: 'ProductFolder',
          dependents: [{ kind: 'product', count: 1, names: ['شبکه UTP مس LEGRAND'] }],
        }),
      ),
    ).toBe(
      'امکان حذف این پوشه وجود ندارد، زیرا ۱ محصول («شبکه UTP مس LEGRAND») زیر آن ثبت شده است.',
    );
  });

  it('reports a 403, a folder already gone and anything else', () => {
    expect(mapFolderDeleteError(new HttpErrorResponse({ status: 403 }))).toBe(
      'شما اجازهٔ انجام این عملیات را ندارید.',
    );
    expect(
      mapFolderDeleteError(problemResponse(404, { type: PROBLEM.productFolderNotFound })),
    ).toBe('این پوشه پیش‌تر حذف شده است. صفحه را تازه‌سازی کنید.');
    expect(mapFolderDeleteError(new Error('boom'))).toBe('حذف پوشه ممکن نشد. دوباره تلاش کنید.');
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
