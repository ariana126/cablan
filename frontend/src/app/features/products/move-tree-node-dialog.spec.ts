import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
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
import { AppProduct } from '../../core/products/products-gateway';
import {
  answerCorrectionConfirmation,
  askedToConfirm,
} from '../../ui/correction-confirmation/testing/answer-correction-confirmation';
import { MoveTreeNodeDialog, MoveTreeNodeDialogData } from './move-tree-node-dialog';

interface Submittable {
  onSubmit(): Promise<unknown>;
}

const folder = (
  id: string,
  parentId: string | null,
  name: string,
  fullName: string,
  code: string,
): AppProductFolder => ({ id, parentId, name, code, fullName, fullCode: code });

const FOLDERS = [
  folder('net', null, 'شبکه', 'شبکه', '01'),
  folder('utp', 'net', 'UTP', 'شبکه UTP', '01'),
  folder('cu', 'utp', 'مس', 'شبکه UTP مس', '01'),
  folder('coax', null, 'کواکسیال', 'کواکسیال', '02'),
];

const LEGRAND: AppProduct = {
  id: 'p1',
  name: 'LEGRAND',
  naming: 'path',
  code: '07',
  folderId: 'utp',
  fullName: 'شبکه UTP LEGRAND',
  fullCode: '01/01/07',
};

const NO_CONTENT = { status: 204, statusText: 'No Content' } as const;

function setUp(data: MoveTreeNodeDialogData) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(MoveTreeNodeDialog);
  return {
    fixture,
    close,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
    loader: TestbedHarnessEnvironment.loader(fixture),
  };
}

async function choose(
  loader: ReturnType<typeof TestbedHarnessEnvironment.loader>,
  text: string,
  option: string,
) {
  const picker = await loader.getHarness(MatAutocompleteHarness);
  await picker.enterText(text);
  const [match] = await picker.getOptions({ text: option });
  await match.click();
}

async function offered(loader: ReturnType<typeof TestbedHarnessEnvironment.loader>) {
  const picker = await loader.getHarness(MatAutocompleteHarness);
  await picker.focus();
  await picker.enterText(' ');
  await picker.clear();
  const options = await picker.getOptions();
  return Promise.all(options.map((option) => option.getText()));
}

describe('MoveTreeNodeDialog', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  it('is titled «انتقال <name>»', async () => {
    const { fixture, root } = setUp({ kind: 'product', product: LEGRAND, folders: FOLDERS });
    await fixture.whenStable();

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('انتقال LEGRAND');
  });

  it('offers «ریشه» and every folder but the moved one and those below it', async () => {
    const utp = FOLDERS[1];
    const { fixture, loader } = setUp({ kind: 'folder', folder: utp, folders: FOLDERS });
    await fixture.whenStable();

    expect(await offered(loader)).toEqual(['ریشه', 'شبکه', 'کواکسیال']);
  });

  it('asks for a destination before sending anything', async () => {
    const { fixture, root, close } = setUp({
      kind: 'folder',
      folder: FOLDERS[2],
      folders: FOLDERS,
    });
    await fixture.whenStable();

    await (fixture.componentInstance as unknown as Submittable).onSubmit();
    await fixture.whenStable();

    expect(root.textContent).toContain('مقصد را انتخاب کنید.');
    expect(close).not.toHaveBeenCalled();
  });

  it('moves a folder into the chosen one', async () => {
    const { fixture, close, httpMock, loader } = setUp({
      kind: 'folder',
      folder: FOLDERS[2],
      folders: FOLDERS,
    });
    await fixture.whenStable();
    await choose(loader, 'کواکسیال', 'کواکسیال');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    const request = httpMock.expectOne({ method: 'POST', url: '/api/product-folders/cu/move' });
    expect(request.request.body).toEqual({ parentId: 'coax' });
    request.flush(null, NO_CONTENT);
    await submitted;

    expect(close).toHaveBeenCalledWith(true);
  });

  it('moves a folder to the root', async () => {
    const { fixture, httpMock, loader } = setUp({
      kind: 'folder',
      folder: FOLDERS[2],
      folders: FOLDERS,
    });
    await fixture.whenStable();
    await choose(loader, 'ریشه', 'ریشه');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    const request = httpMock.expectOne({ method: 'POST', url: '/api/product-folders/cu/move' });
    expect(request.request.body).toEqual({ parentId: null });
    request.flush(null, NO_CONTENT);
    await submitted;
  });

  it('shows a refused folder move in the open dialog', async () => {
    const { fixture, root, close, httpMock, loader } = setUp({
      kind: 'folder',
      folder: FOLDERS[1],
      folders: FOLDERS,
    });
    await fixture.whenStable();
    await choose(loader, 'کواکسیال', 'کواکسیال');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock
      .expectOne({ method: 'POST', url: '/api/product-folders/utp/move' })
      .flush({ type: PROBLEM.productTreeNameTaken, name: 'UTP' }, CONFLICT);
    await submitted;
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'در پوشهٔ مقصد، پوشه یا محصولی با همین نام وجود دارد.',
    );
    expect(close).not.toHaveBeenCalled();
  });

  it('never offers the System Admin a correction for a folder in use', async () => {
    const { fixture, root, httpMock, loader } = setUp({
      kind: 'folder',
      folder: FOLDERS[1],
      folders: FOLDERS,
    });
    const open = answerCorrectionConfirmation(true);
    await signInAs(Role.system_admin, httpMock);
    await fixture.whenStable();
    await choose(loader, 'کواکسیال', 'کواکسیال');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock
      .expectOne({ method: 'POST', url: '/api/product-folders/utp/move' })
      .flush(
        recordHasDependentsBody(
          [{ kind: 'product-in-use', count: 1, names: ['شبکه UTP LEGRAND'] }],
          'ProductFolder',
        ),
        CONFLICT,
      );
    await submitted;
    await fixture.whenStable();

    expect(askedToConfirm(open)).toBe(false);
    expect(root.querySelector('[role="alert"]')?.textContent).toContain('امکان ویرایش');
  });

  it('moves a product by its folder alone, the destination giving it its code', async () => {
    const { fixture, close, httpMock, loader } = setUp({
      kind: 'product',
      product: LEGRAND,
      folders: FOLDERS,
    });
    await fixture.whenStable();
    await choose(loader, 'شبکه UTP مس', 'شبکه UTP مس');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/p1' });
    expect(request.request.body).toEqual({ folderId: 'cu' });
    request.flush(null, NO_CONTENT);
    await submitted;

    expect(close).toHaveBeenCalledWith(true);
  });

  it('asks for nothing but «مقصد», for a product with no code too', async () => {
    const { fixture, root } = setUp({
      kind: 'product',
      product: { ...LEGRAND, code: null, fullCode: null },
      folders: FOLDERS,
    });
    await fixture.whenStable();

    expect(Array.from(root.querySelectorAll('label')).map((l) => l.textContent?.trim())).toEqual([
      'مقصد',
    ]);
  });

  it.each([
    [
      'کواکسیال',
      'coax',
      'ظرفیت پوشهٔ مقصد تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.',
    ],
    [
      'ریشه',
      null,
      'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.',
    ],
  ])('says a move to «%s» is refused as full, in the open dialog', async (name, id, message) => {
    const { fixture, root, close, httpMock, loader } = setUp({
      kind: 'folder',
      folder: FOLDERS[1],
      folders: FOLDERS,
    });
    await fixture.whenStable();
    await choose(loader, name, name);

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock
      .expectOne({ method: 'POST', url: '/api/product-folders/utp/move' })
      .flush({ type: PROBLEM.productTreeParentFull, folderId: id }, CONFLICT);
    await submitted;
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(message);
    expect(close).not.toHaveBeenCalled();
  });

  it("re-sends the System Admin's move of a product in use with applyToRelatedRecords", async () => {
    const { fixture, close, httpMock, loader } = setUp({
      kind: 'product',
      product: LEGRAND,
      folders: FOLDERS,
    });
    const open = answerCorrectionConfirmation(true);
    await signInAs(Role.system_admin, httpMock);
    await fixture.whenStable();
    await choose(loader, 'شبکه UTP مس', 'شبکه UTP مس');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock
      .expectOne({ method: 'PATCH', url: '/api/products/p1' })
      .flush(
        recordHasDependentsBody([{ kind: 'standard-bom', count: 1, names: ['MI-100'] }], 'Product'),
        CONFLICT,
      );
    const corrected = await vi.waitFor(() =>
      httpMock.expectOne({ method: 'PATCH', url: '/api/products/p1' }),
    );
    expect(corrected.request.body).toEqual({
      folderId: 'cu',
      applyToRelatedRecords: true,
    });
    corrected.flush(null, NO_CONTENT);
    await submitted;

    expect(askedToConfirm(open)).toBe(true);
    expect(close).toHaveBeenCalledWith(true);
  });

  it('shows a product in use refused to anyone else, in the open dialog', async () => {
    const { fixture, root, close, httpMock, loader } = setUp({
      kind: 'product',
      product: LEGRAND,
      folders: FOLDERS,
    });
    await signInAs(Role.management, httpMock);
    await fixture.whenStable();
    await choose(loader, 'شبکه UTP مس', 'شبکه UTP مس');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    httpMock
      .expectOne({ method: 'PATCH', url: '/api/products/p1' })
      .flush(
        recordHasDependentsBody([{ kind: 'standard-bom', count: 1, names: ['MI-100'] }], 'Product'),
        CONFLICT,
      );
    await submitted;
    await fixture.whenStable();

    expect(root.querySelector('[role="alert"]')?.textContent).toContain(
      'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
    );
    expect(close).not.toHaveBeenCalled();
  });
});
