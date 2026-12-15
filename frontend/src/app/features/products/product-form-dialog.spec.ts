import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { AppProductFolder } from '../../core/products/product-folders-gateway';
import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { Role } from '../../api/model';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import {
  answerCorrectionConfirmation,
  askedToConfirm,
} from '../../ui/correction-confirmation/testing/answer-correction-confirmation';
import { ProductFormDialog, ProductFormDialogData } from './product-form-dialog';

/** The subset of the submit pipeline a spec needs to await directly. */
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
  const match = labels.find((element) => element.textContent?.trim().startsWith(label));
  const forAttr = match?.getAttribute('for');
  return forAttr ? root.querySelector(`#${forAttr}`) : null;
}

/** A button by its visible text. */
function buttonWithText(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

/** Plain `Omit` over a discriminated union collapses the discriminant — this distributes it over
 * each member first, so `{ mode: 'edit'; product }` still type-checks. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** The product tree's folders the «پوشه» picker offers. */
const registeredFolders: AppProductFolder[] = [
  { id: 'f1', parentId: null, name: 'شبکه', code: '02', fullName: 'شبکه', fullCode: '02' },
  { id: 'f2', parentId: 'f1', name: 'UTP', code: '03', fullName: 'شبکه UTP', fullCode: '02/03' },
];

function setUp(data: DistributiveOmit<ProductFormDialogData, 'folders'>) {
  const close = vi.fn();

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          ...data,
          folders: registeredFolders,
        },
      },
    ],
  });

  const fixture = TestBed.createComponent(ProductFormDialog);
  const httpMock = TestBed.inject(HttpTestingController);

  return { fixture, close, httpMock, root: fixture.nativeElement as HTMLElement };
}

describe('ProductFormDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('create mode', () => {
    it('starts with an empty name field', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('');
    });

    // MI design: a product's composition is its MIs', so the product form has none.
    it('offers no composition', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(root.querySelector('fieldset.component-row')).toBeNull();
      expect(buttonWithText(root, 'افزودن جز')).toBeUndefined();
    });

    it('registers the product and closes with the registered product', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        folderId: null,
      });
      request.flush(
        {
          id: '1',
          name: 'ویجت',
        },
        { status: 201, statusText: 'Created' },
      );
      await submitted;

      expect(close).toHaveBeenCalledWith(
        expect.objectContaining({
          id: '1',
          name: 'ویجت',
        }),
      );
    });

    it('offers «پوشه», starting at the root, and no «کد»: the system assigns it', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')).toBeNull();
      expect(root.textContent).toContain('کد محصول را سیستم هنگام ثبت تعیین می‌کند.');
      expect(findByLabel(root, 'پوشه')?.value).toBe('ریشه');
    });

    it('starts in the folder it was opened in («محصول جدید در اینجا»)', async () => {
      const { fixture, root } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();

      expect(findByLabel(root, 'پوشه')?.value).toBe('شبکه UTP');
    });

    it('registers the product in the folder chosen in «پوشه»', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'LEGRAND');
      const dialog = fixture.componentInstance as unknown as Submittable;

      const submitted = dialog.onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'LEGRAND',
        naming: 'path',
        folderId: 'f2',
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it.each([
      ['f2', 'ظرفیت این پوشه تکمیل است؛ در هر پوشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'],
      [null, 'ظرفیت ریشهٔ درخت تکمیل است؛ در ریشه حداکثر ۹۹ پوشه و محصول، روی هم، جا می‌گیرد.'],
    ])("says a full parent (%s) in the form's alert, and stays open", async (folderId, message) => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', folderId });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'CCA');

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/products' })
        .flush({ type: PROBLEM.productTreeParentFull, folderId }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')?.textContent).toContain(message);
      expect(close).not.toHaveBeenCalled();
    });
  });

  describe('create mode from a similar product (issue #133)', () => {
    const source = {
      id: 'product-1',
      name: 'کابل منبع',
      naming: 'path' as const,
      code: '09',
      folderId: 'f1',
      fullName: 'شبکه کابل منبع',
      fullCode: '02/09',
    };

    it('opens as the create form, pre-filled with the name', async () => {
      const { fixture, root } = setUp({ mode: 'create', source });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain('افزودن محصول');
      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('کابل منبع');
    });

    it("starts in the source's folder, without its code", async () => {
      const { fixture, root } = setUp({ mode: 'create', source });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')).toBeNull();
      expect(findByLabel(root, 'پوشه')?.value).toBe('شبکه');
    });

    it("says in the form's alert, and stays open, when the copy saved unchanged clashes on its name", async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', source });
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/products' })
        .flush({ type: PROBLEM.productTreeNameTaken, name: 'کابل منبع' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'این نام در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      );
      expect(close).not.toHaveBeenCalled();
    });

    it("registers the copy as a new product, carrying none of the source's ids", async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', source });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'کابل مشابه');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'کابل مشابه',
        naming: 'path',
        folderId: 'f1',
      });
      request.flush(
        { id: 'product-2', name: 'کابل مشابه' },
        { status: 201, statusText: 'Created' },
      );
      await submitted;

      expect(close).toHaveBeenCalledWith(expect.objectContaining({ id: 'product-2' }));
    });
  });

  describe('edit mode', () => {
    const product = {
      id: 'product-1',
      name: 'ویجت',
      naming: 'path' as const,
      code: '07',
      folderId: null,
      fullName: 'ویجت',
      fullCode: '07',
    };

    it('pre-fills the form from the given product', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('ویجت');
      expect(findByLabel(root, 'کد')?.value).toBe('07');
    });

    // Issue #137: moving a product is the System Admin's alone, so «پوشه» is offered only when the
    // page says the role may move it — and a missing answer offers nothing.
    it('offers no «پوشه» unless the product may be moved', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')?.value).toBe('07');
      expect(findByLabel(root, 'پوشه')).toBeNull();
    });

    it('offers «پوشه» at the product’s folder when it may be moved', async () => {
      const { fixture, root } = setUp({
        mode: 'edit',
        product: { ...product, folderId: 'f2' },
        canMove: true,
      });
      await fixture.whenStable();

      expect(findByLabel(root, 'پوشه')?.value).toBe('شبکه UTP');
    });

    it('edits the code of a product in a folder without sending a folder, when it may not be moved', async () => {
      const { fixture, root, close, httpMock } = setUp({
        mode: 'edit',
        product: { ...product, folderId: 'f2' },
        canMove: false,
      });
      await fixture.whenStable();

      setValue(findByLabel(root, 'کد'), '۰۸');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        code: '08',
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('edits the product name only, sending no code', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت جدید');
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Submittable;
      const submitted = dialog.onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({
        name: 'ویجت جدید',
        naming: 'path',
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('renames a product still coded tmp-3 without sending its code', async () => {
      const { fixture, root, close, httpMock } = setUp({
        mode: 'edit',
        product: { ...product, code: 'tmp-3', fullCode: 'tmp-3' },
      });
      await fixture.whenStable();
      expect(findByLabel(root, 'کد')?.value).toBe('tmp-3');
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت جدید');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({ name: 'ویجت جدید', naming: 'path' });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it.each(['', '5', '00', '100', 'ABC', 'tmp-4'])(
      'refuses a code changed to «%s» before sending anything',
      async (code) => {
        const { fixture, root, close } = setUp({ mode: 'edit', product });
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

    it("says a code taken in the same folder in the form's alert", async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد'), '04');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'PATCH', url: '/api/products/product-1' })
        .flush({ type: PROBLEM.productTreeCodeTaken, code: '04' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      // The form's alert, not a field error: it is what tells the visitor the form was answered.
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      );
    });

    describe('once «پوشه» names another folder', () => {
      const CODE_NOTE = 'با جابه‌جایی محصول، سیستم کد آن را در پوشهٔ مقصد تعیین می‌کند.';

      async function openMovable() {
        const context = setUp({ mode: 'edit', product, canMove: true });
        await context.fixture.whenStable();
        const picker = await TestbedHarnessEnvironment.loader(context.fixture).getHarness(
          MatAutocompleteHarness,
        );
        const chooseFolder = async (name: string) => {
          await picker.clear();
          await picker.enterText(name);
          const [option] = await picker.getOptions({ text: name });
          await option.click();
        };
        return { ...context, chooseFolder };
      }

      it('replaces «کد» with a note that the new folder assigns it, and sends no code', async () => {
        const { root, fixture, httpMock, chooseFolder } = await openMovable();
        // Even a code typed, wrongly, before the folder was changed.
        setValue(findByLabel(root, 'کد'), '5');
        await chooseFolder('شبکه UTP');

        expect(findByLabel(root, 'کد')).toBeNull();
        expect(root.textContent).toContain(CODE_NOTE);

        const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
        const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
        expect(request.request.body).toEqual({ name: 'ویجت', naming: 'path', folderId: 'f2' });
        request.flush(null, { status: 204, statusText: 'No Content' });
        await submitted;
      });

      it('gives «کد» back when the product returns to its own folder', async () => {
        const { root, chooseFolder } = await openMovable();
        await chooseFolder('شبکه UTP');
        await chooseFolder('ریشه');

        expect(findByLabel(root, 'کد')?.value).toBe('07');
        expect(root.textContent).not.toContain(CODE_NOTE);
      });

      it("says the new folder is full in the form's alert", async () => {
        const { root, fixture, close, httpMock, chooseFolder } = await openMovable();
        await chooseFolder('شبکه UTP');

        const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
        httpMock
          .expectOne({ method: 'PATCH', url: '/api/products/product-1' })
          .flush({ type: PROBLEM.productTreeParentFull, folderId: 'f2' }, CONFLICT);
        await submitted;
        await fixture.whenStable();

        expect(root.querySelector('[role="alert"]')?.textContent).toContain('ظرفیت این پوشه');
        expect(close).not.toHaveBeenCalled();
      });
    });

    it('says which MI uses the product and keeps the edit when a change is refused', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت دو');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'PATCH', url: '/api/products/product-1' })
        .flush(
          recordHasDependentsBody(
            [{ kind: 'manufacturing-instruction', count: 1, names: ['MI-100'] }],
            'Product',
          ),
          CONFLICT,
        );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ روش تولید («MI-100») استفاده شده است.',
      );
      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('ویجت دو');
    });
  });

  describe("the System Admin's correction of a product in use (issue #110)", () => {
    const product = {
      id: 'product-1',
      name: 'کابل NYY',
      naming: 'path' as const,
      code: '07',
      folderId: null,
      fullName: 'کابل NYY',
      fullCode: '07',
    };
    const PATCH = { method: 'PATCH', url: '/api/products/product-1' };
    const IN_USE = recordHasDependentsBody(
      [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
      'Product',
    );

    async function editAsSystemAdmin(answer: boolean) {
      localStorage.clear();
      const context = setUp({ mode: 'edit', product });
      const open = answerCorrectionConfirmation(answer);
      await signInAs(Role.system_admin, context.httpMock);
      await context.fixture.whenStable();
      return { ...context, open };
    }

    it('re-sends a rename with the correction applied once confirmed', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin(true);
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'کابل NYY-J');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        name: 'کابل NYY-J',
        naming: 'path',
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });
  });

  describe('naming (issue #141)', () => {
    const squeeze = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim();

    /** The radiogroup named by what its `aria-labelledby` points at. */
    const namingGroup = (root: HTMLElement) =>
      Array.from(root.querySelectorAll<HTMLElement>('[role="radiogroup"]')).find(
        (group) =>
          squeeze(root.querySelector(`#${group.getAttribute('aria-labelledby')}`)?.textContent) ===
          'نحوه نام‌گذاری',
      );

    const namingRadio = (root: HTMLElement, label: string) => {
      const labelElement = Array.from(namingGroup(root)?.querySelectorAll('label') ?? []).find(
        (element) => squeeze(element.textContent) === label,
      );
      const id = labelElement?.getAttribute('for');
      return id ? root.querySelector<HTMLInputElement>(`#${id}`) : null;
    };

    /** The `<output>` its `<label for>` names «نام کامل محصول». */
    const preview = (root: HTMLElement) => {
      const label = Array.from(root.querySelectorAll('label')).find(
        (element) => squeeze(element.textContent) === 'نام کامل محصول',
      );
      return root.querySelector<HTMLOutputElement>(`output#${label?.getAttribute('for')}`);
    };

    async function chooseNaming(
      fixture: { whenStable(): Promise<unknown> },
      root: HTMLElement,
      label: string,
    ) {
      namingRadio(root, label)?.click();
      await fixture.whenStable();
    }

    const manualProduct = {
      id: 'product-9',
      name: 'کابل شبکه ویژه',
      naming: 'manual' as const,
      code: '07',
      folderId: 'f2',
      fullName: 'کابل شبکه ویژه',
      fullCode: '02/03/07',
    };

    it('offers «بر اساس مسیر» and «دستی» under «نحوه نام‌گذاری», path naming chosen', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(namingGroup(root)).toBeDefined();
      expect(namingRadio(root, 'بر اساس مسیر')?.checked).toBe(true);
    });

    it("previews the full name as the chosen folder's names and the closing phrase", async () => {
      const { fixture, root } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      expect(squeeze(preview(root)?.textContent)).toBe('شبکه UTP');

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'LEGRAND');
      await fixture.whenStable();

      expect(squeeze(preview(root)?.textContent)).toBe('شبکه UTP LEGRAND');
    });

    it('says the full name is still empty at the root with no closing phrase', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(squeeze(preview(root)?.textContent)).toBe('');
      expect(root.textContent).toContain('نام کامل محصول هنوز خالی است.');
    });

    it('registers a product in a folder with no closing phrase, named by its path', async () => {
      const { fixture, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: '',
        naming: 'path',
        folderId: 'f2',
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('refuses, before sending anything, a product at the root with no closing phrase', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();

      expect(root.textContent).toContain('در ریشه، عبارت تکمیلی را وارد کنید.');
    });

    it('relabels the field «نام کامل» in manual naming, starting from the full name the path made', async () => {
      const { fixture, root } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'LEGRAND');
      await fixture.whenStable();

      await chooseNaming(fixture, root, 'دستی');

      expect(namingRadio(root, 'دستی')?.checked).toBe(true);
      expect(findByLabel(root, 'عبارت تکمیلی')).toBeNull();
      expect(findByLabel(root, 'نام کامل')?.value).toBe('شبکه UTP LEGRAND');
      expect(squeeze(preview(root)?.textContent)).toBe('شبکه UTP LEGRAND');
    });

    it('registers a manually named product with the name as typed, whatever its folder', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      await chooseNaming(fixture, root, 'دستی');
      setValue(findByLabel(root, 'نام کامل'), 'کابل شبکه ویژه');
      await fixture.whenStable();
      expect(squeeze(preview(root)?.textContent)).toBe('کابل شبکه ویژه');

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'کابل شبکه ویژه',
        naming: 'manual',
        folderId: 'f2',
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('refuses an empty manual name before sending anything', async () => {
      const { fixture, root } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      await chooseNaming(fixture, root, 'دستی');
      setValue(findByLabel(root, 'نام کامل'), '');

      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();

      expect(root.textContent).toContain('نام کامل را وارد کنید.');
    });

    it("shows the API's refusal of an empty full name under the field", async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock.expectOne({ method: 'POST', url: '/api/products' }).flush(
        {
          type: PROBLEM.validationError,
          errors: [{ field: 'name', message: 'name should not be empty' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('mat-error')?.textContent).toContain(
        'نام کامل محصول خالی است؛ عبارت تکمیلی را وارد کنید.',
      );
    });

    it('opens the edit of a manually named product in manual naming, with its name', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product: manualProduct, canMove: true });
      await fixture.whenStable();

      expect(namingRadio(root, 'دستی')?.checked).toBe(true);
      expect(findByLabel(root, 'نام کامل')?.value).toBe('کابل شبکه ویژه');
      expect(squeeze(preview(root)?.textContent)).toBe('کابل شبکه ویژه');
    });

    it('sends a change from manual to path naming with the closing phrase', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'edit', product: manualProduct });
      await fixture.whenStable();
      await chooseNaming(fixture, root, 'بر اساس مسیر');
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویژه');
      await fixture.whenStable();
      expect(squeeze(preview(root)?.textContent)).toBe('شبکه UTP ویژه');

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-9' });
      expect(request.request.body).toEqual({
        name: 'ویژه',
        naming: 'path',
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;
    });

    it('opens a similar product of a manually named one in manual naming, with its name', async () => {
      const { fixture, root } = setUp({ mode: 'create', source: manualProduct });
      await fixture.whenStable();

      expect(namingRadio(root, 'دستی')?.checked).toBe(true);
      expect(findByLabel(root, 'نام کامل')?.value).toBe('کابل شبکه ویژه');
    });

    it("re-sends the System Admin's naming change of a product in use once confirmed", async () => {
      localStorage.clear();
      const pathNamed = {
        ...manualProduct,
        naming: 'path' as const,
        name: 'ویژه',
        fullName: 'شبکه UTP ویژه',
      };
      const context = setUp({ mode: 'edit', product: pathNamed });
      const open = answerCorrectionConfirmation(true);
      await signInAs(Role.system_admin, context.httpMock);
      const { fixture, root, close, httpMock } = context;
      await fixture.whenStable();
      await chooseNaming(fixture, root, 'دستی');
      setValue(findByLabel(root, 'نام کامل'), 'کابل شبکه ویژه');
      await fixture.whenStable();

      const PATCH = { method: 'PATCH', url: '/api/products/product-9' };
      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock
        .expectOne(PATCH)
        .flush(
          recordHasDependentsBody(
            [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
            'Product',
          ),
          CONFLICT,
        );
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        name: 'کابل شبکه ویژه',
        naming: 'manual',
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });
  });
});
