import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MatCheckboxHarness } from '@angular/material/checkbox/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatFormFieldHarness } from '@angular/material/form-field/testing';
import { MatSelectHarness } from '@angular/material/select/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';

export const squeeze = (text: string | null | undefined): string =>
  text?.replace(/\s+/g, ' ').trim() ?? '';

/** Lets a click's promises — a save, its refusal, its confirmation — run to their end. */
export const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

/** Renders a component of this feature, with what its spec drives it by. */
export function render<T>(
  component: Type<T>,
  { dialogData, inputs = {} }: { dialogData?: unknown; inputs?: Record<string, unknown> } = {},
) {
  const close = vi.fn();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      provideRouter([]),
      ...(dialogData === undefined
        ? []
        : [
            { provide: MatDialogRef, useValue: { close } },
            { provide: MAT_DIALOG_DATA, useValue: dialogData },
          ]),
    ],
  });
  const fixture = TestBed.createComponent(component);
  for (const [name, value] of Object.entries(inputs)) {
    fixture.componentRef.setInput(name, value);
  }
  const root = fixture.nativeElement as HTMLElement;
  const loader = TestbedHarnessEnvironment.loader(fixture);

  const findButton = (name: string): HTMLButtonElement | undefined =>
    Array.from(root.querySelectorAll('button')).find(
      (button) => squeeze(button.getAttribute('aria-label') ?? button.textContent) === name,
    );

  return {
    fixture,
    root,
    close,
    httpMock: TestBed.inject(HttpTestingController),
    findButton,
    /** Presses a button by its accessible name and lets what follows settle. */
    async press(name: string): Promise<void> {
      const button = findButton(name);
      if (button === undefined) {
        throw new Error(`No button «${name}».`);
      }
      button.click();
      await settle();
    },
    async select(label: string): Promise<MatSelectHarness> {
      const field = await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }));
      const select = await field.getControl(MatSelectHarness);
      if (select === null) {
        throw new Error(`«${label}» is no select.`);
      }
      return select;
    },
    async labelFloats(label: string): Promise<boolean> {
      const field = await loader.getHarness(MatFormFieldHarness.with({ floatingLabelText: label }));
      return field.isLabelFloating();
    },
    checkbox: (label: string) => loader.getHarness(MatCheckboxHarness.with({ label })),
    async checkboxLabels(): Promise<string[]> {
      const boxes = await loader.getAllHarnesses(MatCheckboxHarness);
      return Promise.all(boxes.map((box) => box.getLabelText()));
    },
    type(label: string, value: string): void {
      const id = Array.from(root.querySelectorAll('label'))
        .find((element) => squeeze(element.textContent) === label)
        ?.getAttribute('for');
      const input = root.querySelector<HTMLInputElement>(`#${id}`);
      if (input === null) {
        throw new Error(`No field «${label}».`);
      }
      input.value = value;
      input.dispatchEvent(new Event('input'));
    },
    async submit(): Promise<void> {
      root.querySelector('form')?.dispatchEvent(new Event('submit', { cancelable: true }));
      await settle();
    },
    alert: () => squeeze(root.querySelector('[role="alert"]')?.textContent),
  };
}

export type Rendered = ReturnType<typeof render>;

export const NO_CONTENT = { status: 204, statusText: 'No Content' } as const;
