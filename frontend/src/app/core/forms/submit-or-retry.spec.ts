import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { form, required } from '@angular/forms/signals';
import { describe, expect, it, vi } from 'vitest';

import { submitOrRetry } from './submit-or-retry';

const setUp = (name = 'مس') =>
  TestBed.runInInjectionContext(() =>
    form(signal({ name }), (path) => required(path.name, { message: 'نام را وارد کنید.' })),
  );

// A new one each time: `submit()` writes the field it belongs to onto the error itself.
const refusal = () => ({ kind: 'server', message: 'دوباره تلاش کنید.' });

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
});
