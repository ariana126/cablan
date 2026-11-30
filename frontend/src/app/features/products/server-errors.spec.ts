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
  validateProductComposition,
} from './server-errors';

function problemResponse(status: number, body: unknown): HttpErrorResponse {
  return new HttpErrorResponse({ status, error: body, url: '/api/products' });
}

function productForm(model: ProductFormModel) {
  return TestBed.runInInjectionContext(() => form(signal<ProductFormModel>(model)));
}

const oneValidComponent = [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }];

describe('validateProductComposition', () => {
  it('is satisfied when every component has at least one material', () => {
    expect(
      validateProductComposition({
        name: 'ویجت',
        naming: 'path',
        code: '7',
        folderId: 'root',
        components: oneValidComponent,
      }),
    ).toBeUndefined();
  });

  it('reports a product with no components', () => {
    expect(
      validateProductComposition({
        name: 'ویجت',
        naming: 'path',
        code: '7',
        folderId: 'root',
        components: [],
      }),
    ).toEqual({
      kind: 'noComponents',
      message: 'هر محصول باید حداقل یک جز داشته باشد.',
    });
  });

  it('reports the first component with no materials', () => {
    const result = validateProductComposition({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [{ name: 'پیچ شش‌گوش', materials: [] }],
    });

    expect(result?.kind).toBe('noMaterials');
    expect(result?.message).toContain('پیچ شش‌گوش');
  });
});

describe('mapProductFormError', () => {
  // Issue #141: the API refuses an empty full name on `name` — at the root with no closing phrase
  // in path naming, or an empty manual name. The field's own label says which it is.
  it('says an empty full name of a path-named product needs a closing phrase, on the name field', () => {
    const formTree = productForm({
      name: '',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [],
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
      code: '7',
      folderId: 'root',
      components: [],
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

  it('reports the at-least-one-component invariant on the form root', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [],
    });

    const errors = mapProductFormError(
      problemResponse(400, { type: PROBLEM.productMustHaveAtLeastOneComponent }),
      formTree,
    );

    expect(errors).toEqual([{ kind: 'server', message: 'هر محصول باید حداقل یک جز داشته باشد.' }]);
  });

  it('reports the at-least-one-material invariant on the form root', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [{ name: 'پیچ شش‌گوش', materials: [] }],
    });

    const errors = mapProductFormError(
      problemResponse(400, {
        type: PROBLEM.productComponentMustHaveAtLeastOneMaterial,
        componentName: 'پیچ شش‌گوش',
      }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'هر جز باید حداقل یک مواد اولیه داشته باشد.' },
    ]);
  });

  it('targets the colliding component name field when it can find a match', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
    });

    const errors = mapProductFormError(
      problemResponse(409, {
        type: PROBLEM.componentNameAlreadyExists,
        name: 'پیچ شش‌گوش',
      }),
      formTree,
    );

    expect(errors).toEqual([
      {
        fieldTree: formTree.components[0].name,
        kind: 'server',
        message: 'این نام قبلاً برای جز دیگری ثبت شده است.',
      },
    ]);
  });

  it('falls back to the form root for a component-name conflict it cannot locate', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: oneValidComponent,
    });

    const errors = mapProductFormError(
      problemResponse(409, { type: PROBLEM.componentNameAlreadyExists, name: 'نام دیگر' }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'این نام قبلاً برای جز دیگری ثبت شده است.' },
    ]);
  });

  it('targets the colliding material name field when it can find a match', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
    });

    const errors = mapProductFormError(
      problemResponse(409, {
        type: PROBLEM.materialNameAlreadyExists,
        name: 'میلگرد فولادی',
      }),
      formTree,
    );

    expect(errors).toEqual([
      {
        fieldTree: formTree.components[0].materials[0].name,
        kind: 'server',
        message: 'این نام قبلاً برای مواد اولیهٔ دیگری ثبت شده است.',
      },
    ]);
  });

  it('targets the not-registered component field when it can find a match', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
    });

    const errors = mapProductFormError(
      problemResponse(400, {
        type: PROBLEM.componentNotRegistered,
        componentName: 'پیچ شش‌گوش',
      }),
      formTree,
    );

    expect(errors).toEqual([
      {
        fieldTree: formTree.components[0].name,
        kind: 'server',
        message: 'این جز ثبت نشده است. ابتدا آن را از صفحهٔ «مدیریت اجزا» ثبت کنید.',
      },
    ]);
  });

  it('targets the not-registered material field when it can find a match', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
    });

    const errors = mapProductFormError(
      problemResponse(400, {
        type: PROBLEM.materialNotRegistered,
        materialName: 'میلگرد فولادی',
      }),
      formTree,
    );

    expect(errors).toEqual([
      {
        fieldTree: formTree.components[0].materials[0].name,
        kind: 'server',
        message: 'این مواد اولیه ثبت نشده است. ابتدا آن را از صفحهٔ «مدیریت مواد اولیه» ثبت کنید.',
      },
    ]);
  });

  it('reports a since-deleted product on the form root', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: oneValidComponent,
    });

    const errors = mapProductFormError(
      problemResponse(404, { type: PROBLEM.entityNotFound }),
      formTree,
    );

    expect(errors).toEqual([
      { kind: 'server', message: 'این محصول دیگر وجود ندارد. فهرست را تازه‌سازی کنید.' },
    ]);
  });

  describe("the System Admin's composition correction (issue #136)", () => {
    const rootMessageOf = (body: unknown) =>
      mapProductFormError(
        problemResponse(400, body),
        productForm({
          name: 'ویجت',
          naming: 'path',
          code: '7',
          folderId: 'root',
          components: oneValidComponent,
        }),
      );

    it('names the standard BOMs a standard weight is missing for, each once', () => {
      expect(
        rootMessageOf({
          type: PROBLEM.standardWeightRequired,
          missing: [
            { miCode: 'MI-100', componentName: 'مغزی', materialName: 'قلع' },
            { miCode: 'MI-200', componentName: 'مغزی', materialName: 'قلع' },
            { miCode: 'MI-200', componentName: 'زره', materialName: 'فولاد' },
          ],
        }),
      ).toEqual([
        {
          kind: 'server',
          message:
            'وزن استاندارد مواد اولیهٔ تازه برای آنالیز استاندارد «MI-100»، «MI-200» وارد نشده است.',
        },
      ]);
    });

    it('says the standard BOMs changed when a weight named one no longer of the product', () => {
      expect(
        rootMessageOf({
          type: PROBLEM.standardWeightRequired,
          missing: [],
          unknownStandardBomIds: ['x'],
        }),
      ).toEqual([
        {
          kind: 'server',
          message:
            'آنالیزهای استاندارد این محصول در این فاصله تغییر کرده است. دوباره «ثبت محصول» را بزنید.',
        },
      ]);
    });

    it('names a material that would be in one component twice', () => {
      expect(
        rootMessageOf({
          type: PROBLEM.productCompositionDuplicateEntry,
          componentName: 'مغزی',
          materialName: 'مسی',
        }),
      ).toEqual([
        { kind: 'server', message: 'مواد اولیه «مسی» نمی‌تواند دو بار در جز «مغزی» باشد.' },
      ]);
    });

    it('names a component that would be in the product twice', () => {
      expect(
        rootMessageOf({ type: PROBLEM.productCompositionDuplicateEntry, componentName: 'مغزی' }),
      ).toEqual([{ kind: 'server', message: 'جز «مغزی» نمی‌تواند دو بار در محصول باشد.' }]);
    });

    it.each([PROBLEM.productCompositionEntryClaimedTwice, PROBLEM.productCompositionEntryNotFound])(
      'asks to reopen the form when the composition it opened with no longer matches (%s)',
      (type) => {
        expect(rootMessageOf({ type, entryId: 'x' })).toEqual([
          {
            kind: 'server',
            message:
              'ترکیب این محصول با آنچه فرم نشان می‌دهد یکی نیست. فرم را ببندید و دوباره باز کنید.',
          },
        ]);
      },
    );
  });

  it('reports a 403 as an access-denied message on the form root, whatever the body carries', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: oneValidComponent,
    });

    const errors = mapProductFormError(problemResponse(403, { title: 'Forbidden' }), formTree);

    expect(errors).toEqual([{ kind: 'server', message: 'شما اجازهٔ انجام این عملیات را ندارید.' }]);
  });

  it('falls back to a root message for a network failure or anything unrecognised', () => {
    const formTree = productForm({
      name: 'ویجت',
      naming: 'path',
      code: '7',
      folderId: 'root',
      components: oneValidComponent,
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
    code: '5',
    folderId: 'f1',
    components: [],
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
        problemResponse(409, { type: PROBLEM.productTreeCodeTaken, code: '5' }),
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

  it('puts a refused code on the code field', () => {
    const formTree = productForm(model);

    expect(
      mapProductFormError(
        problemResponse(400, {
          type: PROBLEM.validationError,
          errors: [{ field: 'code', message: 'code must not contain /' }],
        }),
        formTree,
      ),
    ).toEqual([
      {
        fieldTree: formTree.code,
        kind: 'server',
        message: 'کد را وارد کنید؛ علامت «/» در کد مجاز نیست.',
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
  const model: FolderFormModel = { name: 'مس', code: '4' };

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
        message: 'کد را وارد کنید؛ علامت «/» در کد مجاز نیست.',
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

  it('says the destination already holds the name or the code', () => {
    expect(mapMoveError(problemResponse(409, { type: PROBLEM.productTreeNameTaken }))).toEqual([
      {
        kind: 'server',
        message: 'در پوشهٔ مقصد، پوشه یا محصولی با همین نام وجود دارد.',
      },
    ]);
    expect(mapMoveError(problemResponse(409, { type: PROBLEM.productTreeCodeTaken }))).toEqual([
      {
        kind: 'server',
        message: 'در پوشهٔ مقصد، پوشه یا محصولی با همین کد وجود دارد.',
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
