import { untracked, WritableSignal } from '@angular/core';
import { FieldTree, submit, TreeValidationResult } from '@angular/forms/signals';

/**
 * `submit()`, letting a refused save be tried again as it is.
 *
 * Signal Forms counts what the server refused as an error of the form until the model changes, and
 * does not submit an invalid form — so after «دوباره تلاش کنید» a second press sent nothing. Where
 * every error is the server's (`kind: 'server'`, as each `server-errors.ts` makes them) the form's
 * own rules are met, and this sends again; the form-level refusal is cleared first, so one that no
 * longer holds does not stay on screen.
 *
 * A field that is disabled, hidden or read-only doesn't count against the form, yet `errorSummary()`
 * still lists what its control reports, such as a datepicker's closed day. Those are left out here.
 */
export function submitOrRetry<T extends object>(
  form: FieldTree<T>,
  action: (form: FieldTree<T>) => Promise<TreeValidationResult>,
): Promise<boolean> {
  return untracked(() => {
    const state = form();
    const errors = state.errorSummary().filter(({ fieldTree }) => {
      const field = fieldTree();
      return !field.disabled() && !field.hidden() && !field.readonly();
    });
    const retry = errors.length > 0 && errors.every(({ kind }) => kind === 'server');
    if (retry && !state.submitting()) {
      // The same values in a new object: what clears the errors a submission left on the form.
      (state.value as WritableSignal<T>).update((value) => ({ ...value }));
    }
    return submit(form, { action, ignoreValidators: retry ? 'all' : 'pending' });
  });
}
