import {
  booleanAttribute,
  Directive,
  effect,
  ElementRef,
  inject,
  input,
  untracked,
} from '@angular/core';

import { groupDigits, THOUSANDS_SEPARATOR } from './grouped-digits';

/** What this directive leaves in a field holding a whole number. */
const GROUPED_AMOUNT = /^[۰-۹٬]+$/;

/**
 * Groups a Rial amount's digits in threes, in Persian digits, while it is typed («۱۲۵٬۰۰۰٬۰۰۰»), so
 * nobody has to count zeros. Put `appRialAmount` on the text input of an amount; bind it to a boolean
 * where the same input sometimes holds something else (a percentage).
 *
 * It only rewrites the native input's text and caret: the label, the accessible name and the form
 * binding stay the field's own. After rewriting it dispatches `input` again, so `[formField]` stores
 * the text that is shown whichever of the two listeners ran first; that second event finds the text
 * already grouped, which ends it. Text that isn't a whole number is left as typed, for the field's
 * validation to explain.
 *
 * What a field opens with is the model's to format (`formatPersianNumber`), not this directive's.
 */
@Directive({
  selector: 'input[appRialAmount]',
  host: {
    '(input)': 'onInput($event)',
    '(compositionend)': 'onCompositionEnd()',
    '(beforeinput)': 'onBeforeInput($event)',
  },
})
export class RialAmountInput {
  readonly enabled = input(true, { alias: 'appRialAmount', transform: booleanAttribute });

  private readonly element = inject<ElementRef<HTMLInputElement>>(ElementRef).nativeElement;

  constructor() {
    let wasEnabled = true;
    effect(() => {
      const enabled = this.enabled();
      if (enabled && !wasEnabled) {
        untracked(() => this.regroup());
      }
      wasEnabled = enabled;
    });
  }

  protected onInput(event: Event): void {
    // Rewriting the text mid-composition would break the input method's own editing of it.
    if (this.enabled() && !(event as InputEvent).isComposing) {
      this.regroup();
    }
  }

  /** The last `input` of a composition is still marked as composing, so its text is grouped here. */
  protected onCompositionEnd(): void {
    if (this.enabled()) {
      this.regroup();
    }
  }

  /**
   * A separator deleted alone would come straight back, so Backspace and Delete beside one step over
   * it first and delete the digit behind it. Only in a grouped amount: elsewhere it stays deleted.
   */
  protected onBeforeInput(event: Event): void {
    const { value, selectionStart: caret, selectionEnd } = this.element;
    if (
      !this.enabled() ||
      caret === null ||
      caret !== selectionEnd ||
      !GROUPED_AMOUNT.test(value)
    ) {
      return;
    }
    const { inputType } = event as InputEvent;
    if (inputType === 'deleteContentBackward' && value[caret - 1] === THOUSANDS_SEPARATOR) {
      this.element.setSelectionRange(caret - 1, caret - 1);
    } else if (inputType === 'deleteContentForward' && value[caret] === THOUSANDS_SEPARATOR) {
      this.element.setSelectionRange(caret + 1, caret + 1);
    }
  }

  private regroup(): void {
    const { value, selectionStart } = this.element;
    const { text, caret } = groupDigits(value, selectionStart ?? value.length);
    if (text === value) {
      return;
    }
    this.element.value = text;
    this.element.dispatchEvent(new Event('input', { bubbles: true }));
    // Setting a selection can focus the input in some browsers; only a focused one has a caret.
    if (document.activeElement === this.element) {
      this.element.setSelectionRange(caret, caret);
    }
  }
}
