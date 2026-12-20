import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { TestBed } from '@angular/core/testing';
import { MatAutocompleteHarness } from '@angular/material/autocomplete/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppStandardBom } from '../../core/standard-boms/standard-boms-gateway';
import {
  CONFLICT,
  recordHasDependentsBody,
} from '../../core/http/testing/record-has-dependents-problem';
import { StandardBomFormDialog, StandardBomFormDialogData } from './standard-bom-form-dialog';

/** The subset of the submit pipeline a spec needs to await directly. */
interface Submittable {
  onSubmit(): Promise<unknown>;
}

/**
 * The selection events a spec drives directly: a `mat-select` overlay does not open in jsdom the
 * way a click does in a browser, so tests call the dialog's own handlers as the template does.
 */
interface Selectable {
  onMiChange(miId: string): void;
  onActiveChange(value: '' | 'true' | 'false'): void;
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

const COPPER = 'وزن استاندارد «میلگرد فولادی» (گرم)';
const PAINT = 'وزن استاندارد «روکش رنگ» (گرم)';

/** MI 0001 of «کابل شبکه U/UTP 0.42 LEGRAND»: one component, two materials. */
const mi: AppManufacturingInstruction = {
  id: 'mi-1',
  miCode: '0001',
  standardLength: 305,
  productId: 'product-1',
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  productCode: '02/003/7',
  components: [
    {
      id: 'component-1',
      name: 'پیچ شش‌گوش',
      materials: [
        { id: 'material-1', name: 'میلگرد فولادی' },
        { id: 'material-2', name: 'روکش رنگ' },
      ],
    },
  ],
  standardBomCount: 1,
  currentStandardBomId: 'bom-1',
};

const otherMi: AppManufacturingInstruction = {
  ...mi,
  id: 'mi-2',
  miCode: '0002',
  standardLength: 500,
  productName: 'کابل برق افشان',
  components: [{ id: 'component-2', name: 'روکش', materials: [{ id: 'material-3', name: 'PVC' }] }],
};

/** MI 0001's standard BOM, both lines weighed. */
const standardBom: AppStandardBom = {
  id: 'bom-1',
  manufacturingInstructionId: 'mi-1',
  miCode: '0001',
  standardLength: 305,
  active: true,
  description: 'بررسی اولیه',
  productId: 'product-1',
  productName: 'کابل شبکه U/UTP 0.42 LEGRAND',
  registeredAt: '2026-12-01T08:00:00.000Z',
  isCurrent: true,
  components: [
    {
      id: 'component-1',
      name: 'پیچ شش‌گوش',
      materials: [
        { id: 'material-1', name: 'میلگرد فولادی', weight: 150 },
        { id: 'material-2', name: 'روکش رنگ', weight: 10 },
      ],
    },
  ],
};

function setUp(data: StandardBomFormDialogData) {
  const close = vi.fn();

  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });

  const fixture = TestBed.createComponent(StandardBomFormDialog);
  const httpMock = TestBed.inject(HttpTestingController);

  return { fixture, close, httpMock, root: fixture.nativeElement as HTMLElement };
}

const submit = (fixture: { componentInstance: unknown }) =>
  (fixture.componentInstance as Submittable).onSubmit();

const selectable = (fixture: { componentInstance: unknown }) =>
  fixture.componentInstance as Selectable;

const POST = { method: 'POST', url: '/api/standard-boms' };
const PATCH = { method: 'PATCH', url: '/api/standard-boms/bom-1' };

describe('StandardBomFormDialog', () => {
  afterEach(() => {
    TestBed.inject(HttpTestingController).verify();
  });

  describe('create mode', () => {
    it('starts with no composition until an MI is chosen, and asks no MI code or length', async () => {
      const { fixture, root } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();

      expect(findByLabel(root, 'روش تولید (MI)')).not.toBeNull();
      expect(findByLabel(root, 'کد MI')).toBeNull();
      expect(findByLabel(root, 'متراژ استاندارد')).toBeNull();
      expect(root.querySelectorAll('fieldset.component-row')).toHaveLength(0);
    });

    it('offers each MI as «<MI code> — <product full name>», found by either', async () => {
      const { fixture } = setUp({ mode: 'create', mis: [mi, otherMi] });
      await fixture.whenStable();
      const picker =
        await TestbedHarnessEnvironment.loader(fixture).getHarness(MatAutocompleteHarness);

      await picker.enterText('U/UTP');
      const options = await picker.getOptions();
      expect(await Promise.all(options.map((option) => option.getText()))).toEqual([
        '0001 — کابل شبکه U/UTP 0.42 LEGRAND',
      ]);

      await picker.clear();
      await picker.enterText('0002');
      expect(await picker.getOptions()).toHaveLength(1);
    });

    it('shows the chosen MI’s composition, a weight field per line, and its standard length', async () => {
      const { fixture, root } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();

      selectable(fixture).onMiChange('mi-1');
      await fixture.whenStable();

      const rows = root.querySelectorAll('fieldset.component-row');
      expect(rows).toHaveLength(1);
      expect(rows[0].getAttribute('aria-label')).toBe('جز پیچ شش‌گوش');
      expect(findByLabel(root, COPPER)).not.toBeNull();
      expect(findByLabel(root, PAINT)).not.toBeNull();
      expect(root.querySelector('.mi-length')?.textContent).toContain('۳۰۵');
    });

    it('replaces the composition when another MI is chosen', async () => {
      const { fixture, root } = setUp({ mode: 'create', mis: [mi, otherMi] });
      await fixture.whenStable();

      selectable(fixture).onMiChange('mi-1');
      await fixture.whenStable();
      selectable(fixture).onMiChange('mi-2');
      await fixture.whenStable();

      expect(findByLabel(root, COPPER)).toBeNull();
      expect(findByLabel(root, 'وزن استاندارد «PVC» (گرم)')).not.toBeNull();
    });

    it('registers the standard BOM for the MI with a weight per line, and closes on success', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();
      selectable(fixture).onMiChange('mi-1');
      selectable(fixture).onActiveChange('true');
      await fixture.whenStable();
      setValue(findByLabel(root, COPPER), '150');
      setValue(findByLabel(root, PAINT), '0.5');
      setValue(findByLabel(root, 'توضیحات'), 'بررسی اولیه');
      await fixture.whenStable();

      const submitted = submit(fixture);
      const request = httpMock.expectOne(POST);
      expect(request.request.body).toEqual({
        manufacturingInstructionId: 'mi-1',
        active: true,
        description: 'بررسی اولیه',
        weights: [
          { componentId: 'component-1', materialId: 'material-1', weight: 150 },
          { componentId: 'component-1', materialId: 'material-2', weight: 0.5 },
        ],
      });
      request.flush({ id: 'bom-2' }, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('refuses, before sending anything, a form with no MI chosen', async () => {
      const { fixture, root, close } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();
      selectable(fixture).onActiveChange('true');
      await fixture.whenStable();

      await submit(fixture);
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.textContent).toContain('روش تولید را انتخاب کنید.');
    });

    it('reports a missing active choice on that field', async () => {
      const { fixture, root, close } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();
      selectable(fixture).onMiChange('mi-1');
      await fixture.whenStable();
      setValue(findByLabel(root, COPPER), '150');
      setValue(findByLabel(root, PAINT), '10');
      await fixture.whenStable();

      await submit(fixture);
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.textContent).toContain('وضعیت فعال بودن را مشخص کنید.');
    });

    it('reports an empty weight on that material’s field', async () => {
      const { fixture, root, close } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();
      selectable(fixture).onMiChange('mi-1');
      selectable(fixture).onActiveChange('true');
      await fixture.whenStable();
      setValue(findByLabel(root, COPPER), '150');
      await fixture.whenStable();

      await submit(fixture);
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(findByLabel(root, PAINT)?.closest('mat-form-field')?.textContent).toContain(
        'وزن را به صورت عدد مثبت وارد کنید.',
      );
    });

    it('says, at the form root, that the MI is gone', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'create', mis: [mi] });
      await fixture.whenStable();
      selectable(fixture).onMiChange('mi-1');
      selectable(fixture).onActiveChange('true');
      await fixture.whenStable();
      setValue(findByLabel(root, COPPER), '150');
      setValue(findByLabel(root, PAINT), '10');
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock
        .expectOne(POST)
        .flush(
          { type: PROBLEM.standardBomManufacturingInstructionNotFound },
          { status: 404, statusText: 'Not Found' },
        );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'این روش تولید دیگر وجود ندارد. فهرست را تازه‌سازی کنید.',
      );
    });
  });

  describe('create mode for one MI (the MI page, and the offer after an MI’s registration)', () => {
    it('names the MI as text, with no picker, its composition already shown', async () => {
      const { fixture, root } = setUp({ mode: 'create', mis: [mi], lockedMiId: 'mi-1' });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain(
        'ثبت آنالیز استاندارد جدید',
      );
      expect(findByLabel(root, 'روش تولید (MI)')).toBeNull();
      expect(root.querySelector('p.mi-name')?.textContent?.replace(/\s+/g, ' ').trim()).toBe(
        'روش تولید (MI): 0001 — کابل شبکه U/UTP 0.42 LEGRAND',
      );
      expect(findByLabel(root, COPPER)).not.toBeNull();
    });

    it('registers the standard BOM for that MI', async () => {
      const { fixture, root, httpMock } = setUp({ mode: 'create', mis: [mi], lockedMiId: 'mi-1' });
      await fixture.whenStable();
      selectable(fixture).onActiveChange('false');
      await fixture.whenStable();
      setValue(findByLabel(root, COPPER), '1');
      setValue(findByLabel(root, PAINT), '2');
      await fixture.whenStable();

      const submitted = submit(fixture);
      const request = httpMock.expectOne(POST);
      expect(request.request.body).toMatchObject({
        manufacturingInstructionId: 'mi-1',
        active: false,
      });
      request.flush({ id: 'bom-2' }, { status: 201, statusText: 'Created' });
      await submitted;
    });
  });

  // Issue #133, for the same MI (MI design): a new standard BOM, which becomes the MI's current one.
  describe('create mode from a similar standard BOM', () => {
    it('opens as the registration form for the source’s MI, every weight pre-filled', async () => {
      const { fixture, root } = setUp({ mode: 'create', mis: [mi], source: standardBom });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain(
        'ثبت آنالیز استاندارد جدید',
      );
      expect(findByLabel(root, 'روش تولید (MI)')).toBeNull();
      expect(root.querySelector('p.mi-name')?.textContent).toContain('0001');
      expect(findByLabel(root, COPPER)?.value).toBe('150');
      expect(findByLabel(root, PAINT)?.value).toBe('10');
      expect(findByLabel(root, 'توضیحات')?.value).toBe('بررسی اولیه');
    });

    it('registers the copy as a new standard BOM of the same MI', async () => {
      const { fixture, close, httpMock } = setUp({
        mode: 'create',
        mis: [mi],
        source: standardBom,
      });
      await fixture.whenStable();

      const submitted = submit(fixture);
      const request = httpMock.expectOne(POST);
      expect(request.request.body).toEqual({
        manufacturingInstructionId: 'mi-1',
        active: true,
        description: 'بررسی اولیه',
        weights: [
          { componentId: 'component-1', materialId: 'material-1', weight: 150 },
          { componentId: 'component-1', materialId: 'material-2', weight: 10 },
        ],
      });
      request.flush({ id: 'bom-2' }, { status: 201, statusText: 'Created' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });
  });

  describe('edit mode', () => {
    it('names its MI as text and pre-fills every weight', async () => {
      const { fixture, root } = setUp({ mode: 'edit', standardBom });
      await fixture.whenStable();

      expect(root.querySelector('app-dialog-head')?.textContent).toContain(
        'ویرایش آنالیز استاندارد 0001',
      );
      expect(findByLabel(root, 'روش تولید (MI)')).toBeNull();
      expect(root.querySelector('p.mi-name')?.textContent).toContain('0001');
      expect(findByLabel(root, COPPER)?.value).toBe('150');
    });

    it('sends the weights, the active flag and the description — never the MI', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', standardBom });
      await fixture.whenStable();
      setValue(findByLabel(root, COPPER), '160');
      await fixture.whenStable();

      const submitted = submit(fixture);
      const request = httpMock.expectOne(PATCH);
      expect(request.request.body).toEqual({
        active: true,
        description: 'بررسی اولیه',
        weights: [
          { componentId: 'component-1', materialId: 'material-1', weight: 160 },
          { componentId: 'component-1', materialId: 'material-2', weight: 10 },
        ],
      });
      request.flush(null, { status: 204, statusText: 'No Content' });
      await submitted;

      expect(close).toHaveBeenCalledWith(true);
    });

    it('says which daily BOMs use the standard BOM and stays open when the edit is refused', async () => {
      const { fixture, root, close, httpMock } = setUp({ mode: 'edit', standardBom });
      await fixture.whenStable();

      const submitted = submit(fixture);
      httpMock
        .expectOne(PATCH)
        .flush(
          recordHasDependentsBody(
            [{ kind: 'daily-bom', count: 2, names: ['ORD-5001', 'ORD-5002'] }],
            'StandardBom',
          ),
          CONFLICT,
        );
      await submitted;
      await fixture.whenStable();

      expect(close).not.toHaveBeenCalled();
      expect(root.querySelector('[role="alert"]')?.textContent).toContain(
        'امکان ویرایش این اطلاعات وجود ندارد، زیرا در ۲ آنالیز روزانه («ORD-5001، ORD-5002») استفاده شده است.',
      );
    });
  });
});
