import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, FormField } from '@angular/forms/signals';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { RialAmountInput } from './rial-amount-input';

@Component({
  selector: 'app-amount-host',
  imports: [FormField, RialAmountInput],
  template: `<input
    type="text"
    inputmode="numeric"
    [appRialAmount]="on()"
    [formField]="amountForm.amount"
  />`,
})
class AmountHost {
  readonly on = signal(true);
  readonly model = signal({ amount: '' });
  protected readonly amountForm = form(this.model);
}

async function render() {
  const fixture = TestBed.createComponent(AmountHost);
  await fixture.whenStable();
  const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
  // Attached, so that it can hold the focus.
  document.body.append(fixture.nativeElement);
  return {
    fixture,
    input,
    on: fixture.componentInstance.on,
    amount: () => fixture.componentInstance.model().amount,
    async type(value: string, caret = value.length) {
      input.value = value;
      input.setSelectionRange(caret, caret);
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await fixture.whenStable();
    },
    /** What the browser announces before it deletes; the deletion itself is the browser's. */
    aboutToDelete(text: string, caret: number, inputType: string) {
      input.value = text;
      input.focus();
      input.setSelectionRange(caret, caret);
      const event = new InputEvent('beforeinput', { inputType, cancelable: true });
      input.dispatchEvent(event);
      return event;
    },
  };
}

describe('RialAmountInput', () => {
  let host: Awaited<ReturnType<typeof render>>;

  beforeEach(async () => {
    host = await render();
  });
  afterEach(() => host.fixture.nativeElement.remove());

  it('groups what is typed and stores the grouped text in the model', async () => {
    await host.type('125000000');

    expect(host.input.value).toBe('۱۲۵٬۰۰۰٬۰۰۰');
    expect(host.amount()).toBe('۱۲۵٬۰۰۰٬۰۰۰');
  });

  it('groups a pasted Latin, comma-grouped amount', async () => {
    await host.type('1,250,000');

    expect(host.input.value).toBe('۱٬۲۵۰٬۰۰۰');
    expect(host.amount()).toBe('۱٬۲۵۰٬۰۰۰');
  });

  it('keeps the caret among the digits', async () => {
    host.input.focus();

    await host.type('۱۲۳۴۵', 4);

    expect(host.input.selectionStart).toBe(5);
    expect(host.input.selectionEnd).toBe(5);
  });

  it('never takes the focus', async () => {
    await host.type('125000000');

    expect(document.activeElement).not.toBe(host.input);
  });

  it('leaves non-numeric text as typed', async () => {
    await host.type('12.5');

    expect(host.input.value).toBe('12.5');
    expect(host.amount()).toBe('12.5');
  });

  it('Backspace right after a separator deletes the digit before it', () => {
    const event = host.aboutToDelete('۱٬۰۰۰', 2, 'deleteContentBackward');

    expect(host.input.selectionStart).toBe(1);
    expect(event.defaultPrevented).toBe(false);
  });

  it('Delete right before a separator deletes the digit after it', () => {
    const event = host.aboutToDelete('۱٬۰۰۰', 1, 'deleteContentForward');

    expect(host.input.selectionStart).toBe(2);
    expect(event.defaultPrevented).toBe(false);
  });

  it('lets a separator in non-numeric text be deleted, since it would not come back', () => {
    host.aboutToDelete('٬۱a', 1, 'deleteContentBackward');

    expect(host.input.selectionStart).toBe(1);
  });

  it('does nothing while switched off, and groups the text once switched on', async () => {
    host.on.set(false);
    await host.fixture.whenStable();
    await host.type('1000');
    expect(host.input.value).toBe('1000');

    host.on.set(true);
    await host.fixture.whenStable();

    expect(host.input.value).toBe('۱٬۰۰۰');
    expect(host.amount()).toBe('۱٬۰۰۰');
  });

  it('waits for an input method to finish composing, then groups', async () => {
    host.input.value = '1000';
    host.input.dispatchEvent(new InputEvent('input', { bubbles: true, isComposing: true }));
    await host.fixture.whenStable();
    expect(host.input.value).toBe('1000');

    host.input.dispatchEvent(new CompositionEvent('compositionend', { bubbles: true }));
    await host.fixture.whenStable();
    expect(host.input.value).toBe('۱٬۰۰۰');
    expect(host.amount()).toBe('۱٬۰۰۰');
  });
});
