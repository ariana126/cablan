import { DOCUMENT } from '@angular/common';
import { DestroyRef, EnvironmentProviders, inject, provideAppInitializer } from '@angular/core';

/**
 * Stops the mouse wheel from changing a number field's value, everywhere in the app (issue #144).
 *
 * A browser steps a focused `<input type="number">` when the wheel turns over it, so a visitor
 * scrolling a form past the field they just filled silently changes what they typed. Registered
 * once in `app.config.ts`, a single document-level listener covers every number field the app has
 * or will have — no per-form directive for a new form to forget.
 *
 * **Blur, never `preventDefault`.** Letting go of the field is what makes the browser not step it,
 * and the wheel itself is left alone, so the page or the dialog behind the field still scrolls.
 * The listener is passive and in the capture phase, so no component can stop it first and it never
 * delays scrolling. Typing and the arrow keys never meet it: only `wheel` is listened to.
 *
 * Enabled or disabled makes no difference to the rule: a disabled field cannot hold focus, so the
 * browser never steps it in the first place, and the rule only ever acts on the focused field.
 */
export function provideNumberInputWheelGuard(): EnvironmentProviders {
  return provideAppInitializer(() => {
    const document = inject(DOCUMENT);
    const letGoOfFocusedNumberField = (event: WheelEvent): void => {
      const target = event.target;
      if (
        target instanceof HTMLInputElement &&
        target.type === 'number' &&
        target === document.activeElement
      ) {
        target.blur();
      }
    };
    const options: AddEventListenerOptions = { capture: true, passive: true };
    document.addEventListener('wheel', letGoOfFocusedNumberField, options);
    inject(DestroyRef).onDestroy(() =>
      document.removeEventListener('wheel', letGoOfFocusedNumberField, options),
    );
  });
}
