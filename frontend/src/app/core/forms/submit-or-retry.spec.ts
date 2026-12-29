import { ChangeDetectionStrategy, Component, Directive, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { ControlValueAccessor, NG_VALIDATORS, NG_VALUE_ACCESSOR } from '@angular/forms';
import { disabled, form, FormField, required } from '@angular/forms/signals';
import { describe, expect, it, vi } from 'vitest';

import { submitOrRetry } from './submit-or-retry';

const setUp = (name = 'مس') =>
  TestBed.runInInjectionContext(() =>
    form(signal({ name }), (path) => required(path.name, { message: 'نام را وارد کنید.' })),
  );

// A new one each time: `submit()` writes the field it belongs to onto the error itself.
const refusal = () => ({ kind: 'server', message: 'دوباره تلاش کنید.' });

/** A control that always reports an error of its own, as Material's datepicker does for a closed day. */
@Directive({
  selector: '[appComplaining]',
  providers: [
    { provide: NG_VALUE_ACCESSOR, useExisting: Complaining, multi: true },
    { provide: NG_VALIDATORS, useValue: () => ({ complaint: true }), multi: true },
  ],
})
class Complaining implements ControlValueAccessor {
  writeValue = vi.fn();
  registerOnChange = vi.fn();
  registerOnTouched = vi.fn();
}

@Component({
  imports: [Complaining, FormField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<input appComplaining [formField]="tree.day" />`,
})
class ComplainingHost {
  readonly dayDisabled = signal(true);
  readonly tree = form(signal({ day: 'شنبه' }), (path) =>
    disabled(path.day, () => this.dayDisabled()),
  );
}

describe('submitOrRetry', () => {
  it('sends again after a refusal, with nothing edited', async () => {
    const tree = setUp();
    const action = vi.fn(async () => refusal());

    await submitOrRetry(tree, action);
    expect(tree().errors()).toMatchObject([refusal()]);
    await submitOrRetry(tree, action);

    expect(action).toHaveBeenCalledTimes(2);
  });

  it('sends again after a refusal said under a field', async () => {
    const tree = setUp();
    const action = vi.fn(async () => ({ ...refusal(), fieldTree: tree.name }));

    await submitOrRetry(tree, action);
    await submitOrRetry(tree, action);

    expect(action).toHaveBeenCalledTimes(2);
  });

  it('drops the last refusal once a retry is declined or accepted', async () => {
    const tree = setUp();

    await submitOrRetry(tree, async () => refusal());
    await submitOrRetry(tree, async () => undefined);

    expect(tree().errors()).toEqual([]);
  });

  it('never sends what the form itself refuses, with or without a refusal of the server', async () => {
    const tree = setUp();
    await submitOrRetry(tree, async () => refusal());
    tree.name().value.set('');
    const action = vi.fn(async () => undefined);

    await submitOrRetry(tree, action);

    expect(action).not.toHaveBeenCalled();
    expect(tree.name().touched()).toBe(true);
  });

  describe('while a control reports an error of its own', () => {
    async function refusedOnce() {
      const fixture = TestBed.createComponent(ComplainingHost);
      await fixture.whenStable();
      const { tree, dayDisabled } = fixture.componentInstance;
      const action = vi.fn(async () => refusal());
      await submitOrRetry(tree, action);
      const kinds = tree()
        .errorSummary()
        .map(({ kind }) => kind);
      expect(kinds.sort()).toEqual(['complaint', 'server']);
      return { fixture, tree, dayDisabled, action };
    }

    it('sends again when its field is disabled', async () => {
      const { tree, action } = await refusedOnce();

      await submitOrRetry(tree, action);

      expect(action).toHaveBeenCalledTimes(2);
    });

    it('sends nothing when its field is enabled', async () => {
      const { fixture, tree, dayDisabled, action } = await refusedOnce();
      dayDisabled.set(false);
      await fixture.whenStable();

      await submitOrRetry(tree, action);

      expect(action).toHaveBeenCalledTimes(1);
    });
  });
});
