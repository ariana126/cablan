import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { describe, expect, it, vi } from 'vitest';

import { StandardWeightsDialog, StandardWeightsDialogData } from './standard-weights-dialog';

/** Two standard BOMs of the MI; one material added to «مغزی», one with a new «زره». */
const data: StandardWeightsDialogData = {
  standardBoms: [
    { id: 'sb-1', registeredAt: '2026-12-01T08:00:00.000Z' },
    { id: 'sb-2', registeredAt: '2026-12-02T09:15:00.000Z' },
  ],
  lines: [
    { componentId: 'core', componentName: 'مغزی', materialId: 'tin', materialName: 'قلع' },
    { componentId: 'armour', componentName: 'زره', materialId: 'steel', materialName: 'فولاد' },
  ],
};

/** A standard BOM is named by when it was registered, on Tehran's clock, in Persian digits. */
const LABELS = [
  'وزن استاندارد قلع جز مغزی آنالیز استاندارد ۱۴۰۵/۰۹/۱۰ ۱۱:۳۰',
  'وزن استاندارد قلع جز مغزی آنالیز استاندارد ۱۴۰۵/۰۹/۱۱ ۱۲:۴۵',
  'وزن استاندارد فولاد جز زره آنالیز استاندارد ۱۴۰۵/۰۹/۱۰ ۱۱:۳۰',
  'وزن استاندارد فولاد جز زره آنالیز استاندارد ۱۴۰۵/۰۹/۱۱ ۱۲:۴۵',
];

function setUp() {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      { provide: MatDialogRef, useValue: { close } },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(StandardWeightsDialog);
  return { fixture, close, root: fixture.nativeElement as HTMLElement };
}

/** The `mat-form-field` whose `mat-label` reads exactly `label` — how the acceptance suite finds it. */
function fieldLabelled(root: HTMLElement, label: string): HTMLElement | undefined {
  return Array.from(root.querySelectorAll<HTMLElement>('mat-form-field')).find(
    (field) => field.querySelector('mat-label')?.textContent?.trim() === label,
  );
}

/** The input a field's `<label for>` names. */
function inputLabelled(root: HTMLElement, label: string): HTMLInputElement | null {
  const id = fieldLabelled(root, label)?.querySelector('label')?.getAttribute('for');
  return id ? root.querySelector<HTMLInputElement>(`input[id="${id}"]`) : null;
}

function type(root: HTMLElement, label: string, value: string): void {
  const input = inputLabelled(root, label);
  if (!input) {
    throw new Error(`no input labelled ${label}`);
  }
  input.value = value;
  input.dispatchEvent(new Event('input'));
}

function buttonWithText(root: HTMLElement, text: string): HTMLButtonElement | undefined {
  return Array.from(root.querySelectorAll<HTMLButtonElement>('button')).find(
    (button) => button.textContent?.trim() === text,
  );
}

async function pressContinue(fixture: { whenStable(): Promise<unknown> }, root: HTMLElement) {
  buttonWithText(root, 'ادامه')?.click();
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

const errorOf = (root: HTMLElement, label: string): string | undefined =>
  fieldLabelled(root, label)?.querySelector('mat-error')?.textContent?.trim();

describe('StandardWeightsDialog', () => {
  it('is titled «وزن استاندارد مواد اولیه تازه», with «انصراف» and «ادامه»', async () => {
    const { fixture, root } = setUp();
    await fixture.whenStable();

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('وزن استاندارد مواد اولیه تازه');
    expect(buttonWithText(root, 'انصراف')).toBeDefined();
    expect(buttonWithText(root, 'ادامه')?.type).toBe('submit');
  });

  it('asks one weight per added material and standard BOM, each labelled by all three', async () => {
    const { fixture, root } = setUp();
    await fixture.whenStable();

    const labels = Array.from(root.querySelectorAll('mat-form-field mat-label')).map((label) =>
      label.textContent?.trim(),
    );
    expect(labels).toEqual(LABELS);
    for (const label of LABELS) {
      expect(inputLabelled(root, label)?.getAttribute('inputmode')).toBe('decimal');
    }
  });

  it('refuses «ادامه» while a weight is empty, saying so on that field, and stays open', async () => {
    const { fixture, close, root } = setUp();
    await fixture.whenStable();
    type(root, LABELS[0], '20');
    type(root, LABELS[2], '35');
    type(root, LABELS[3], '40');
    await fixture.whenStable();

    await pressContinue(fixture, root);

    expect(close).not.toHaveBeenCalled();
    expect(errorOf(root, LABELS[1])).toBe('وزن استاندارد را وارد کنید.');
    expect(errorOf(root, LABELS[0])).toBeUndefined();
    expect(buttonWithText(root, 'ادامه')?.disabled).toBe(false);
  });

  it.each(['0', '-3', 'بیست'])(
    'refuses a weight that is not a positive number (%s)',
    async (value) => {
      const { fixture, close, root } = setUp();
      await fixture.whenStable();
      LABELS.forEach((label) => type(root, label, '10'));
      type(root, LABELS[0], value);
      await fixture.whenStable();

      await pressContinue(fixture, root);

      expect(close).not.toHaveBeenCalled();
      expect(errorOf(root, LABELS[0])).toBe('وزن استاندارد را وارد کنید.');
    },
  );

  it('closes with a weight per added line and standard BOM, Persian digits read as numbers', async () => {
    const { fixture, close, root } = setUp();
    await fixture.whenStable();
    type(root, LABELS[0], '۲۰٫۵');
    type(root, LABELS[1], '25');
    type(root, LABELS[2], ' 35 ');
    type(root, LABELS[3], '40.25');
    await fixture.whenStable();

    await pressContinue(fixture, root);

    expect(close).toHaveBeenCalledWith([
      { standardBomId: 'sb-1', componentId: 'core', materialId: 'tin', weight: 20.5 },
      { standardBomId: 'sb-2', componentId: 'core', materialId: 'tin', weight: 25 },
      { standardBomId: 'sb-1', componentId: 'armour', materialId: 'steel', weight: 35 },
      { standardBomId: 'sb-2', componentId: 'armour', materialId: 'steel', weight: 40.25 },
    ]);
  });

  it('closes with nothing on «انصراف»', async () => {
    const { fixture, close, root } = setUp();
    await fixture.whenStable();

    buttonWithText(root, 'انصراف')?.click();

    expect(close).toHaveBeenCalledWith(undefined);
  });
});
