import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { AppComponent as AppComponentRecord } from '../../core/components/components-gateway';
import { AppMaterial } from '../../core/materials/materials-gateway';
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
import { CorrectionConfirmationDialog } from '../../ui/correction-confirmation/correction-confirmation-dialog';
import { ProductFormDialog, ProductFormDialogData } from './product-form-dialog';
import { StandardWeightsDialog } from './standard-weights-dialog';

/** The subset of the submit pipeline a spec needs to await directly. */
interface Submittable {
  onSubmit(): Promise<unknown>;
}

/** The one selection event a spec has to drive directly: a native `mat-select` overlay doesn't open
 * in jsdom the way a click would in a real browser, so tests call the dialog's own
 * `(selectionChange)` handlers exactly as the template does — see `bom-form-dialog.spec.ts` for the
 * same convention. */
interface Selectable {
  onComponentNameChange(componentIndex: number, name: string): void;
  onMaterialNameChange(componentIndex: number, materialIndex: number, name: string): void;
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

/** Every component row, in DOM order — the fieldset markup `role="group"` locates in the real app. */
function componentRows(root: HTMLElement): HTMLElement[] {
  return Array.from(root.querySelectorAll('fieldset.component-row'));
}

function materialRows(componentRow: HTMLElement): HTMLElement[] {
  return Array.from(componentRow.querySelectorAll('fieldset.material-row'));
}

/** A button by its visible text. */
function buttonWithText(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

/** A button by its accessible name — how the acceptance suite finds the reorder controls. */
function buttonNamed(root: HTMLElement, name: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.getAttribute('aria-label') === name,
  );
}

/** The component names on screen, top to bottom. */
function componentNamesOnScreen(root: HTMLElement): (string | undefined)[] {
  return componentRows(root).map((row) => findByLabel(row, 'اسم جز')?.value);
}

/** The registered `components`/`materials` lists the picker is built from — broad enough to cover
 * every name any test below selects, mirroring how the real lists span every product. */
const registeredComponents: AppComponentRecord[] = [
  { id: 'rc-1', name: 'پیچ شش‌گوش' },
  { id: 'rc-2', name: 'جز یک' },
  { id: 'rc-3', name: 'جز دو' },
  { id: 'rc-4', name: 'جز جدید' },
];
const registeredMaterials: AppMaterial[] = [
  { id: 'rm-1', name: 'میلگرد فولادی', code: 'RM-001' },
  { id: 'rm-2', name: 'روکش رنگ', code: 'PT-12' },
  { id: 'rm-3', name: 'مواد یک', code: 'M-1' },
  { id: 'rm-4', name: 'مواد دو', code: 'M-2' },
];

/** Plain `Omit` over a discriminated union collapses the discriminant — this distributes it over
 * each member first, so `{ mode: 'edit'; product }` still type-checks. */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

/** The product tree's folders the «پوشه» picker offers. */
const registeredFolders: AppProductFolder[] = [
  { id: 'f1', parentId: null, name: 'شبکه', code: '02', fullName: 'شبکه', fullCode: '02' },
  { id: 'f2', parentId: 'f1', name: 'UTP', code: '003', fullName: 'شبکه UTP', fullCode: '02/003' },
];

function setUp(
  data: DistributiveOmit<ProductFormDialogData, 'components' | 'materials' | 'folders'>,
) {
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
          components: registeredComponents,
          materials: registeredMaterials,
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
    it('starts with an empty name field and no component rows', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('');
      expect(componentRows(root)).toHaveLength(0);
    });

    it('adds a component row with no material rows, then a material row within it', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const [row] = componentRows(root);
      expect(row).toBeDefined();
      expect(materialRows(row)).toHaveLength(0);

      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(materialRows(row)).toHaveLength(1);
    });

    it('removes a component row', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      expect(componentRows(root)).toHaveLength(1);

      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'حذف جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(componentRows(root)).toHaveLength(0);
    });

    it('removes a material row', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      expect(materialRows(row)).toHaveLength(1);

      const [materialRow] = materialRows(row);
      Array.from(materialRow.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'حذف مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(materialRows(row)).toHaveLength(0);
    });

    it('registers the product with its nested components and materials, and closes with the registered product', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');

      setValue(findByLabel(root, 'کد'), '7');
      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      await fixture.whenStable();

      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      dialog.onMaterialNameChange(0, 0, 'میلگرد فولادی');
      await fixture.whenStable();

      const submittable = dialog as unknown as Submittable;
      const submitted = submittable.onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        code: '7',
        folderId: null,
        components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
      });
      request.flush(
        {
          id: '1',
          name: 'ویجت',
          components: [
            { id: 'c1', name: 'پیچ شش‌گوش', materials: [{ id: 'm1', name: 'میلگرد فولادی' }] },
          ],
        },
        { status: 201, statusText: 'Created' },
      );
      await submitted;

      expect(close).toHaveBeenCalledWith(
        expect.objectContaining({
          id: '1',
          name: 'ویجت',
          components: [
            { id: 'c1', name: 'پیچ شش‌گوش', materials: [{ id: 'm1', name: 'میلگرد فولادی' }] },
          ],
        }),
      );
    });

    it('offers «کد» and «پوشه», the folder starting at the root', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')?.value).toBe('');
      expect(findByLabel(root, 'پوشه')?.value).toBe('ریشه');
    });

    it('starts in the folder it was opened in («محصول جدید در اینجا»)', async () => {
      const { fixture, root } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();

      expect(findByLabel(root, 'پوشه')?.value).toBe('شبکه UTP');
    });

    it('registers the product with its code in the folder chosen in «پوشه»', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'LEGRAND');
      setValue(findByLabel(root, 'کد'), '۰۰۷');
      buttonWithText(root, 'افزودن جز')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      buttonWithText(componentRows(root)[0], 'افزودن مواد اولیه')?.dispatchEvent(
        new Event('click'),
      );
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable & Submittable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      dialog.onMaterialNameChange(0, 0, 'میلگرد فولادی');
      await fixture.whenStable();

      const submitted = dialog.onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'LEGRAND',
        naming: 'path',
        code: '۰۰۷',
        folderId: 'f2',
        components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('refuses an empty code, and a code with «/», before sending anything', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'LEGRAND');
      await fixture.whenStable();

      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();
      expect(root.textContent).toContain('کد را وارد کنید.');

      setValue(findByLabel(root, 'کد'), '02/1');
      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();
      expect(root.textContent).toContain('علامت «/» در کد مجاز نیست.');
    });

    it("says a code taken in the same folder in the form's alert", async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'CCA');
      setValue(findByLabel(root, 'کد'), '4');
      buttonWithText(root, 'افزودن جز')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      buttonWithText(componentRows(root)[0], 'افزودن مواد اولیه')?.dispatchEvent(
        new Event('click'),
      );
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable & Submittable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      dialog.onMaterialNameChange(0, 0, 'میلگرد فولادی');
      await fixture.whenStable();

      const submitted = dialog.onSubmit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/products' })
        .flush({ type: PROBLEM.productTreeCodeTaken, code: '4' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      // The form's alert, not a field error: it is what tells the visitor the form was answered.
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'این کد در همین پوشه برای پوشه یا محصول دیگری ثبت شده است.',
      );
    });

    it("finds a material in its picker by the material's code, lists it by name alone, and stores the name", async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');

      setValue(findByLabel(root, 'کد'), '7');
      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      await fixture.whenStable();

      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const loader = TestbedHarnessEnvironment.loader(fixture);
      // «پوشه», then the component's picker, then the material's.
      const [, , materialPicker] = await loader.getAllHarnesses(MatAutocompleteHarness);
      await materialPicker.enterText('pt-12');
      const options = await materialPicker.getOptions();
      expect(await Promise.all(options.map((option) => option.getText()))).toEqual(['روکش رنگ']);
      await options[0].click();
      await fixture.whenStable();

      const submitted = (dialog as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        code: '7',
        folderId: null,
        components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'روکش رنگ' }] }],
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    });

    it('shows a root error and does not submit when there are no components', async () => {
      const { fixture, root, close } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');

      setValue(findByLabel(root, 'کد'), '7');
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Submittable;
      await dialog.onSubmit();
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      const alert = root.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('هر محصول باید حداقل یک جز داشته باشد.');
    });

    it('shows a root error when a component has no materials', async () => {
      const { fixture, root, close } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');

      setValue(findByLabel(root, 'کد'), '7');
      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      await fixture.whenStable();

      const submittable = dialog as unknown as Submittable;
      await submittable.onSubmit();
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      const alert = root.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('هر جز باید حداقل یک مواد اولیه داشته باشد.');
    });

    it('reports an unselected component name on that row, not the form root', async () => {
      const { fixture, root, close } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');

      setValue(findByLabel(root, 'کد'), '7');
      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onMaterialNameChange(0, 0, 'میلگرد فولادی');
      await fixture.whenStable();

      const submittable = dialog as unknown as Submittable;
      await submittable.onSubmit();
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      const componentField = findByLabel(row, 'اسم جز')?.closest('mat-form-field');
      expect(componentField?.textContent).toContain('یک جز را انتخاب کنید');
    });

    it('reports a component that is no longer registered on that component field', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت');

      setValue(findByLabel(root, 'کد'), '7');
      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      await fixture.whenStable();
      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      dialog.onMaterialNameChange(0, 0, 'میلگرد فولادی');
      await fixture.whenStable();

      const submittable = dialog as unknown as Submittable;
      const submitted = submittable.onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      request.flush(
        {
          type: PROBLEM.componentNotRegistered,
          title: 'Component Not Registered',
          status: 400,
          componentName: 'پیچ شش‌گوش',
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      const componentField = findByLabel(row, 'اسم جز')?.closest('mat-form-field');
      expect(componentField?.textContent).toContain('این جز ثبت نشده است');
    });
  });

  describe('create mode from a similar product (issue #133)', () => {
    const source = {
      id: 'product-1',
      name: 'کابل منبع',
      naming: 'path' as const,
      code: '9',
      folderId: 'f1',
      fullName: 'شبکه کابل منبع',
      fullCode: '02/9',
      components: [
        { id: 'component-2', name: 'جز دو', materials: [{ id: 'material-4', name: 'مواد دو' }] },
        {
          id: 'component-1',
          name: 'جز یک',
          materials: [
            { id: 'material-3', name: 'مواد یک' },
            { id: 'material-1', name: 'میلگرد فولادی' },
          ],
        },
      ],
    };

    it('opens as the create form, pre-filled with the name and every component and material in the stored order', async () => {
      const { fixture, root } = setUp({ mode: 'create', source });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain('افزودن محصول');
      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('کابل منبع');
      expect(componentNamesOnScreen(root)).toEqual(['جز دو', 'جز یک']);
      const materialsOnScreen = componentRows(root).map((row) =>
        materialRows(row).map((materialRow) => findByLabel(materialRow, 'اسم مواد اولیه')?.value),
      );
      expect(materialsOnScreen).toEqual([['مواد دو'], ['مواد یک', 'میلگرد فولادی']]);
    });

    it("starts in the source's folder, with its code", async () => {
      const { fixture, root } = setUp({ mode: 'create', source });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')?.value).toBe('9');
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
        code: '9',
        folderId: 'f1',
        components: [
          { name: 'جز دو', materials: [{ name: 'مواد دو' }] },
          { name: 'جز یک', materials: [{ name: 'مواد یک' }, { name: 'میلگرد فولادی' }] },
        ],
      });
      request.flush(
        { id: 'product-2', name: 'کابل مشابه' },
        { status: 201, statusText: 'Created' },
      );
      await submitted;

      expect(close).toHaveBeenCalledWith(expect.objectContaining({ id: 'product-2' }));
    });
  });

  describe('empty registered lists', () => {
    it('offers no way to add a component when none is registered', async () => {
      const close = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: MatDialogRef, useValue: { close } },
          {
            provide: MAT_DIALOG_DATA,
            useValue: { mode: 'create', components: [], materials: [], folders: [] },
          },
        ],
      });
      const fixture = TestBed.createComponent(ProductFormDialog);
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;

      expect(
        Array.from(root.querySelectorAll('button')).find(
          (button) => button.textContent?.trim() === 'افزودن جز',
        ),
      ).toBeUndefined();
      expect(root.textContent).toContain('هیچ جزی ثبت نشده است');
    });
  });

  describe('edit mode', () => {
    const product = {
      id: 'product-1',
      name: 'ویجت',
      naming: 'path' as const,
      code: '7',
      folderId: null,
      fullName: 'ویجت',
      fullCode: '7',
      components: [
        {
          id: 'component-1',
          name: 'پیچ شش‌گوش',
          materials: [{ id: 'material-1', name: 'میلگرد فولادی' }],
        },
      ],
    };

    it('pre-fills the form from the given product, components and materials included', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      expect(findByLabel(root, 'عبارت تکمیلی')?.value).toBe('ویجت');
      const [row] = componentRows(root);
      expect(findByLabel(row, 'اسم جز')?.value).toBe('پیچ شش‌گوش');
      const [materialRow] = materialRows(row);
      expect(findByLabel(materialRow, 'اسم مواد اولیه')?.value).toBe('میلگرد فولادی');
    });

    // Issue #137: moving a product is the System Admin's alone, so «پوشه» is offered only when the
    // page says the role may move it — and a missing answer offers nothing.
    it('offers no «پوشه» unless the product may be moved', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      expect(findByLabel(root, 'کد')?.value).toBe('7');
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

      setValue(findByLabel(root, 'کد'), '8');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        code: '8',
        components: [
          {
            id: 'component-1',
            name: 'پیچ شش‌گوش',
            materials: [{ id: 'material-1', name: 'میلگرد فولادی' }],
          },
        ],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('edits the product name only, sending every original id and unchanged name back for a pure rename', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'ویجت جدید');
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Submittable;
      const submitted = dialog.onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      // Attaching each existing row's own id is what makes resending its unchanged name safe: the
      // backend reuses a row carrying an id from this product's current composition instead of
      // treating it as a brand-new, colliding one — see `EditProductComponentDto`/
      // `EditProductMaterialDto`. Sending `components` is no longer something to dodge.
      expect(request.request.body).toEqual({
        name: 'ویجت جدید',
        naming: 'path',
        code: '7',
        components: [
          {
            id: 'component-1',
            name: 'پیچ شش‌گوش',
            materials: [{ id: 'material-1', name: 'میلگرد فولادی' }],
          },
        ],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('attaches ids to the existing component and material and omits one for a freshly added material', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onMaterialNameChange(0, 1, 'روکش رنگ');
      await fixture.whenStable();

      const submittable = dialog as unknown as Submittable;
      const submitted = submittable.onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        code: '7',
        components: [
          {
            id: 'component-1',
            name: 'پیچ شش‌گوش',
            materials: [{ id: 'material-1', name: 'میلگرد فولادی' }, { name: 'روکش رنگ' }],
          },
        ],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('keeps each remaining row paired with its own id after an earlier row is removed', async () => {
      const twoComponentProduct = {
        id: 'product-1',
        name: 'ویجت',
        naming: 'path' as const,
        code: '7',
        folderId: null,
        fullName: 'ویجت',
        fullCode: '7',
        components: [
          {
            id: 'component-1',
            name: 'جز یک',
            materials: [{ id: 'material-1', name: 'مواد یک' }],
          },
          {
            id: 'component-2',
            name: 'جز دو',
            materials: [{ id: 'material-2', name: 'مواد دو' }],
          },
        ],
      };
      const { fixture, root, close, httpMock } = setUp({
        mode: 'edit',
        product: twoComponentProduct,
      });
      await fixture.whenStable();

      // Removing the first row must not shift `component-2`'s id onto the row that slides into its
      // place — an index-based reconciliation done at submit time would get this wrong.
      const [firstRow] = componentRows(root);
      Array.from(firstRow.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'حذف جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const dialog = fixture.componentInstance as unknown as Submittable;
      const submitted = dialog.onSubmit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({
        name: 'ویجت',
        naming: 'path',
        code: '7',
        components: [
          {
            id: 'component-2',
            name: 'جز دو',
            materials: [{ id: 'material-2', name: 'مواد دو' }],
          },
        ],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('says which standard BOM uses the product and keeps the edited composition when a change is refused', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      const [row] = componentRows(root);
      Array.from(row.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن مواد اولیه')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onMaterialNameChange(0, 1, 'روکش رنگ');
      await fixture.whenStable();

      const submitted = (dialog as unknown as Submittable).onSubmit();
      httpMock
        .expectOne({ method: 'PATCH', url: '/api/products/product-1' })
        .flush(
          recordHasDependentsBody(
            [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
            'Product',
          ),
          CONFLICT,
        );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
      );
      const [refusedRow] = componentRows(root);
      expect(findByLabel(refusedRow, 'اسم جز')?.value).toBe('پیچ شش‌گوش');
      expect(materialRows(refusedRow)).toHaveLength(2);
    });

    it('shows a root error when a component added to an already-populated edit form has no materials', async () => {
      const { fixture, root, close } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      // The existing component (with its own material) is already on the form when this one is
      // added — unlike the create-mode "no materials" test above, which starts from nothing. This
      // is the shape that regressed: a fresh row's own field getting touched, alongside an
      // already-populated one, failed to bubble up to the root banner.
      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'افزودن جز')
        ?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onComponentNameChange(1, 'جز جدید');
      await fixture.whenStable();

      const submittable = dialog as unknown as Submittable;
      await submittable.onSubmit();
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      const alert = root.querySelector('[role="alert"]');
      expect(alert?.textContent).toContain('هر جز باید حداقل یک مواد اولیه داشته باشد.');
    });
  });

  describe("the System Admin's correction of a product in use (issue #110)", () => {
    const product = {
      id: 'product-1',
      name: 'کابل NYY',
      naming: 'path' as const,
      code: '7',
      folderId: null,
      fullName: 'کابل NYY',
      fullCode: '7',
      components: [
        {
          id: 'component-1',
          name: 'پیچ شش‌گوش',
          materials: [{ id: 'material-1', name: 'میلگرد فولادی' }],
        },
      ],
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
        code: '7',
        components: product.components,
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('still refuses, without asking, an edit that removes from the composition', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin(true);
      const [row] = componentRows(root);
      buttonWithText(row, 'افزودن مواد اولیه')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      (fixture.componentInstance as unknown as Selectable).onMaterialNameChange(0, 1, 'روکش رنگ');
      await fixture.whenStable();
      buttonWithText(materialRows(row)[0], 'حذف مواد اولیه')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(askedToConfirm(open)).toBe(false);
      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'امکان ویرایش این اطلاعات وجود ندارد',
      );
    });
  });

  describe("the System Admin's correction of a product's composition in use (issue #136)", () => {
    const product = {
      id: 'product-1',
      name: 'کابل NYY',
      naming: 'path' as const,
      code: '7',
      folderId: null,
      fullName: 'کابل NYY',
      fullCode: '7',
      components: [
        {
          id: 'component-1',
          name: 'جز یک',
          materials: [{ id: 'material-1', name: 'مواد یک' }],
        },
      ],
    };
    const PATCH = { method: 'PATCH', url: '/api/products/product-1' };
    const STANDARD_BOMS = { method: 'GET', url: '/api/standard-boms' };
    const IN_USE = recordHasDependentsBody(
      [{ kind: 'standard-bom', count: 2, names: ['MI-100', 'MI-200'] }],
      'Product',
    );
    const OF_THE_PRODUCT = [
      { id: 'mi-100', miCode: 'MI-100', productId: 'product-1', components: [] },
      { id: 'other', miCode: 'MI-900', productId: 'product-2', components: [] },
      { id: 'mi-200', miCode: 'MI-200', productId: 'product-1', components: [] },
    ];
    const WEIGHTS = [
      { standardBomId: 'mi-100', weight: 20 },
      { standardBomId: 'mi-200', weight: 25 },
    ];

    /** The answers the stacked dialogs give: the weights dialog's (`undefined` = «انصراف»), then
     * the correction confirmation's. Returns the `MatDialog.open` spy. */
    async function editAsSystemAdmin(answers: { weights?: unknown; confirm: boolean }) {
      localStorage.clear();
      const context = setUp({ mode: 'edit', product });
      const dialog = TestBed.inject(MatDialog);
      const open = vi.spyOn(dialog, 'open').mockImplementation(((component: unknown) => ({
        afterClosed: () =>
          of(component === StandardWeightsDialog ? answers.weights : answers.confirm),
      })) as unknown as typeof dialog.open);
      await signInAs(Role.system_admin, context.httpMock);
      await context.fixture.whenStable();
      return { ...context, open };
    }

    type OpenSpy = Awaited<ReturnType<typeof editAsSystemAdmin>>['open'];
    const openedWith = (open: OpenSpy, component: unknown) =>
      open.mock.calls.find(([opened]) => opened === component)?.[1] as
        { data?: unknown } | undefined;

    async function addMaterial(
      fixture: { whenStable(): Promise<unknown>; componentInstance: unknown },
      root: HTMLElement,
    ) {
      buttonWithText(componentRows(root)[0], 'افزودن مواد اولیه')?.dispatchEvent(
        new Event('click'),
      );
      await fixture.whenStable();
      (fixture.componentInstance as Selectable).onMaterialNameChange(0, 1, 'مواد دو');
      await fixture.whenStable();
    }

    it('sends a changed material picker as a replacement and re-sends it once confirmed', async () => {
      const { fixture, close, httpMock, open } = await editAsSystemAdmin({ confirm: true });
      (fixture.componentInstance as unknown as Selectable).onMaterialNameChange(0, 0, 'مواد دو');
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const first = httpMock.expectOne(PATCH);
      expect(first.request.body.components).toEqual([
        {
          id: 'component-1',
          name: 'جز یک',
          materials: [{ replacesId: 'material-1', name: 'مواد دو' }],
        },
      ]);
      first.flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        ...first.request.body,
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(openedWith(open, StandardWeightsDialog)).toBeUndefined();
      expect(openedWith(open, CorrectionConfirmationDialog)).toBeDefined();
      expect(close).toHaveBeenCalledWith(true);
    });

    it('asks the standard weights of an added material on every standard BOM of the product, then re-sends them', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin({
        weights: [WEIGHTS],
        confirm: true,
      });
      await addMaterial(fixture, root);

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const first = httpMock.expectOne(PATCH);
      expect(first.request.body.components[0].materials).toEqual([
        { id: 'material-1', name: 'مواد یک' },
        { name: 'مواد دو' },
      ]);
      first.flush(IN_USE, CONFLICT);
      (await vi.waitFor(() => httpMock.expectOne(STANDARD_BOMS))).flush(OF_THE_PRODUCT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        name: 'کابل NYY',
        naming: 'path',
        code: '7',
        components: [
          {
            id: 'component-1',
            name: 'جز یک',
            materials: [
              { id: 'material-1', name: 'مواد یک' },
              { name: 'مواد دو', standardWeights: WEIGHTS },
            ],
          },
        ],
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(openedWith(open, StandardWeightsDialog)?.data).toEqual({
        standardBoms: [
          { id: 'mi-100', miCode: 'MI-100' },
          { id: 'mi-200', miCode: 'MI-200' },
        ],
        materials: [{ componentName: 'جز یک', materialName: 'مواد دو' }],
      });
      const order = open.mock.calls.map(([component]) => component);
      expect(order).toEqual([StandardWeightsDialog, CorrectionConfirmationDialog]);
      expect(close).toHaveBeenCalledWith(true);
    });

    it.each([
      ['the standard weights', { weights: undefined, confirm: true }],
      ['the confirmation', { weights: [WEIGHTS], confirm: false }],
    ])(
      'sends nothing more and stays open, with no message, when %s is declined',
      async (_, answers) => {
        const { fixture, root, close, httpMock, open } = await editAsSystemAdmin(answers);
        await addMaterial(fixture, root);

        const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
        httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
        (await vi.waitFor(() => httpMock.expectOne(STANDARD_BOMS))).flush(OF_THE_PRODUCT);
        await submitted;
        await fixture.whenStable();

        httpMock.expectNone(PATCH);
        expect(askedToConfirm(open)).toBe(answers.weights !== undefined);
        expect(close).not.toHaveBeenCalled();
        expect(root.querySelector('[role="alert"]')).toBeNull();
      },
    );

    it('shows a refusal of the corrected edit at the form root', async () => {
      const { fixture, root, close, httpMock } = await editAsSystemAdmin({
        weights: [WEIGHTS],
        confirm: true,
      });
      await addMaterial(fixture, root);

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      (await vi.waitFor(() => httpMock.expectOne(STANDARD_BOMS))).flush(OF_THE_PRODUCT);
      (await vi.waitFor(() => httpMock.expectOne(PATCH))).flush(
        {
          type: PROBLEM.standardWeightRequired,
          missing: [{ miCode: 'MI-200', componentName: 'جز یک', materialName: 'مواد دو' }],
        },
        { status: 400, statusText: 'Bad Request' },
      );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain('«MI-200»');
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

    async function composeOneComponent(
      fixture: { componentInstance: unknown; whenStable(): Promise<unknown> },
      root: HTMLElement,
    ) {
      buttonWithText(root, 'افزودن جز')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      buttonWithText(componentRows(root)[0], 'افزودن مواد اولیه')?.dispatchEvent(
        new Event('click'),
      );
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable;
      dialog.onComponentNameChange(0, 'پیچ شش‌گوش');
      dialog.onMaterialNameChange(0, 0, 'میلگرد فولادی');
      await fixture.whenStable();
    }

    const manualProduct = {
      id: 'product-9',
      name: 'کابل شبکه ویژه',
      naming: 'manual' as const,
      code: '7',
      folderId: 'f2',
      fullName: 'کابل شبکه ویژه',
      fullCode: '02/003/7',
      components: [
        {
          id: 'component-1',
          name: 'پیچ شش‌گوش',
          materials: [{ id: 'material-1', name: 'میلگرد فولادی' }],
        },
      ],
    };

    it('offers «بر اساس مسیر» and «دستی» under «نحوه نام‌گذاری», path naming chosen', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(namingGroup(root)).toBeDefined();
      expect(namingRadio(root, 'بر اساس مسیر')?.checked).toBe(true);
      expect(namingRadio(root, 'دستی')?.checked).toBe(false);
      expect(findByLabel(root, 'عبارت تکمیلی')).not.toBeNull();
      expect(findByLabel(root, 'اسم محصول')).toBeNull();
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
      const { fixture, root, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد'), '7');
      await composeOneComponent(fixture, root);

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: '',
        naming: 'path',
        code: '7',
        folderId: 'f2',
        components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('refuses, before sending anything, a product at the root with no closing phrase', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد'), '7');
      await composeOneComponent(fixture, root);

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
      setValue(findByLabel(root, 'کد'), '7');
      await composeOneComponent(fixture, root);
      expect(squeeze(preview(root)?.textContent)).toBe('کابل شبکه ویژه');

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'کابل شبکه ویژه',
        naming: 'manual',
        code: '7',
        folderId: 'f2',
        components: [{ name: 'پیچ شش‌گوش', materials: [{ name: 'میلگرد فولادی' }] }],
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('refuses an empty manual name before sending anything', async () => {
      const { fixture, root } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      await chooseNaming(fixture, root, 'دستی');
      setValue(findByLabel(root, 'نام کامل'), '');
      setValue(findByLabel(root, 'کد'), '7');
      await composeOneComponent(fixture, root);

      await (fixture.componentInstance as unknown as Submittable).onSubmit();
      await fixture.whenStable();

      expect(root.textContent).toContain('نام کامل را وارد کنید.');
    });

    it("shows the API's refusal of an empty full name under the field", async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', folderId: 'f2' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد'), '7');
      await composeOneComponent(fixture, root);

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
        code: '7',
        components: manualProduct.components,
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
        code: '7',
        components: manualProduct.components,
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });
  });

  describe('component order (issue #122)', () => {
    const product = {
      id: 'product-1',
      name: 'کابل NYY',
      naming: 'path' as const,
      code: '7',
      folderId: null,
      fullName: 'کابل NYY',
      fullCode: '7',
      components: [
        { id: 'component-1', name: 'جز یک', materials: [{ id: 'material-1', name: 'مواد یک' }] },
        { id: 'component-2', name: 'جز دو', materials: [{ id: 'material-2', name: 'مواد دو' }] },
        {
          id: 'component-3',
          name: 'پیچ شش‌گوش',
          materials: [
            { id: 'material-3', name: 'میلگرد فولادی' },
            { id: 'material-4', name: 'روکش رنگ' },
          ],
        },
      ],
    };
    const PATCH = { method: 'PATCH', url: '/api/products/product-1' };
    const IN_USE = recordHasDependentsBody(
      [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
      'Product',
    );

    it("names each row's move buttons by its component, the first up and the last down disabled", async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      expect(buttonNamed(root, 'انتقال جز یک به بالا')?.disabled).toBe(true);
      expect(buttonNamed(root, 'انتقال جز یک به پایین')?.disabled).toBe(false);
      expect(buttonNamed(root, 'انتقال جز دو به بالا')?.disabled).toBe(false);
      expect(buttonNamed(root, 'انتقال جز دو به پایین')?.disabled).toBe(false);
      expect(buttonNamed(root, 'انتقال پیچ شش‌گوش به بالا')?.disabled).toBe(false);
      expect(buttonNamed(root, 'انتقال پیچ شش‌گوش به پایین')?.disabled).toBe(true);
    });

    it('names a row with no component chosen yet by its position', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      buttonWithText(root, 'افزودن جز')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(buttonNamed(root, 'انتقال جز ۴ به بالا')?.disabled).toBe(false);
      expect(buttonNamed(root, 'انتقال جز ۴ به پایین')?.disabled).toBe(true);
    });

    it('moves a component down together with its materials', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      buttonNamed(root, 'انتقال جز یک به پایین')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(componentNamesOnScreen(root)).toEqual(['جز دو', 'جز یک', 'پیچ شش‌گوش']);
      const movedRow = componentRows(root)[1];
      expect(findByLabel(materialRows(movedRow)[0], 'اسم مواد اولیه')?.value).toBe('مواد یک');
      expect(buttonNamed(root, 'انتقال جز دو به بالا')?.disabled).toBe(true);
    });

    it('moves a component up together with its materials', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      buttonNamed(root, 'انتقال پیچ شش‌گوش به بالا')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(componentNamesOnScreen(root)).toEqual(['جز یک', 'پیچ شش‌گوش', 'جز دو']);
      expect(materialRows(componentRows(root)[1])).toHaveLength(2);
    });

    it('keeps focus on the moved component, on its other button once it reaches an end', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      document.body.appendChild(root);
      await fixture.whenStable();

      buttonNamed(root, 'انتقال جز دو به بالا')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(document.activeElement?.getAttribute('aria-label')).toBe('انتقال جز دو به پایین');
      root.remove();
    });

    it('keeps focus on the same button while the moved component can go further', async () => {
      const { fixture, root } = setUp({ mode: 'edit', product });
      document.body.appendChild(root);
      await fixture.whenStable();

      buttonNamed(root, 'انتقال جز یک به پایین')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      expect(document.activeElement?.getAttribute('aria-label')).toBe('انتقال جز یک به پایین');
      root.remove();
    });

    it('registers the components in the order on screen', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();
      const dialog = fixture.componentInstance as unknown as Selectable & Submittable;
      for (const [index, [component, material]] of [
        ['جز یک', 'مواد یک'],
        ['جز دو', 'مواد دو'],
      ].entries()) {
        buttonWithText(root, 'افزودن جز')?.dispatchEvent(new Event('click'));
        await fixture.whenStable();
        buttonWithText(componentRows(root)[index], 'افزودن مواد اولیه')?.dispatchEvent(
          new Event('click'),
        );
        await fixture.whenStable();
        dialog.onComponentNameChange(index, component);
        dialog.onMaterialNameChange(index, 0, material);
      }
      setValue(findByLabel(root, 'عبارت تکمیلی'), 'کابل تازه');
      setValue(findByLabel(root, 'کد'), '7');
      await fixture.whenStable();

      buttonNamed(root, 'انتقال جز دو به بالا')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const submitted = dialog.onSubmit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        name: 'کابل تازه',
        naming: 'path',
        code: '7',
        folderId: null,
        components: [
          { name: 'جز دو', materials: [{ name: 'مواد دو' }] },
          { name: 'جز یک', materials: [{ name: 'مواد یک' }] },
        ],
      });
      request.flush({ id: '1' }, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }));
    });

    it('sends an edit with the components in the order on screen, each keeping its own ids', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      await fixture.whenStable();

      buttonNamed(root, 'انتقال پیچ شش‌گوش به بالا')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();
      buttonNamed(root, 'انتقال پیچ شش‌گوش به بالا')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      const request = httpMock.expectOne(PATCH);
      expect(request.request.body).toEqual({
        name: 'کابل NYY',
        naming: 'path',
        code: '7',
        components: [product.components[2], product.components[0], product.components[1]],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it("lets the System Admin correct a product in use's name while reordering it", async () => {
      localStorage.clear();
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', product });
      const open = answerCorrectionConfirmation(true);
      await signInAs(Role.system_admin, httpMock);
      await fixture.whenStable();

      setValue(findByLabel(root, 'عبارت تکمیلی'), 'کابل NYY-J');
      buttonNamed(root, 'انتقال جز یک به پایین')?.dispatchEvent(new Event('click'));
      await fixture.whenStable();

      const submitted = (fixture.componentInstance as unknown as Submittable).onSubmit();
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        name: 'کابل NYY-J',
        naming: 'path',
        code: '7',
        components: [product.components[1], product.components[0], product.components[2]],
        applyToRelatedRecords: true,
      });
      corrected.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });
  });
});
