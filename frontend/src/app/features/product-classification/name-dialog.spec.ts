import { HttpErrorResponse } from '@angular/common/http';
import { of, throwError } from 'rxjs';
import { describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { NameDialog, NameDialogData } from './name-dialog';
import { render, squeeze } from './testing/render';
import { answerProductChanges, UNCONFIRMED } from './testing/unconfirmed-change';

const refusal = (error: unknown) => throwError(() => new HttpErrorResponse({ status: 409, error }));

async function setUp(save: NameDialogData['save'], name = 'مس') {
  const rendered = render(NameDialog, {
    dialogData: { heading: 'تغییر نام مقدار مس', label: 'نام مقدار', name, save },
  });
  await rendered.fixture.whenStable();
  return rendered;
}

describe('NameDialog', () => {
  it('saves the trimmed name and closes with what the save answered', async () => {
    const save = vi.fn(() => of('v9'));
    const { root, type, submit, close } = await setUp(save, '');

    expect(squeeze(root.querySelector('h2')?.textContent)).toBe('تغییر نام مقدار مس');
    type('نام مقدار', '  آلومینیوم ');
    await submit();

    expect(save).toHaveBeenCalledWith('آلومینیوم', false);
    expect(close).toHaveBeenCalledWith({ answer: 'v9' });
  });

  it('refuses an empty name under its field, sending nothing', async () => {
    const save = vi.fn(() => of(undefined));
    const { root, type, submit, fixture } = await setUp(save);

    type('نام مقدار', '  ');
    await submit();
    await fixture.whenStable();

    expect(squeeze(root.querySelector('mat-error')?.textContent)).toBe('نام را وارد کنید.');
    expect(save).not.toHaveBeenCalled();
  });

  it('sends nothing when the name stays', async () => {
    const save = vi.fn(() => of(undefined));
    const { submit, close } = await setUp(save);

    await submit();

    expect(save).not.toHaveBeenCalled();
    expect(close).toHaveBeenCalledWith(undefined);
  });

  it('saves a rename that changes products once confirmed', async () => {
    const save = vi.fn((_: string, confirmed: boolean) =>
      confirmed ? of(undefined) : refusal(UNCONFIRMED),
    );
    const { type, submit, close } = await setUp(save);
    answerProductChanges(true);

    type('نام مقدار', 'مسی');
    await submit();

    expect(save.mock.calls).toEqual([
      ['مسی', false],
      ['مسی', true],
    ]);
    expect(close).toHaveBeenCalledWith({ answer: undefined });
  });

  it('stays open with the name typed when the change is declined', async () => {
    const { type, submit, close, root } = await setUp(() => refusal(UNCONFIRMED));
    answerProductChanges(false);

    type('نام مقدار', 'مسی');
    await submit();

    expect(close).not.toHaveBeenCalled();
    expect(root.querySelector('input')?.value).toBe('مسی');
    expect(root.querySelector('[role="alert"]')).toBeNull();
  });

  it('sends the same name again after a failure, with nothing edited', async () => {
    const save = vi
      .fn<NameDialogData['save']>()
      .mockReturnValueOnce(throwError(() => new HttpErrorResponse({ status: 500 })))
      .mockReturnValueOnce(of(undefined));
    const { type, submit, close } = await setUp(save);
    type('نام مقدار', 'مسی');

    await submit();
    await submit();

    expect(save).toHaveBeenCalledTimes(2);
    expect(close).toHaveBeenCalledWith({ answer: undefined });
  });

  it('says in the alert why a name was refused, and keeps it', async () => {
    const { type, submit, alert, root, fixture } = await setUp(() =>
      refusal({ type: PROBLEM.productAttributeValueNameTaken, name: 'CCA' }),
    );

    type('نام مقدار', 'CCA');
    await submit();
    await fixture.whenStable();

    expect(alert()).toContain('این ویژگی مقدار دیگری با نام «CCA» دارد.');
    expect(root.querySelector('input')?.value).toBe('CCA');
  });
});
