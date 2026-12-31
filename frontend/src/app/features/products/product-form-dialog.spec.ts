import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatRadioButtonHarness } from '@angular/material/radio/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { PROBLEM } from '../../core/http/problem-details';
import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { AppProductFamily } from '../../core/products/product-families-gateway';
import {
  aProduct,
  NETWORK,
  NETWORK_PRODUCT,
} from '../../core/products/testing/classification-fixtures';
import {
  answerCorrectionConfirmation,
  askedToConfirm,
} from '../../ui/correction-confirmation/testing/answer-correction-confirmation';
import { ProductFormDialog, ProductFormDialogData } from './product-form-dialog';

interface Submittable {
  onSubmit(): Promise<unknown>;
}

const NO_CONTENT = { status: 204, statusText: 'No Content' } as const;

const SWITCH = { method: 'GET', url: '/api/temporary-product-registration' };
const FAILED = { status: 500, statusText: 'Server Error' } as const;

const CLASSIFIED = 'بر اساس خانواده و ویژگی‌ها';
const TEMPORARY = 'محصول موقت (بدون طبقه‌بندی)';

const STARRED = aProduct({
  id: 'p9',
  name: 'کابل NYY *',
  naming: 'manual',
  code: 'TMP-1',
  fullName: 'کابل NYY *',
  fullCode: 'TMP-1',
  familyId: null,
  familyName: null,
  attributes: [],
});

const COAX: AppProductFamily = {
  ...NETWORK,
  id: 'coax',
  name: 'کابل کواکسیال',
  productCount: 0,
  attributes: [{ id: 'brand', name: 'مارک' }],
  nameOrder: ['brand'],
  allowedValues: NETWORK.allowedValues.filter(({ attributeId }) => attributeId === 'brand'),
};

function setValue(element: Element | null, value: string): void {
  const input = element as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function textbox(root: HTMLElement, label: string): HTMLInputElement | null {
  const match = Array.from(root.querySelectorAll('label')).find(
    (element) => element.textContent?.replace('*', '').trim() === label,
  );
  const id = match?.getAttribute('for');
  return id ? root.querySelector<HTMLInputElement>(`input#${id}`) : null;
}

const outputNamed = (root: HTMLElement, label: string): HTMLOutputElement | undefined =>
  Array.from(root.querySelectorAll('output')).find(
    ({ id }) => root.querySelector(`label[for="${id}"]`)?.textContent?.trim() === label,
  );

const preview = (root: HTMLElement): string | undefined =>
  outputNamed(root, 'نام کامل')?.textContent?.trim();

const path = (root: HTMLElement): string | undefined =>
  outputNamed(root, 'مسیر در درخت')?.textContent?.trim();

/** What is said under an attribute about the value it lost, and whether its select is told so. */
async function droppedMessage(
  loader: HarnessLoader,
  root: HTMLElement,
  label: string,
): Promise<string | undefined> {
  const describedBy = await (
    await (await selectNamed(loader, label)).host()
  ).getAttribute('aria-describedby');
  const ids = (describedBy ?? '').split(' ');
  return Array.from(root.querySelectorAll('.choice__dropped'))
    .find(({ id }) => ids.includes(id))
    ?.textContent?.trim();
}

const alertText = (root: HTMLElement): string | null | undefined =>
  root.querySelector('[role="alert"]')?.textContent;

async function setUp(
  data: ProductFormDialogData,
  /** `null`: they could not be read. */
  families: AppProductFamily[] | null = [NETWORK, COAX],
  role: Role = Role.management,
  /** Whether temporary product registration is on (issue #152); `null`: the read fails. */
  temporaryOn: boolean | null = false,
) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const httpMock = TestBed.inject(HttpTestingController);
  await signInAs(role, httpMock);
  const fixture = TestBed.createComponent(ProductFormDialog);
  TestBed.inject(ApplicationRef).tick();
  httpMock
    .match('/api/product-families')
    .forEach((request) =>
      families === null ? request.flush(null, FAILED) : request.flush(families),
    );
  if (data.mode === 'create') {
    const read = httpMock.expectOne(SWITCH);
    if (temporaryOn === null) {
      read.flush(null, FAILED);
    } else {
      read.flush({ enabled: temporaryOn });
    }
  }
  await fixture.whenStable();
  const loader = TestbedHarnessEnvironment.loader(fixture);
  return {
    fixture,
    close,
    httpMock,
    loader,
    root: fixture.nativeElement as HTMLElement,
    submit: () => (fixture.componentInstance as unknown as Submittable).onSubmit(),
  };
}

async function selectNamed(loader: HarnessLoader, label: string): Promise<MatSelectHarness> {
  const field = await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }));
  return (await field.getControl(MatSelectHarness))!;
}

async function choose(loader: HarnessLoader, label: string, option: string): Promise<void> {
  await (await selectNamed(loader, label)).clickOptions({ text: option });
}

async function optionsOf(loader: HarnessLoader, label: string): Promise<string[]> {
  const select = await selectNamed(loader, label);
  await select.open();
  const texts = await Promise.all((await select.getOptions()).map((option) => option.getText()));
  await select.close();
  return texts;
}

const radioLabels = async (loader: HarnessLoader): Promise<(string | null)[]> =>
  Promise.all(
    (await loader.getAllHarnesses(MatRadioButtonHarness)).map((radio) => radio.getLabelText()),
  );

async function chooseWay(loader: HarnessLoader, label: string): Promise<void> {
  await (await loader.getHarness(MatRadioButtonHarness.with({ label }))).check();
}

const hint = (root: HTMLElement): string | undefined =>
  root.querySelector('mat-hint')?.textContent?.trim();

/** The create form while the switch is on, with the temporary way chosen. */
async function setUpTemporary(
  data: ProductFormDialogData = { mode: 'create' },
  families?: AppProductFamily[] | null,
) {
  const rendered = await setUp(data, families, Role.management, true);
  await chooseWay(rendered.loader, TEMPORARY);
  return rendered;
}

async function chooseNaming(loader: HarnessLoader, label: string): Promise<void> {
  await (await loader.getHarness(MatRadioButtonHarness.with({ label }))).check();
}

async function chooseEverything(loader: HarnessLoader): Promise<void> {
  await choose(loader, 'خانواده محصول', 'کابل شبکه');
  await choose(loader, 'جنس هادی', 'مس');
  await choose(loader, 'مقطع هادی', '0.52');
  await choose(loader, 'نوع کابل', 'ساده');
  await choose(loader, 'مارک', 'Legrand');
}

const CHOSEN = [
  { attributeId: 'conductor', valueId: 'cu' },
  { attributeId: 'section', valueId: 's52' },
  { attributeId: 'type', valueId: 'simple' },
  { attributeId: 'brand', valueId: 'legrand' },
];

/** The refusal of a change to a product an MI references. */
const IN_USE = recordHasDependentsBody(
  [{ kind: 'manufacturing-instruction', count: 1, names: ['MI-100'] }],
  'Product',
);

describe('ProductFormDialog', () => {
  beforeEach(() => localStorage.clear());

  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('registering a product', () => {
    it('asks for a family first, and for its attributes in tree order once chosen', async () => {
      const { loader, root } = await setUp({ mode: 'create' });

      expect(root.querySelector('h2')?.textContent?.trim()).toBe('افزودن محصول');
      expect(await loader.getAllHarnesses(MatSelectHarness)).toHaveLength(1);

      await choose(loader, 'خانواده محصول', 'کابل شبکه');

      const fields = await loader.getAllHarnesses(MatFormFieldHarness);
      expect(await Promise.all(fields.map((field) => field.getLabel()))).toEqual([
        'خانواده محصول',
        'جنس هادی',
        'مقطع هادی',
        'نوع کابل',
        'مارک',
      ]);
    });

    it('offers only what the earlier choices allow, each after the one before it', async () => {
      const { loader } = await setUp({ mode: 'create' });
      await choose(loader, 'خانواده محصول', 'کابل شبکه');

      expect(await (await selectNamed(loader, 'مقطع هادی')).isDisabled()).toBe(true);
      await choose(loader, 'جنس هادی', 'CCA');

      expect(await (await selectNamed(loader, 'مقطع هادی')).isDisabled()).toBe(false);
      expect(await optionsOf(loader, 'مقطع هادی')).toEqual(['0.52', '0.60']);
      expect(await (await selectNamed(loader, 'نوع کابل')).isDisabled()).toBe(true);
    });

    it('clears the later choices an earlier change no longer allows', async () => {
      const { loader } = await setUp({ mode: 'create' });
      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');
      await choose(loader, 'مقطع هادی', '0.45');
      await choose(loader, 'نوع کابل', 'ساده');

      await choose(loader, 'جنس هادی', 'CCA');

      expect(await (await selectNamed(loader, 'مقطع هادی')).isEmpty()).toBe(true);
      expect(await (await selectNamed(loader, 'نوع کابل')).isEmpty()).toBe(true);
    });

    it('keeps the later choices an earlier change still allows', async () => {
      const { loader } = await setUp({ mode: 'create' });
      await chooseEverything(loader);

      await choose(loader, 'جنس هادی', 'CCA');

      expect(await (await selectNamed(loader, 'مقطع هادی')).getValueText()).toBe('0.52');
      expect(await (await selectNamed(loader, 'مارک')).getValueText()).toBe('Legrand');
    });

    it('keeps the labels of the empty selects off their centre', async () => {
      const { loader } = await setUp({ mode: 'create' });
      const floats = async (label: string) =>
        (
          await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }))
        ).isLabelFloating();

      expect(await floats('خانواده محصول')).toBe(true);
      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      expect(await floats('جنس هادی')).toBe(true);
      expect(await floats('مارک')).toBe(true);
    });

    it('previews the automatic name, and has no name box for it', async () => {
      const { loader, root } = await setUp({ mode: 'create' });
      await chooseEverything(loader);

      expect(preview(root)).toBe('کابل شبکه مس 0.52 Legrand');
      expect(textbox(root, 'نام کامل')).toBeNull();
      expect(root.textContent).toContain('کد و جای محصول در درخت را سیستم هنگام ثبت تعیین می‌کند.');
    });

    it('registers the family and its values without a name, and closes with the product', async () => {
      const { loader, close, httpMock, submit } = await setUp({ mode: 'create' });
      await chooseEverything(loader);

      const submitted = submit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        familyId: 'network',
        values: CHOSEN,
        naming: 'automatic',
      });
      request.flush(NETWORK_PRODUCT, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(NETWORK_PRODUCT);
    });

    it('registers a manual name as typed, starting from the automatic one', async () => {
      const { fixture, loader, root, httpMock, submit } = await setUp({ mode: 'create' });
      await chooseEverything(loader);
      await chooseNaming(loader, 'دستی');

      expect(textbox(root, 'نام کامل')?.value).toBe('کابل شبکه مس 0.52 Legrand');
      expect(outputNamed(root, 'نام کامل')).toBeUndefined();
      setValue(textbox(root, 'نام کامل'), 'کابل لگراند ویژه');
      await fixture.whenStable();

      const submitted = submit();
      const request = httpMock.expectOne({ method: 'POST', url: '/api/products' });
      expect(request.request.body).toEqual({
        familyId: 'network',
        values: CHOSEN,
        naming: 'manual',
        name: 'کابل لگراند ویژه',
      });
      request.flush(NETWORK_PRODUCT, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('replaces the automatic name a manual one started from when a value changes', async () => {
      const { fixture, loader, root } = await setUp({ mode: 'create' });
      await chooseEverything(loader);
      await chooseNaming(loader, 'دستی');

      await choose(loader, 'مقطع هادی', '0.45');
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل شبکه مس 0.45 Legrand');

      await chooseNaming(loader, 'خودکار');
      await choose(loader, 'مقطع هادی', '0.52');
      await chooseNaming(loader, 'دستی');
      await fixture.whenStable();
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل شبکه مس 0.52 Legrand');
    });

    it('keeps a manual name that was typed, whatever changes after', async () => {
      const { fixture, loader, root } = await setUp({ mode: 'create' });
      await chooseEverything(loader);
      await chooseNaming(loader, 'دستی');
      setValue(textbox(root, 'نام کامل'), 'کابل لگراند ویژه');
      await fixture.whenStable();

      await choose(loader, 'مقطع هادی', '0.45');
      await chooseNaming(loader, 'خودکار');
      await chooseNaming(loader, 'دستی');

      expect(textbox(root, 'نام کامل')?.value).toBe('کابل لگراند ویژه');
    });

    it('sends the product again after a failure, with nothing edited', async () => {
      const { loader, close, httpMock, submit } = await setUp({ mode: 'create' });
      await chooseEverything(loader);
      const url = { method: 'POST', url: '/api/products' };

      const failed = submit();
      httpMock.expectOne(url).error(new ProgressEvent('error'));
      await failed;
      const retried = submit();
      httpMock.expectOne(url).flush(NETWORK_PRODUCT, { status: 201, statusText: 'Created' });
      await retried;

      expect(close).toHaveBeenCalledTimes(1);
    });

    it('says a chosen value is gone, and reads the families again', async () => {
      const { fixture, loader, root, httpMock, submit } = await setUp({ mode: 'create' });
      await chooseEverything(loader);

      const submitted = submit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/products' })
        .flush({ type: PROBLEM.entityNotFound }, { status: 404, statusText: 'Not Found' });
      await new Promise((resolve) => setTimeout(resolve, 0));
      httpMock.expectOne({ method: 'GET', url: '/api/product-families' }).flush(
        [NETWORK, COAX].map((family) => ({
          ...family,
          allowedValues: family.allowedValues.filter(({ attributeId }) => attributeId !== 'brand'),
        })),
      );
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain('یکی از مقادیر انتخاب شده دیگر وجود ندارد.');
      expect(await (await selectNamed(loader, 'مارک')).isEmpty()).toBe(true);
      expect(await (await selectNamed(loader, 'نوع کابل')).getValueText()).toBe('ساده');
      // No family knows the value any more, so its name is the one read before.
      expect(await droppedMessage(loader, root, 'مارک')).toBe(
        'مقدار «Legrand» در این شاخه مجاز نیست و برداشته شد.',
      );
    });

    it('asks for the family, the next attribute and a manual name before sending anything', async () => {
      const { fixture, loader, root, submit } = await setUp({ mode: 'create' });

      await submit();
      await fixture.whenStable();
      expect(root.textContent).toContain('خانواده محصول را انتخاب کنید.');

      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');
      await submit();
      await fixture.whenStable();
      expect(root.textContent).toContain('مقدار «مقطع هادی» را انتخاب کنید.');

      await chooseNaming(loader, 'دستی');
      setValue(textbox(root, 'نام کامل'), '');
      await submit();
      await fixture.whenStable();
      expect(root.textContent).toContain('نام کامل را وارد کنید.');
    });

    it('says an attribute the branch allows no value for', async () => {
      const { loader, root } = await setUp({ mode: 'create' }, [
        {
          ...NETWORK,
          allowedValues: NETWORK.allowedValues.filter(
            ({ attributeId }) => attributeId !== 'section',
          ),
        },
      ]);
      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');

      expect(root.textContent).toContain('برای این انتخاب‌ها هنوز مقدار مجازی تعریف نشده است.');
    });

    it("shows a refusal in the form's alert and keeps every choice", async () => {
      const { fixture, loader, root, close, httpMock, submit } = await setUp({ mode: 'create' });
      await chooseEverything(loader);

      const submitted = submit();
      httpMock
        .expectOne({ method: 'POST', url: '/api/products' })
        .flush(
          { type: PROBLEM.productFullNameTaken, fullName: 'کابل شبکه مس 0.52 Legrand' },
          CONFLICT,
        );
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain('«کابل شبکه مس 0.52 Legrand» قبلاً برای محصول دیگری');
      expect(await (await selectNamed(loader, 'مارک')).getValueText()).toBe('Legrand');
      expect(close).not.toHaveBeenCalled();
    });

    it('says when no family is defined yet', async () => {
      const { root } = await setUp({ mode: 'create' }, []);

      expect(root.textContent).toContain('هنوز خانواده محصولی تعریف نشده است.');
      expect(root.querySelector('[role="alert"]')).toBeNull();
    });

    it('says why nothing was saved when no family is defined', async () => {
      const { fixture, root, submit } = await setUp({ mode: 'create' }, []);

      await submit();
      await fixture.whenStable();

      expect(alertText(root)).toContain('هنوز خانواده محصولی تعریف نشده است.');
    });

    it('offers to read the families again when they could not be', async () => {
      const close = vi.fn();
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: MatDialogRef, useValue: { close } },
          { provide: MAT_DIALOG_DATA, useValue: { mode: 'create' } },
        ],
      });
      const fixture = TestBed.createComponent(ProductFormDialog);
      const httpMock = TestBed.inject(HttpTestingController);
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(SWITCH).flush({ enabled: false });
      httpMock
        .expectOne('/api/product-families')
        .flush(null, { status: 500, statusText: 'Server Error' });
      await fixture.whenStable();
      const root = fixture.nativeElement as HTMLElement;

      expect(alertText(root)).toContain('خانواده‌های محصول بارگذاری نشد.');
      root.querySelector<HTMLButtonElement>('app-error-banner button')?.click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne('/api/product-families').flush([NETWORK]);
      await fixture.whenStable();

      expect(root.querySelector('[role="alert"]')).toBeNull();
    });
  });

  describe('opened inside a branch of the tree (issue #151)', () => {
    it('starts with the family and the values of the branch, the rest to choose', async () => {
      const { loader, root } = await setUp({
        mode: 'create',
        branch: { familyId: 'network', attributes: NETWORK_PRODUCT.attributes.slice(0, 1) },
      });

      expect(await (await selectNamed(loader, 'خانواده محصول')).getValueText()).toBe('کابل شبکه');
      expect(await (await selectNamed(loader, 'جنس هادی')).getValueText()).toBe('مس');
      expect(await (await selectNamed(loader, 'مقطع هادی')).isDisabled()).toBe(false);
      expect(path(root)).toBe('کابل شبکه › مس › … › … › …');
    });
  });

  describe('where the product will be filed (issue #151)', () => {
    it('shows the family and the chosen values, «…» for one not chosen yet', async () => {
      const { loader, root } = await setUp({ mode: 'create' });
      expect(path(root)).toBe('');

      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');
      await choose(loader, 'مقطع هادی', '0.52');

      expect(path(root)).toBe('کابل شبکه › مس › 0.52 › … › …');
    });

    it('shows it for a manually named and for an edited product too', async () => {
      const { root } = await setUp({
        mode: 'edit',
        product: { ...NETWORK_PRODUCT, naming: 'manual', name: 'نام دستی' },
      });

      expect(path(root)).toBe('کابل شبکه › مس › 0.52 › ساده › Legrand');
    });
  });

  describe('a value the new branch no longer allows (issue #151)', () => {
    it('names it under its attribute, and each later one that went with it', async () => {
      const { loader, root } = await setUp({ mode: 'create' });
      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');
      await choose(loader, 'مقطع هادی', '0.45');
      await choose(loader, 'نوع کابل', 'ساده');
      expect(root.querySelector('.choice__dropped')?.textContent?.trim()).toBe('');

      await choose(loader, 'جنس هادی', 'CCA');

      expect(await droppedMessage(loader, root, 'مقطع هادی')).toBe(
        'مقدار «0.45» در این شاخه مجاز نیست و برداشته شد.',
      );
      expect(await droppedMessage(loader, root, 'نوع کابل')).toBe(
        'مقدار «ساده» هم برداشته شد، چون به انتخاب‌های پیش از آن بستگی دارد.',
      );
    });

    it('stops saying so once the attribute has a value again', async () => {
      const { loader, root } = await setUp({ mode: 'create' });
      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');
      await choose(loader, 'مقطع هادی', '0.45');
      await choose(loader, 'جنس هادی', 'CCA');

      await choose(loader, 'مقطع هادی', '0.60');

      expect(root.textContent).not.toContain('مجاز نیست');
    });

    it('stops saying so once the branch allows the value again', async () => {
      const { loader, root } = await setUp({ mode: 'create' });
      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await choose(loader, 'جنس هادی', 'مس');
      await choose(loader, 'مقطع هادی', '0.45');
      await choose(loader, 'جنس هادی', 'CCA');

      await choose(loader, 'جنس هادی', 'مس');

      expect(await droppedMessage(loader, root, 'مقطع هادی')).toBe('');
    });

    it('names a value of the source a similar product can’t have', async () => {
      const { loader, root } = await setUp({
        mode: 'create',
        source: {
          ...NETWORK_PRODUCT,
          attributes: NETWORK_PRODUCT.attributes.map((attribute) =>
            attribute.attributeId === 'section'
              ? { ...attribute, valueId: 'gone', valueName: '0.70' }
              : attribute,
          ),
        },
      });

      expect(await droppedMessage(loader, root, 'مقطع هادی')).toContain('«0.70»');
    });
  });

  describe('a similar product (issue #133)', () => {
    it('opens the create form with the family, values and naming of the source', async () => {
      const { loader, root } = await setUp({ mode: 'create', source: NETWORK_PRODUCT });

      expect(root.querySelector('h2')?.textContent?.trim()).toBe('افزودن محصول');
      expect(await (await selectNamed(loader, 'خانواده محصول')).getValueText()).toBe('کابل شبکه');
      expect(await (await selectNamed(loader, 'مقطع هادی')).getValueText()).toBe('0.52');
      expect(preview(root)).toBe('کابل شبکه مس 0.52 Legrand');
      expect(textbox(root, 'کد')).toBeNull();
    });

    it('holds the name of a manually named source', async () => {
      const { root } = await setUp({
        mode: 'create',
        source: { ...NETWORK_PRODUCT, naming: 'manual', name: 'کابل لگراند ویژه' },
      });

      expect(textbox(root, 'نام کامل')?.value).toBe('کابل لگراند ویژه');
    });

    it('drops a value of the source its family allows no more', async () => {
      const { loader } = await setUp({ mode: 'create', source: NETWORK_PRODUCT }, [
        {
          ...NETWORK,
          allowedValues: NETWORK.allowedValues.filter(
            ({ attributeId, branch }) => attributeId !== 'section' || branch?.[0] !== 'cu',
          ),
        },
      ]);

      expect(await (await selectNamed(loader, 'جنس هادی')).getValueText()).toBe('مس');
      expect(await (await selectNamed(loader, 'مارک')).isEmpty()).toBe(true);
    });

    it('asks for a family when the source is unclassified', async () => {
      const { loader, root } = await setUp({ mode: 'create', source: aProduct() });

      expect(await (await selectNamed(loader, 'خانواده محصول')).isEmpty()).toBe(true);
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل NYY *');
    });
  });

  // Issue #152: while the System Admin has temporary product registration on.
  describe('registering a temporary product (issue #152)', () => {
    const url = { method: 'POST', url: '/api/temporary-products' };

    it('asks for no way while temporary registration is off', async () => {
      const { loader } = await setUp({ mode: 'create' });

      expect(await radioLabels(loader)).toEqual(['خودکار', 'دستی']);
    });

    it('asks for the way first while it is on, the classified one chosen', async () => {
      const { loader, root } = await setUp({ mode: 'create' }, undefined, undefined, true);

      expect(await radioLabels(loader)).toEqual([CLASSIFIED, TEMPORARY, 'خودکار', 'دستی']);
      const group = root.querySelector('mat-radio-group');
      expect(
        root.querySelector(`#${group?.getAttribute('aria-labelledby')}`)?.textContent?.trim(),
      ).toBe('روش ثبت');
      const classified = await loader.getHarness(MatRadioButtonHarness.with({ label: CLASSIFIED }));
      expect(await classified.isChecked()).toBe(true);
      expect(await selectNamed(loader, 'خانواده محصول')).toBeDefined();
    });

    it('never asks while editing, and does not read the switch', async () => {
      const { loader } = await setUp({ mode: 'edit', product: NETWORK_PRODUCT });

      expect(await radioLabels(loader)).toEqual(['خودکار', 'دستی']);
    });

    it('takes the full name alone', async () => {
      const { loader, root } = await setUpTemporary();

      const fields = await loader.getAllHarnesses(MatFormFieldHarness);
      expect(await Promise.all(fields.map((field) => field.getLabel()))).toEqual(['نام کامل']);
      expect(await radioLabels(loader)).toEqual([CLASSIFIED, TEMPORARY]);
      expect(root.querySelector('output')).toBeNull();
    });

    it('registers the name as typed, and closes with the product', async () => {
      const { fixture, root, close, httpMock, submit } = await setUpTemporary();
      setValue(textbox(root, 'نام کامل'), ' کابل NYY');
      await fixture.whenStable();

      const submitted = submit();
      const request = httpMock.expectOne(url);
      expect(request.request.body).toEqual({ name: ' کابل NYY' });
      request.flush(STARRED, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(STARRED);
    });

    it('says what name will be stored', async () => {
      const { fixture, root } = await setUpTemporary();
      expect(hint(root)).toBe('یک ستاره به پایان نام اضافه می‌شود.');

      setValue(textbox(root, 'نام کامل'), 'کابل NYY*');
      await fixture.whenStable();

      expect(hint(root)).toBe('با نام «کابل NYY *» ثبت می‌شود.');
    });

    it.each(['', '   ', ' * '])('asks for a name when «%s» is all there is', async (typed) => {
      const { fixture, root, submit } = await setUpTemporary();
      setValue(textbox(root, 'نام کامل'), typed);

      await submit();
      await fixture.whenStable();

      expect(
        Array.from(root.querySelectorAll('mat-error')).map((each) => each.textContent?.trim()),
      ).toEqual(['نام کامل را وارد کنید.']);
    });

    it.each([
      [
        { type: PROBLEM.productFullNameTaken, fullName: 'کابل NYY *' },
        'نام کامل «کابل NYY *» قبلاً برای محصول دیگری ثبت شده است.',
      ],
      [{ type: PROBLEM.temporaryProductRegistrationDisabled }, 'ثبت محصول موقت غیرفعال است.'],
    ])('says a refusal in the alert, and keeps what was typed', async (problem, message) => {
      const { fixture, loader, root, close, httpMock, submit } = await setUpTemporary();
      setValue(textbox(root, 'نام کامل'), 'کابل NYY');

      const submitted = submit();
      httpMock.expectOne(url).flush(problem, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain(message);
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل NYY');
      const temporary = await loader.getHarness(MatRadioButtonHarness.with({ label: TEMPORARY }));
      expect(await temporary.isChecked()).toBe(true);
      expect(close).not.toHaveBeenCalled();
    });

    it("puts the API's refusal of the name under it", async () => {
      const { fixture, root, httpMock, submit } = await setUpTemporary();
      setValue(textbox(root, 'نام کامل'), 'کابل NYY');

      const submitted = submit();
      httpMock
        .expectOne(url)
        .flush(
          { type: PROBLEM.validationError, errors: [{ field: 'name' }] },
          { status: 400, statusText: 'Bad Request' },
        );
      await submitted;
      await fixture.whenStable();

      expect(root.querySelector('mat-error')?.textContent).toContain('نام کامل را وارد کنید.');
    });

    it.each([
      ['none is defined', []],
      ['they could not be read', null],
    ])('needs no family: %s', async (_case, families) => {
      const { fixture, root, httpMock, submit } = await setUpTemporary(
        { mode: 'create' },
        families,
      );
      expect(root.querySelector('[role="alert"], .dialog-notice')).toBeNull();
      setValue(textbox(root, 'نام کامل'), 'کابل NYY');
      await fixture.whenStable();

      const submitted = submit();
      httpMock.expectOne(url).flush(STARRED, { status: 201, statusText: 'Created' });
      await submitted;
    });

    it('keeps the choices and both names through a change of way and back', async () => {
      const { fixture, loader, root } = await setUp({ mode: 'create' }, undefined, undefined, true);
      await chooseEverything(loader);
      await chooseNaming(loader, 'دستی');
      setValue(textbox(root, 'نام کامل'), 'کابل لگراند ویژه');
      await chooseWay(loader, TEMPORARY);
      expect(textbox(root, 'نام کامل')?.value).toBe('');
      setValue(textbox(root, 'نام کامل'), 'کابل NYY');

      await chooseWay(loader, CLASSIFIED);
      await fixture.whenStable();
      expect(await (await selectNamed(loader, 'مارک')).getValueText()).toBe('Legrand');
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل لگراند ویژه');

      await chooseWay(loader, TEMPORARY);
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل NYY');
    });

    it('refuses no family of the other way after a save without a name', async () => {
      const { fixture, loader, root, submit } = await setUpTemporary();
      await submit();

      await chooseWay(loader, CLASSIFIED);
      await fixture.whenStable();

      expect(root.querySelector('mat-error')).toBeNull();
    });

    it('starts a similar product from its name without the star, in this way alone', async () => {
      const { loader, root } = await setUpTemporary({ mode: 'create', source: STARRED });
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل NYY');

      await chooseWay(loader, CLASSIFIED);

      expect(textbox(root, 'نام کامل')?.value).toBe('کابل NYY *');
    });

    it('offers the classified way alone, and another try, when the switch could not be read', async () => {
      const { fixture, loader, root, httpMock } = await setUp(
        { mode: 'create' },
        undefined,
        undefined,
        null,
      );
      expect(await selectNamed(loader, 'خانواده محصول')).toBeDefined();
      expect(await radioLabels(loader)).toEqual(['خودکار', 'دستی']);
      expect(root.textContent).toContain('وضعیت ثبت محصول موقت بارگذاری نشد.');
      // Not an alert: a refused save's own error is what must be read.
      expect(root.querySelector('[role="alert"]')).toBeNull();

      Array.from(root.querySelectorAll('button'))
        .find((button) => button.textContent?.trim() === 'تلاش دوباره')
        ?.click();
      TestBed.inject(ApplicationRef).tick();
      httpMock.expectOne(SWITCH).flush({ enabled: true });
      await fixture.whenStable();

      expect(await radioLabels(loader)).toContain(TEMPORARY);
      expect(root.textContent).not.toContain('وضعیت ثبت محصول موقت بارگذاری نشد.');
    });

    it('holds the family back until the switch is known, so the form does not shift under it', async () => {
      TestBed.configureTestingModule({
        providers: [
          provideHttpClient(),
          provideHttpClientTesting(),
          { provide: MatDialogRef, useValue: { close: vi.fn() } },
          { provide: MAT_DIALOG_DATA, useValue: { mode: 'create' } },
        ],
      });
      const fixture = TestBed.createComponent(ProductFormDialog);
      const httpMock = TestBed.inject(HttpTestingController);
      const app = TestBed.inject(ApplicationRef);
      const root = fixture.nativeElement as HTMLElement;
      app.tick();
      httpMock.expectOne('/api/product-families').flush([NETWORK]);
      app.tick();
      expect(root.querySelector('mat-select')).toBeNull();
      expect(root.querySelector('mat-progress-bar')).not.toBeNull();

      httpMock.expectOne(SWITCH).flush({ enabled: true });
      await fixture.whenStable();

      expect(root.querySelector('mat-select')).not.toBeNull();
    });
  });

  describe('editing a product', () => {
    it('shows the family and values without letting them change', async () => {
      const { loader, root } = await setUp({ mode: 'edit', product: NETWORK_PRODUCT });

      expect(root.querySelector('h2')?.textContent?.trim()).toBe(
        'ویرایش کابل شبکه مس 0.52 Legrand',
      );
      expect(await loader.getAllHarnesses(MatSelectHarness)).toHaveLength(0);
      expect(
        Array.from(root.querySelectorAll('dt, dd')).map((element) => element.textContent?.trim()),
      ).toEqual([
        'خانواده محصول',
        'کابل شبکه',
        'جنس هادی',
        'مس',
        'مقطع هادی',
        '0.52',
        'نوع کابل',
        'ساده',
        'مارک',
        'Legrand',
      ]);
      expect(preview(root)).toBe('کابل شبکه مس 0.52 Legrand');
    });

    it('sends a changed code in Latin digits, and no name in automatic naming', async () => {
      const { fixture, root, close, httpMock, submit } = await setUp({
        mode: 'edit',
        product: NETWORK_PRODUCT,
      });
      expect(textbox(root, 'کد')?.value).toBe('01');
      setValue(textbox(root, 'کد'), '۰۷');
      await fixture.whenStable();

      const submitted = submit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/network-1' });
      expect(request.request.body).toEqual({ naming: 'automatic', code: '07' });
      request.flush(null, NO_CONTENT);
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('refuses a code that is not two digits before sending anything', async () => {
      const { fixture, root, close, submit } = await setUp({
        mode: 'edit',
        product: NETWORK_PRODUCT,
      });
      setValue(textbox(root, 'کد'), '100');

      await submit();
      await fixture.whenStable();

      expect(root.textContent).toContain('کد باید دو رقمی و از ۰۱ تا ۹۹ باشد.');
      expect(close).not.toHaveBeenCalled();
    });

    it('changes a manual name back to the automatic one, previewing it', async () => {
      const { loader, root, httpMock, submit } = await setUp({
        mode: 'edit',
        product: { ...NETWORK_PRODUCT, naming: 'manual', name: 'ویژه', fullName: 'ویژه' },
      });
      await chooseNaming(loader, 'خودکار');

      expect(preview(root)).toBe('کابل شبکه مس 0.52 Legrand');
      const submitted = submit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/network-1' });
      expect(request.request.body).toEqual({ naming: 'automatic' });
      request.flush(null, NO_CONTENT);
      await submitted;
    });

    it('edits only the name and code of an unclassified product', async () => {
      const { fixture, root, httpMock, submit } = await setUp({
        mode: 'edit',
        product: aProduct(),
      });

      expect(root.querySelector('mat-radio-group')).toBeNull();
      expect(root.textContent).toContain('این محصول هنوز طبقه‌بندی نشده است');
      expect(root.textContent).toContain('«طبقه‌بندی محصول» را در صفحهٔ آن به کار ببرید');
      expect(textbox(root, 'کد')?.value).toBe('TMP-1');
      setValue(textbox(root, 'نام کامل'), 'کابل NYY قدیمی');
      await fixture.whenStable();

      const submitted = submit();
      const request = httpMock.expectOne({ method: 'PATCH', url: '/api/products/product-1' });
      expect(request.request.body).toEqual({ naming: 'manual', name: 'کابل NYY قدیمی' });
      request.flush(null, NO_CONTENT);
      await submitted;
    });

    it('says which MI uses the product when the edit is refused, and keeps it', async () => {
      const { fixture, root, close, httpMock, submit } = await setUp({
        mode: 'edit',
        product: NETWORK_PRODUCT,
      });
      setValue(textbox(root, 'کد'), '07');
      const submitted = submit();
      httpMock.expectOne('/api/products/network-1').flush(IN_USE, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain('در ۱ روش تولید («MI-100») استفاده شده است');
      expect(textbox(root, 'کد')?.value).toBe('07');
      expect(close).not.toHaveBeenCalled();
    });

    it("re-sends the System Admin's correction once confirmed (issue #110)", async () => {
      const { root, close, httpMock, submit } = await setUp(
        { mode: 'edit', product: NETWORK_PRODUCT },
        [NETWORK],
        Role.system_admin,
      );
      const open = answerCorrectionConfirmation(true);
      setValue(textbox(root, 'کد'), '07');

      const submitted = submit();
      httpMock.expectOne('/api/products/network-1').flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne('/api/products/network-1'));
      expect(corrected.request.body).toEqual({
        naming: 'automatic',
        code: '07',
        applyToRelatedRecords: true,
      });
      corrected.flush(null, NO_CONTENT);
      await submitted;

      expect(askedToConfirm(open)).toBe(true);
      expect(close).toHaveBeenCalledWith(true);
    });
  });

  describe('classifying a product without a family', () => {
    const PRODUCT = aProduct({
      id: 'p9',
      name: 'کابل شبکه مس 0.52 UTP LEGRAND *',
      fullName: 'کابل شبکه مس 0.52 UTP LEGRAND *',
    });
    const CLASSIFY: ProductFormDialogData = { mode: 'classify', product: PRODUCT };
    const url = { method: 'POST', url: '/api/products/p9/classification' };
    const BODY = { familyId: 'network', values: CHOSEN, naming: 'automatic' };

    async function setUpChosen(role?: Role) {
      const rendered = await setUp(CLASSIFY, undefined, role);
      await chooseEverything(rendered.loader);
      return rendered;
    }

    it('is titled «طبقه‌بندی «کابل شبکه مس 0.52 UTP LEGRAND *»» and has no «روش ثبت» and no code', async () => {
      const { loader, root } = await setUp(CLASSIFY);

      expect(root.querySelector('h2')?.textContent?.trim()).toBe(
        'طبقه‌بندی «کابل شبکه مس 0.52 UTP LEGRAND *»',
      );
      expect(root.textContent).not.toContain('روش ثبت');
      expect(textbox(root, 'کد')).toBeNull();
      expect(await radioLabels(loader)).toEqual(['خودکار', 'دستی']);
    });

    it('opens on automatic naming, with no family chosen and no name box', async () => {
      const { loader, root } = await setUp(CLASSIFY);

      const automatic = await loader.getHarness(MatRadioButtonHarness.with({ label: 'خودکار' }));
      expect(await automatic.isChecked()).toBe(true);
      expect(await (await selectNamed(loader, 'خانواده محصول')).isEmpty()).toBe(true);
      expect(textbox(root, 'نام کامل')).toBeNull();
    });

    it('previews the new name and place', async () => {
      const { root } = await setUpChosen();

      expect(preview(root)).toBe('کابل شبکه مس 0.52 Legrand');
      expect(path(root)).toBe('کابل شبکه › مس › 0.52 › ساده › Legrand');
    });

    it("posts familyId, values and naming 'automatic' to classify", async () => {
      const { close, httpMock, submit } = await setUpChosen();

      const submitted = submit();
      const request = httpMock.expectOne(url);
      expect(request.request.body).toEqual(BODY);
      request.flush(NETWORK_PRODUCT);
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('posts name only in manual naming', async () => {
      const { fixture, loader, root, httpMock, submit } = await setUpChosen();
      await chooseNaming(loader, 'دستی');
      expect(textbox(root, 'نام کامل')?.value).toBe('کابل شبکه مس 0.52 Legrand');
      setValue(textbox(root, 'نام کامل'), 'کابل لگراند ویژه');
      await fixture.whenStable();

      const submitted = submit();
      const request = httpMock.expectOne(url);
      expect(request.request.body).toEqual({
        ...BODY,
        naming: 'manual',
        name: 'کابل لگراند ویژه',
      });
      request.flush(NETWORK_PRODUCT);
      await submitted;
    });

    it('asks for the family and every value before sending anything', async () => {
      const { fixture, loader, root, submit } = await setUp(CLASSIFY);

      await submit();
      await fixture.whenStable();
      expect(root.querySelector('mat-error')?.textContent).toContain(
        'خانواده محصول را انتخاب کنید.',
      );

      await choose(loader, 'خانواده محصول', 'کابل شبکه');
      await submit();
      await fixture.whenStable();
      expect(root.textContent).toContain('مقدار «جنس هادی» را انتخاب کنید.');
    });

    it.each([
      [
        'product-full-name-taken',
        { type: PROBLEM.productFullNameTaken, fullName: 'کابل شبکه مس 0.52 Legrand' },
        'نام کامل «کابل شبکه مس 0.52 Legrand» قبلاً برای محصول دیگری ثبت شده است.',
      ],
      [
        'product-already-classified',
        { type: PROBLEM.productAlreadyClassified, productId: 'p9' },
        'این محصول پیش‌تر طبقه‌بندی شده است. صفحه را تازه‌سازی کنید.',
      ],
    ])("puts %s in the form's alert", async (_type, problem, message) => {
      const { fixture, loader, root, close, httpMock, submit } = await setUpChosen();

      const submitted = submit();
      httpMock.expectOne(url).flush(problem, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain(message);
      expect(await (await selectNamed(loader, 'مارک')).getValueText()).toBe('Legrand');
      expect(close).not.toHaveBeenCalled();
    });

    it('says a chosen value is gone, and reads the families again', async () => {
      const { fixture, loader, root, httpMock, submit } = await setUpChosen();

      const submitted = submit();
      httpMock
        .expectOne(url)
        .flush(
          { type: PROBLEM.entityNotFound, entityId: 'legrand' },
          { status: 404, statusText: 'Not Found' },
        );
      const reread = await vi.waitFor(() =>
        httpMock.expectOne({ method: 'GET', url: '/api/product-families' }),
      );
      reread.flush([
        {
          ...NETWORK,
          allowedValues: NETWORK.allowedValues.filter(({ attributeId }) => attributeId !== 'brand'),
        },
      ]);
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain('یکی از مقادیر انتخاب شده دیگر وجود ندارد.');
      expect(await (await selectNamed(loader, 'مارک')).isEmpty()).toBe(true);
    });

    it('says the product itself is gone', async () => {
      const { fixture, root, httpMock, submit } = await setUpChosen();

      const submitted = submit();
      httpMock
        .expectOne(url)
        .flush(
          { type: PROBLEM.entityNotFound, entityId: 'p9' },
          { status: 404, statusText: 'Not Found' },
        );
      await submitted;
      await fixture.whenStable();

      expect(alertText(root)).toContain('این محصول دیگر وجود ندارد.');
    });

    it('for the System Admin, re-sends with applyToRelatedRecords: true after confirming a record-has-dependents', async () => {
      const { close, httpMock, submit } = await setUpChosen(Role.system_admin);
      const open = answerCorrectionConfirmation(true);

      const submitted = submit();
      const first = httpMock.expectOne(url);
      expect(first.request.body).toEqual(BODY);
      first.flush(IN_USE, CONFLICT);
      const confirmed = await vi.waitFor(() => httpMock.expectOne(url));
      expect(confirmed.request.body).toEqual({ ...BODY, applyToRelatedRecords: true });
      confirmed.flush(NETWORK_PRODUCT);
      await submitted;

      // What is confirmed is spelled out: the old name, the new one, and where it is used.
      const { message } = open.mock.calls[0][1]?.data as { message: string };
      expect(message).toContain(
        'نام کامل محصول از «کابل شبکه مس 0.52 UTP LEGRAND *» به «کابل شبکه مس 0.52 Legrand» تغییر می‌کند.',
      );
      expect(message).toContain('در ۱ روش تولید («MI-100»)');
      expect(close).toHaveBeenCalledWith(true);
    });

    it('names the typed name in the confirmation in manual naming', async () => {
      const { fixture, loader, root, httpMock, submit } = await setUpChosen(Role.system_admin);
      const open = answerCorrectionConfirmation(false);
      await chooseNaming(loader, 'دستی');
      setValue(textbox(root, 'نام کامل'), 'کابل لگراند ویژه');
      await fixture.whenStable();

      const submitted = submit();
      httpMock.expectOne(url).flush(IN_USE, CONFLICT);
      await submitted;

      const { message } = open.mock.calls[0][1]?.data as { message: string };
      expect(message).toContain('به «کابل لگراند ویژه» تغییر می‌کند.');
    });

    it('names a typed name as it is stored, its digits in Latin', async () => {
      const { fixture, loader, root, httpMock, submit } = await setUpChosen(Role.system_admin);
      const open = answerCorrectionConfirmation(false);
      await chooseNaming(loader, 'دستی');
      setValue(textbox(root, 'نام کامل'), ' کابل لگراند ۰.۵۲ ');
      await fixture.whenStable();

      const submitted = submit();
      httpMock.expectOne(url).flush(IN_USE, CONFLICT);
      await submitted;

      const { message } = open.mock.calls[0][1]?.data as { message: string };
      expect(message).toContain('به «کابل لگراند 0.52» تغییر می‌کند.');
    });

    it('declining the confirmation sends nothing more and keeps the dialog open', async () => {
      const { fixture, loader, root, close, httpMock, submit } = await setUpChosen(
        Role.system_admin,
      );
      const open = answerCorrectionConfirmation(false);

      const submitted = submit();
      httpMock.expectOne(url).flush(IN_USE, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(askedToConfirm(open)).toBe(true);
      httpMock.expectNone(url);
      expect(close).not.toHaveBeenCalled();
      expect(alertText(root)).toBeUndefined();
      expect(await (await selectNamed(loader, 'مارک')).getValueText()).toBe('Legrand');
    });

    it('for another role, puts record-has-dependents in the alert worded as products with an MI', async () => {
      const { fixture, root, close, httpMock, submit } = await setUpChosen(Role.factory_manager);
      const open = answerCorrectionConfirmation(true);

      const submitted = submit();
      httpMock.expectOne(url).flush(IN_USE, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(askedToConfirm(open)).toBe(false);
      expect(alertText(root)).toContain('در ۱ روش تولید («MI-100») استفاده شده است');
      expect(close).not.toHaveBeenCalled();
    });
  });
});
