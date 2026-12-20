import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { Observable, of } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { Role } from '../../api/model';
import { PROBLEM } from '../../core/http/problem-details';
import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { signInAs } from '../../core/identity/testing/sign-in-as';
import { CorrectionConfirmationDialog } from '../../ui/correction-confirmation/correction-confirmation-dialog';
import {
  answerCorrectionConfirmation,
  askedToConfirm,
} from '../../ui/correction-confirmation/testing/answer-correction-confirmation';
import { MiFormDialog, MiFormDialogData } from './mi-form-dialog';
import { StandardWeightsDialog } from './standard-weights-dialog';
import {
  COMPONENTS,
  MATERIALS,
  MI,
  miReadModel,
  OTHER_PRODUCT,
  PRODUCT,
} from './testing/mi-fixtures';

/** The subset of the submit pipeline a spec awaits directly. */
interface Submittable {
  onSubmit(): Promise<unknown>;
}

type DialogData = MiFormDialogData extends infer D
  ? D extends unknown
    ? Omit<D, 'products' | 'components' | 'materials'>
    : never
  : never;

function setUp(data: DialogData) {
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
          products: [PRODUCT, OTHER_PRODUCT],
          components: COMPONENTS,
          materials: MATERIALS,
        },
      },
    ],
  });
  const fixture = TestBed.createComponent(MiFormDialog);
  return {
    fixture,
    close,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

function setValue(element: Element | null, value: string): void {
  const input = element as HTMLInputElement;
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function findByLabel(root: HTMLElement, label: string): HTMLInputElement | null {
  const match = Array.from(root.querySelectorAll('label')).find(
    (element) => element.textContent?.trim().replace(/\s*\*$/, '') === label,
  );
  const forAttr = match?.getAttribute('for');
  return forAttr ? root.querySelector(`#${forAttr}`) : null;
}

function buttonWithText(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

/** Every searchable picker of the form, in DOM order: the product's (unless fixed), then each
 * component's followed by its materials'. */
async function pickers(fixture: ComponentFixture<MiFormDialog>) {
  return TestbedHarnessEnvironment.loader(fixture).getAllHarnesses(MatAutocompleteHarness);
}

async function pick(fixture: ComponentFixture<MiFormDialog>, index: number, text: string) {
  const picker = (await pickers(fixture))[index];
  await picker.clear();
  await picker.enterText(text);
  await picker.selectOption({ text });
  await fixture.whenStable();
}

async function click(fixture: ComponentFixture<MiFormDialog>, button?: HTMLButtonElement) {
  button?.dispatchEvent(new Event('click'));
  await fixture.whenStable();
}

const submit = (fixture: ComponentFixture<MiFormDialog>) =>
  (fixture.componentInstance as unknown as Submittable).onSubmit();

const POST = { method: 'POST', url: '/api/manufacturing-instructions' };
const PATCH = { method: 'PATCH', url: '/api/manufacturing-instructions/mi-1' };

describe('MiFormDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('registering', () => {
    it('is headed «ثبت روش تولید (MI) جدید» and asks product, MI code and standard length', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain(
        'ثبت روش تولید (MI) جدید',
      );
      expect(findByLabel(root, 'محصول')).not.toBeNull();
      expect(findByLabel(root, 'کد MI')?.value).toBe('');
      expect(findByLabel(root, 'متراژ استاندارد')?.value).toBe('');
      expect(buttonWithText(root, 'ثبت روش تولید (MI)')?.type).toBe('submit');
    });

    it('registers the MI with its ordered composition, and closes with it', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create' });
      await fixture.whenStable();
      await pick(fixture, 0, 'کابل NYY — 02/7');
      setValue(findByLabel(root, 'کد MI'), 'MI-100');
      setValue(findByLabel(root, 'متراژ استاندارد'), '500');
      await click(fixture, buttonWithText(root, 'افزودن جز'));
      await pick(fixture, 1, 'مغزی');
      await click(fixture, buttonWithText(root, 'افزودن مواد اولیه'));
      await pick(fixture, 2, 'مسی');

      const submitted = submit(fixture);
      const request = httpMock.expectOne(POST);
      expect(request.request.body).toEqual({
        productId: 'p1',
        miCode: 'MI-100',
        standardLength: 500,
        components: [{ componentId: 'core', materialIds: ['copper'] }],
      });
      request.flush(miReadModel(), { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(MI);
    });

    it('offers each product as «<full name> — <full code>», showing the full name once chosen', async () => {
      const { fixture } = setUp({ mode: 'create' });
      await fixture.whenStable();
      const [productPicker] = await pickers(fixture);

      await productPicker.enterText('02/8');
      const options = await productPicker.getOptions();
      expect(await Promise.all(options.map((option) => option.getText()))).toEqual([
        'کابل UTP — 02/8',
      ]);
      await productPicker.selectOption({ text: 'کابل UTP — 02/8' });
      expect(await productPicker.getValue()).toBe('کابل UTP');
    });

    it('finds a material by its code, listing it by name', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();
      await click(fixture, buttonWithText(root, 'افزودن جز'));
      await click(fixture, buttonWithText(root, 'افزودن مواد اولیه'));
      const materialPicker = (await pickers(fixture))[2];

      await materialPicker.enterText('M-3');
      const options = await materialPicker.getOptions();
      expect(await Promise.all(options.map((option) => option.getText()))).toEqual(['PVC']);
    });

    it('refuses, before sending anything, an MI with no component', async () => {
      const { fixture, root, close } = setUp({ mode: 'create' });
      await fixture.whenStable();
      await pick(fixture, 0, 'کابل NYY — 02/7');
      setValue(findByLabel(root, 'کد MI'), 'MI-100');
      setValue(findByLabel(root, 'متراژ استاندارد'), '500');
      await fixture.whenStable();

      await submit(fixture);
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'هر روش تولید باید حداقل یک جز داشته باشد.',
      );
    });

    it('refuses an empty MI code and a standard length that is not above zero', async () => {
      const { fixture, root } = setUp({ mode: 'create' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'متراژ استاندارد'), '0');
      await fixture.whenStable();

      await submit(fixture);
      await fixture.whenStable();

      expect(findByLabel(root, 'کد MI')?.closest('mat-form-field')?.textContent).toContain(
        'کد MI را وارد کنید.',
      );
      expect(
        findByLabel(root, 'متراژ استاندارد')?.closest('mat-form-field')?.textContent,
      ).toContain('متراژ استاندارد را به صورت عددی بزرگ‌تر از صفر وارد کنید.');
    });

    it('says a taken MI code under its field', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', source: MI });
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock
        .expectOne(POST)
        .flush({ type: PROBLEM.miCodeAlreadyExists, miCode: 'MI-100' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(findByLabel(root, 'کد MI')?.closest('mat-form-field')?.textContent).toContain(
        'این کد MI قبلاً برای روش تولید دیگری ثبت شده است.',
      );
    });
  });

  // The products page's offer right after registering a product.
  describe('registering for a fixed product', () => {
    it('names the product as text, with no product picker', async () => {
      const { fixture, root } = setUp({ mode: 'create', lockedProductId: 'p2' });
      await fixture.whenStable();

      expect(findByLabel(root, 'محصول')).toBeNull();
      expect(root.querySelector('p.locked-product')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'محصول: کابل UTP',
      );
    });

    it('registers the MI for that product', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', lockedProductId: 'p2' });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد MI'), 'MI-200');
      setValue(findByLabel(root, 'متراژ استاندارد'), '305');
      await click(fixture, buttonWithText(root, 'افزودن جز'));
      await pick(fixture, 0, 'روکش');
      await click(fixture, buttonWithText(root, 'افزودن مواد اولیه'));
      await pick(fixture, 1, 'PVC');

      const submitted = submit(fixture);
      const request = httpMock.expectOne(POST);
      expect(request.request.body).toMatchObject({ productId: 'p2', miCode: 'MI-200' });
      request.flush(miReadModel({ ...MI, productId: 'p2' }), {
        status: 201,
        statusText: 'Created',
      });
      await submitted;
    });
  });

  // «تعریف روش تولید (MI) مشابه»: a new MI pre-filled from another, never an edit of it.
  describe('registering a similar MI', () => {
    it('opens as the registration form, every field and line pre-filled', async () => {
      const { fixture, root } = setUp({ mode: 'create', source: MI });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain(
        'ثبت روش تولید (MI) جدید',
      );
      expect(findByLabel(root, 'کد MI')?.value).toBe('MI-100');
      expect(findByLabel(root, 'متراژ استاندارد')?.value).toBe('500');
      const values = await Promise.all((await pickers(fixture)).map((picker) => picker.getValue()));
      expect(values).toEqual(['کابل NYY', 'مغزی', 'مسی', 'روکش', 'PVC']);
    });

    it('registers the copy as a new MI', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', source: MI });
      await fixture.whenStable();
      setValue(findByLabel(root, 'کد MI'), 'MI-101');
      await fixture.whenStable();

      const submitted = submit(fixture);
      const request = httpMock.expectOne(POST);
      expect(request.request.body).toEqual({
        productId: 'p1',
        miCode: 'MI-101',
        standardLength: 500,
        components: [
          { componentId: 'core', materialIds: ['copper'] },
          { componentId: 'sheath', materialIds: ['pvc'] },
        ],
      });
      request.flush(miReadModel({ ...MI, id: 'mi-2', miCode: 'MI-101' }), {
        status: 201,
        statusText: 'Created',
      });
      await submitted;
    });
  });

  describe('editing', () => {
    it('is headed by the MI code and pre-filled', async () => {
      const { fixture, root } = setUp({ mode: 'edit', mi: MI });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain(
        'ویرایش روش تولید (MI) MI-100',
      );
      expect(findByLabel(root, 'کد MI')?.value).toBe('MI-100');
    });

    it('sends what changed and the whole composition, each line by its id, and closes', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', mi: MI });
      await fixture.whenStable();
      setValue(findByLabel(root, 'متراژ استاندارد'), '305');
      await fixture.whenStable();

      const submitted = submit(fixture);
      const request = httpMock.expectOne(PATCH);
      expect(request.request.body).toEqual({
        standardLength: 305,
        components: [
          { componentId: 'core', materials: [{ materialId: 'copper' }] },
          { componentId: 'sheath', materials: [{ materialId: 'pvc' }] },
        ],
      });
      request.flush(miReadModel());
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('moves a component with its materials, and sends the order on screen', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'edit', mi: MI });
      await fixture.whenStable();
      await click(
        fixture,
        Array.from(root.querySelectorAll('button')).find(
          (button) => button.getAttribute('aria-label') === 'انتقال روکش به بالا',
        ) as HTMLButtonElement,
      );

      const submitted = submit(fixture);
      const request = httpMock.expectOne(PATCH);
      expect(request.request.body.components).toEqual([
        { componentId: 'sheath', materials: [{ materialId: 'pvc' }] },
        { componentId: 'core', materials: [{ materialId: 'copper' }] },
      ]);
      request.flush(miReadModel());
      await submitted;
    });

    it('says where an MI in use is used, in the dialog, and stays open', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', mi: MI });
      await fixture.whenStable();
      setValue(findByLabel(root, 'متراژ استاندارد'), '305');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock
        .expectOne(PATCH)
        .flush(
          recordHasDependentsBody(
            [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
            'ManufacturingInstruction',
          ),
          CONFLICT,
        );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۱ آنالیز استاندارد («MI-100») استفاده شده است.',
      );
    });
  });

  // Issues #110 and #136 carried over to the MI: the System Admin corrects an MI in use.
  describe("the System Admin's correction of an MI in use", () => {
    const IN_USE = recordHasDependentsBody(
      [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
      'ManufacturingInstruction',
    );

    /** Signs in as the System Admin and answers the dialogs this one stacks: the standard weights
     * with `weights`, the correction confirmation with «تایید». */
    async function editAsSystemAdmin(weights: unknown) {
      localStorage.clear();
      const context = setUp({ mode: 'edit', mi: MI });
      const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(
        ((component: unknown) =>
          ({
            afterClosed: () => of(component === StandardWeightsDialog ? weights : true),
          }) as MatDialogRef<unknown, unknown>) as MatDialog['open'],
      );
      await signInAs(Role.system_admin, context.httpMock);
      await context.fixture.whenStable();
      return { ...context, open };
    }

    it('asks the standard weights of an added material per standard BOM, then re-sends them', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin([
        { standardBomId: 'sb-1', componentId: 'core', materialId: 'tin', weight: 3 },
      ]);
      await click(fixture, buttonWithText(root, 'افزودن مواد اولیه'));
      await pick(fixture, 3, 'قلع');

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      const listed = await vi.waitFor(() =>
        httpMock.expectOne((request) => request.url === '/api/standard-boms'),
      );
      expect(listed.request.params.get('manufacturingInstructionId')).toBe('mi-1');
      listed.flush([
        { id: 'sb-1', manufacturingInstructionId: 'mi-1', registeredAt: '2026-12-01T08:00:00Z' },
      ]);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        components: [
          { componentId: 'core', materials: [{ materialId: 'copper' }, { materialId: 'tin' }] },
          { componentId: 'sheath', materials: [{ materialId: 'pvc' }] },
        ],
        standardWeights: [
          { standardBomId: 'sb-1', componentId: 'core', materialId: 'tin', weight: 3 },
        ],
        applyToRelatedRecords: true,
      });
      corrected.flush(miReadModel());
      await submitted;

      expect(open).toHaveBeenCalledWith(
        StandardWeightsDialog,
        expect.objectContaining({
          data: {
            standardBoms: [{ id: 'sb-1', registeredAt: '2026-12-01T08:00:00Z' }],
            lines: [
              {
                componentId: 'core',
                componentName: 'مغزی',
                materialId: 'tin',
                materialName: 'قلع',
              },
            ],
          },
        }),
      );
      expect(open.mock.calls.map(([component]) => component)).toEqual([
        StandardWeightsDialog,
        CorrectionConfirmationDialog,
      ]);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('sends nothing more when the standard weights are cancelled', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin(undefined);
      await click(fixture, buttonWithText(root, 'افزودن مواد اولیه'));
      await pick(fixture, 3, 'قلع');

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      (
        await vi.waitFor(() =>
          httpMock.expectOne((request) => request.url === '/api/standard-boms'),
        )
      ).flush([{ id: 'sb-1', registeredAt: '2026-12-01T08:00:00Z' }]);
      await submitted;

      expect(open.mock.calls.map(([component]) => component)).toEqual([StandardWeightsDialog]);
      expect(close).not.toHaveBeenCalled();
    });

    // Issue #147: the System Admin's full correction — MI code, product and removals too.
    it('confirms a changed MI code, then re-sends it with the flag', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin([]);
      setValue(findByLabel(root, 'کد MI'), 'MI-101');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        miCode: 'MI-101',
        components: [
          { componentId: 'core', materials: [{ materialId: 'copper' }] },
          { componentId: 'sheath', materials: [{ materialId: 'pvc' }] },
        ],
        applyToRelatedRecords: true,
      });
      corrected.flush(miReadModel({ ...MI, miCode: 'MI-101' }));
      await submitted;

      expect(open.mock.calls.map(([component]) => component)).toEqual([
        CorrectionConfirmationDialog,
      ]);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('confirms a changed product, then re-sends it with the flag', async () => {
      const { fixture, close, httpMock } = await editAsSystemAdmin([]);
      await pick(fixture, 0, 'کابل UTP — 02/8');

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toMatchObject({
        productId: 'p2',
        applyToRelatedRecords: true,
      });
      corrected.flush(miReadModel({ ...MI, productId: 'p2' }));
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('confirms a removed component, sending the composition without it', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin([]);
      await click(fixture, buttonWithText(root, 'حذف جز'));

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      const corrected = await vi.waitFor(() => httpMock.expectOne(PATCH));
      expect(corrected.request.body).toEqual({
        components: [{ componentId: 'sheath', materials: [{ materialId: 'pvc' }] }],
        applyToRelatedRecords: true,
      });
      corrected.flush(miReadModel());
      await submitted;

      // A removal adds nothing, so no standard weights are asked.
      expect(open.mock.calls.map(([component]) => component)).toEqual([
        CorrectionConfirmationDialog,
      ]);
      expect(close).toHaveBeenCalledWith(true);
    });

    it('tells the confirmation what the correction affects, read from the MI’s dependents', async () => {
      const { fixture, root, httpMock, open } = await editAsSystemAdmin([]);
      setValue(findByLabel(root, 'کد MI'), 'MI-101');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      (await vi.waitFor(() => httpMock.expectOne(PATCH))).flush(miReadModel());
      await submitted;

      const data = open.mock.calls[0][1]?.data as { impact: Observable<string> };
      let sentence: string | undefined;
      data.impact.subscribe((value) => (sentence = value));
      httpMock
        .expectOne({ method: 'GET', url: '/api/manufacturing-instructions/mi-1/dependents' })
        .flush({
          dependents: [
            { kind: 'standard-bom', count: 1, names: ['MI-100'] },
            { kind: 'order', count: 2, names: ['ORD-5001', 'ORD-5002'] },
            { kind: 'daily-bom', count: 1, names: ['ORD-5002'] },
          ],
        });
      expect(sentence).toBe(
        'این اصلاح روی ۱ آنالیز استاندارد، ۱ سفارش «ORD-5001» و ۱ آنالیز روزانه «ORD-5002» اثر می‌گذارد.',
      );
    });

    it('sends nothing more when the correction is declined', async () => {
      localStorage.clear();
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', mi: MI });
      answerCorrectionConfirmation(false);
      await signInAs(Role.system_admin, httpMock);
      await click(fixture, buttonWithText(root, 'حذف جز'));

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')).toBeNull();
    });

    it('refuses, before sending anything, removing the last component', async () => {
      const { fixture, root, close, open } = await editAsSystemAdmin([]);
      await click(fixture, buttonWithText(root, 'حذف جز'));
      await click(fixture, buttonWithText(root, 'حذف جز'));

      await submit(fixture);
      await fixture.whenStable();

      expect(open).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'هر روش تولید باید حداقل یک جز داشته باشد.',
      );
    });

    it("refuses, before sending anything, removing a component's last material", async () => {
      const { fixture, root, close, open } = await editAsSystemAdmin([]);
      await click(fixture, buttonWithText(root, 'حذف مواد اولیه'));

      await submit(fixture);
      await fixture.whenStable();

      expect(open).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'هر جز باید حداقل یک مواد اولیه داشته باشد. جز «مغزی» هیچ مواد اولیه‌ای ندارد.',
      );
    });

    // Focus back on the product picker opened its list over «کد MI» and the error under it (CI,
    // issue #147's duplicate-code scenario): it goes back to a plain field instead.
    it('returns focus from the confirmation to «کد MI», never to a picker that opens on focus', async () => {
      const { fixture, root, httpMock, open } = await editAsSystemAdmin([]);
      setValue(findByLabel(root, 'کد MI'), 'MI-200');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      (await vi.waitFor(() => httpMock.expectOne(PATCH))).flush(
        { type: PROBLEM.miCodeAlreadyExists, miCode: 'MI-200' },
        CONFLICT,
      );
      await submitted;

      expect(open.mock.calls[0][1]?.restoreFocus).toBe(findByLabel(root, 'کد MI'));
    });

    it('says a taken MI code under its field, without asking, when the first send is refused for it', async () => {
      const { fixture, root, close, httpMock, open } = await editAsSystemAdmin([]);
      setValue(findByLabel(root, 'کد MI'), 'MI-200');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock
        .expectOne(PATCH)
        .flush({ type: PROBLEM.miCodeAlreadyExists, miCode: 'MI-200' }, CONFLICT);
      await submitted;
      await fixture.whenStable();

      expect(open).not.toHaveBeenCalled();
      expect(close).not.toHaveBeenCalled();
      expect(findByLabel(root, 'کد MI')?.closest('mat-form-field')?.textContent).toContain(
        'این کد MI قبلاً برای روش تولید دیگری ثبت شده است.',
      );
    });

    it.each([
      [
        PROBLEM.manufacturingInstructionMustHaveAtLeastOneComponent,
        'هر روش تولید باید حداقل یک جز داشته باشد.',
      ],
      [
        PROBLEM.manufacturingInstructionComponentMustHaveAtLeastOneMaterial,
        'هر جز باید حداقل یک مواد اولیه داشته باشد.',
      ],
    ])('says the confirmed correction’s refusal %s in the alert', async (type, message) => {
      const { fixture, root, close, httpMock } = await editAsSystemAdmin([]);
      await click(fixture, buttonWithText(root, 'حذف جز'));

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      (await vi.waitFor(() => httpMock.expectOne(PATCH))).flush(
        { type },
        { status: 400, statusText: 'Bad Request' },
      );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(message);
    });

    it('says a taken MI code under its field when the confirmed correction is refused', async () => {
      const { fixture, root, close, httpMock } = await editAsSystemAdmin([]);
      setValue(findByLabel(root, 'کد MI'), 'MI-200');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock.expectOne(PATCH).flush(IN_USE, CONFLICT);
      (await vi.waitFor(() => httpMock.expectOne(PATCH))).flush(
        { type: PROBLEM.miCodeAlreadyExists, miCode: 'MI-200' },
        CONFLICT,
      );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(findByLabel(root, 'کد MI')?.closest('mat-form-field')?.textContent).toContain(
        'این کد MI قبلاً برای روش تولید دیگری ثبت شده است.',
      );
    });
  });

  // Issue #147 leaves every other role where it was: an MI in use is refused, never corrected.
  describe("another role's edit of an MI in use", () => {
    it.each([Role.management, Role.factory_manager])(
      'refuses a changed MI code for %s, without asking',
      async (role) => {
        localStorage.clear();
        const { fixture, root, close, httpMock } = setUp({ mode: 'edit', mi: MI });
        const open = answerCorrectionConfirmation(true);
        await signInAs(role, httpMock);
        await fixture.whenStable();
        setValue(findByLabel(root, 'کد MI'), 'MI-101');
        await fixture.whenStable();

        const submitted = submit(fixture);
        httpMock
          .expectOne(PATCH)
          .flush(
            recordHasDependentsBody(
              [{ kind: 'standard-bom', count: 1, names: ['MI-100'] }],
              'ManufacturingInstruction',
            ),
            CONFLICT,
          );
        await submitted;
        await fixture.whenStable();

        expect(askedToConfirm(open)).toBe(false);
        expect(close).not.toHaveBeenCalled();
        expect(root.querySelector('[role="alert"]')?.textContent).toContain(
          'امکان ویرایش این اطلاعات وجود ندارد',
        );
      },
    );
  });
});
