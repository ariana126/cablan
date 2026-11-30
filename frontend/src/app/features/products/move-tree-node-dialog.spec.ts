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
): AppProductFolder => ({ id, parentId, name, code: id, fullName, fullCode: id });

const FOLDERS = [
  folder('net', null, 'شبکه', 'شبکه'),
  folder('utp', 'net', 'UTP', 'شبکه UTP'),
  folder('cu', 'utp', 'مس', 'شبکه UTP مس'),
  folder('coax', null, 'کواکسیال', 'کواکسیال'),
];

const LEGRAND: AppProduct = {
  id: 'p1',
  name: 'LEGRAND',
  naming: 'path',
  code: '7',
  folderId: 'utp',
  fullName: 'شبکه UTP LEGRAND',
  fullCode: 'net/utp/7',
  components: [],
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

  it('moves a product by its folder, keeping its code', async () => {
    const { fixture, close, httpMock, loader } = setUp({
      kind: 'product',
      product: LEGRAND,
      folders: FOLDERS,
    });
    await fixture.whenStable();
    await choose(loader, 'شبکه UTP مس', 'شبکه UTP مس');

    const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
    const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/p1' });
    expect(request.request.body).toEqual({ code: '7', folderId: 'cu' });
    request.flush(null, NO_CONTENT);
    await submitted;

    expect(close).toHaveBeenCalledWith(true);
  });

  describe('a product from before the tree, with no code yet', () => {
    const LEGACY: AppProduct = { ...LEGRAND, folderId: null, code: null, fullCode: null };

    function setValue(root: HTMLElement, label: string, value: string): void {
      const forId = Array.from(root.querySelectorAll('label'))
        .find((candidate) => candidate.textContent?.trim().startsWith(label))
        ?.getAttribute('for');
      const input = root.querySelector<HTMLInputElement>(`#${forId}`)!;
      input.value = value;
      input.dispatchEvent(new Event('input'));
    }

    it('asks for its code with the destination, saying why', async () => {
      const { fixture, root } = setUp({ kind: 'product', product: LEGACY, folders: FOLDERS });
      await fixture.whenStable();

      expect(root.textContent).toContain('این محصول هنوز کد ندارد');
      expect(
        Array.from(root.querySelectorAll('label')).map((l) => l.textContent?.trim()),
      ).toContain('کد');
    });

    it('sends nothing until a code is given', async () => {
      const { fixture, root, close, loader } = setUp({
        kind: 'product',
        product: LEGACY,
        folders: FOLDERS,
      });
      await fixture.whenStable();
      await choose(loader, 'کواکسیال', 'کواکسیال');

      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();

      expect(root.textContent).toContain('کد را وارد کنید.');
      expect(close).not.toHaveBeenCalled();
    });

    it('moves it with the code given', async () => {
      const { fixture, root, httpMock, loader } = setUp({
        kind: 'product',
        product: LEGACY,
        folders: FOLDERS,
      });
      await fixture.whenStable();
      await choose(loader, 'کواکسیال', 'کواکسیال');
      setValue(root, 'کد', '9');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/p1' });
      expect(request.request.body).toEqual({ code: '9', folderId: 'coax' });
      request.flush(null, NO_CONTENT);
      await submitted;
    });

    it('never asks a product that has a code for one', async () => {
      const { fixture, root } = setUp({ kind: 'product', product: LEGRAND, folders: FOLDERS });
      await fixture.whenStable();

      expect(
        Array.from(root.querySelectorAll('label')).map((l) => l.textContent?.trim()),
      ).not.toContain('کد');
    });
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
      code: '7',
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
