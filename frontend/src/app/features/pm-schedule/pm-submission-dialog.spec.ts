import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { PmSubmissionDialog, PmSubmissionDialogData } from './pm-submission-dialog';

const DATA: PmSubmissionDialogData = {
  equipment: { id: 'e1', name: 'اکسترودر 1' },
  items: [
    {
      planItemId: 'p1',
      activityName: 'تعویض روغن',
      dueDate: '2026-09-23',
      notes: 'فیلتر هم تعویض شد',
      operatingHours: 1250,
    },
    {
      planItemId: 'p2',
      activityName: 'بررسی تابلو برق',
      dueDate: '2026-09-25',
      notes: '',
      operatingHours: null,
    },
  ],
  submissionId: 's-1',
  resumed: false,
};

const SUBMIT = { method: 'POST', url: '/api/equipment/e1/pm-executions' };

const recorded = (planItemId: string, activityName: string) => ({
  planItemId,
  activityName,
  outcome: 'recorded',
  executionId: `x-${planItemId}`,
  dueDate: '2026-09-23',
  problemType: null,
});

const refused = (planItemId: string, activityName: string | null, problemType: string) => ({
  planItemId,
  activityName,
  outcome: 'refused',
  executionId: null,
  dueDate: null,
  problemType,
});

async function setUp(data: PmSubmissionDialogData = DATA) {
  const close = vi.fn();
  const keydown = new Subject<KeyboardEvent>();
  const backdropClick = new Subject<MouseEvent>();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: MatDialogRef,
        useValue: { close, keydownEvents: () => keydown, backdropClick: () => backdropClick },
      },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(PmSubmissionDialog);
  await fixture.whenStable();
  return {
    fixture,
    close,
    keydown,
    backdropClick,
    root: fixture.nativeElement as HTMLElement,
    httpMock: TestBed.inject(HttpTestingController),
  };
}

type Context = Awaited<ReturnType<typeof setUp>>;

const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() ?? '';

const buttonNamed = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll('button')).find((button) => clean(button.textContent) === name);

const buttonNames = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('button')).map((button) => clean(button.textContent));

/** The answer is handled a promise later than the flush, so a macrotask passes before the check. */
async function settle({ fixture }: Context) {
  await new Promise((resolve) => setTimeout(resolve));
  await fixture.whenStable();
}

async function answer(context: Context, results: object[]) {
  const request = context.httpMock.expectOne(SUBMIT);
  request.flush({ results });
  await settle(context);
  return request.request.body;
}

async function fail(context: Context, body: object, status: number) {
  context.httpMock.expectOne(SUBMIT).flush(body, { status, statusText: 'Refused' });
  await settle(context);
}

async function click(context: Context, name: string) {
  buttonNamed(context.root, name)?.click();
  await context.fixture.whenStable();
}

const resultItems = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('.result')).map((item) => clean(item.textContent));

describe('PmSubmissionDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('sends every ticked item with its notes and hours under the submission id as it opens', async () => {
    const context = await setUp();

    const body = await answer(context, [
      recorded('p1', 'تعویض روغن'),
      recorded('p2', 'بررسی تابلو برق'),
    ]);

    expect(body).toEqual({
      submissionId: 's-1',
      items: [
        { planItemId: 'p1', notes: 'فیلتر هم تعویض شد', operatingHours: 1250 },
        { planItemId: 'p2' },
      ],
    });
  });

  it('names the equipment, and lists the items while they are on their way, nothing to press', async () => {
    const context = await setUp();

    expect(clean(context.root.querySelector('h2')?.textContent)).toBe('ثبت انجام کارهای PM');
    expect(context.root.textContent).toContain('اکسترودر 1');
    expect(context.root.textContent).toContain('تعویض روغن');
    expect(buttonNamed(context.root, 'بستن')).toBeUndefined();
    await answer(context, [recorded('p1', 'تعویض روغن'), recorded('p2', 'بررسی تابلو برق')]);
  });

  it('lists recorded and refused items with the reason', async () => {
    const context = await setUp();

    await answer(context, [
      recorded('p1', 'تعویض روغن'),
      refused('p2', 'بررسی تابلو برق', 'pm-plan-item-deactivated'),
    ]);

    expect(resultItems(context.root)).toEqual([
      'تعویض روغن ثبت شد',
      'بررسی تابلو برق ثبت نشد «بررسی تابلو برق» در برنامهٔ «اکسترودر 1» فعال نیست.',
    ]);
    expect(buttonNames(context.root)).toEqual(['بستن']);
  });

  it.each([
    ['pm-plan-item-not-found', 'این کار دیگر در برنامهٔ «اکسترودر 1» نیست.'],
    ['equipment-retired', '«اکسترودر 1» کنار گذاشته شده است؛ ثبت انجام ممکن نیست.'],
    ['pm-occurrence-already-recorded', 'انجام این موعد پیش‌تر ثبت شده است.'],
  ])('words the refusal %s', async (problemType, reason) => {
    const context = await setUp();

    await answer(context, [recorded('p1', 'تعویض روغن'), refused('p2', null, problemType)]);

    expect(resultItems(context.root)[1]).toBe(`بررسی تابلو برق ثبت نشد ${reason}`);
  });

  it('closes with what was recorded, settled', async () => {
    const context = await setUp();
    await answer(context, [
      recorded('p1', 'تعویض روغن'),
      refused('p2', 'بررسی تابلو برق', 'pm-plan-item-deactivated'),
    ]);

    await click(context, 'بستن');

    expect(context.close).toHaveBeenCalledWith({ sent: true, recorded: ['p1'], settled: true });
  });

  it('offers to send the same submission again when no answer came, which is safe', async () => {
    const context = await setUp();
    await fail(context, {}, 503);

    expect(clean(context.root.querySelector('[role="alert"]')?.textContent)).toContain(
      'پاسخ ثبت از سرور نرسید.',
    );
    expect(buttonNames(context.root)).toEqual(['انصراف', 'ارسال دوباره']);

    await click(context, 'ارسال دوباره');
    const body = await answer(context, [
      recorded('p1', 'تعویض روغن'),
      recorded('p2', 'بررسی تابلو برق'),
    ]);

    expect(body.submissionId).toBe('s-1');
    expect(resultItems(context.root)).toHaveLength(2);
  });

  it('closes unsettled when it is left after no answer came', async () => {
    const context = await setUp();
    await fail(context, {}, 0);

    await click(context, 'انصراف');

    expect(context.close).toHaveBeenCalledWith({ sent: true, recorded: [], settled: false });
  });

  it.each([
    [
      'a mismatched submission',
      { type: PROBLEM.pmSubmissionMismatch, status: 409 },
      409,
      'این ثبت پیش از این برای تجهیز یا ثبت کنندهٔ دیگری فرستاده شده است.',
    ],
    [
      'a role that may not record',
      { title: 'Forbidden' },
      403,
      'شما اجازهٔ ثبت انجام کارهای PM را ندارید.',
    ],
    [
      'an unknown equipment',
      { type: PROBLEM.entityNotFound, status: 404 },
      404,
      '«اکسترودر 1» دیگر وجود ندارد.',
    ],
  ])(
    'shows a refusal of the whole submission (%s) in its alert, with «بستن» only',
    async (_, body, status, message) => {
      const context = await setUp();
      await fail(context, body, status);

      expect(clean(context.root.querySelector('[role="alert"]')?.textContent)).toContain(message);
      expect(buttonNames(context.root)).toEqual(['بستن']);
      await click(context, 'بستن');
      expect(context.close).toHaveBeenCalledWith({ sent: true, recorded: [], settled: true });
    },
  );

  it('ignores Escape and a click outside while the submission is on its way, and closes on them after', async () => {
    const context = await setUp();

    context.keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    context.backdropClick.next(new MouseEvent('click'));
    expect(context.close).not.toHaveBeenCalled();

    await answer(context, [recorded('p1', 'تعویض روغن'), recorded('p2', 'بررسی تابلو برق')]);
    context.keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(context.close).toHaveBeenCalledWith({
      sent: true,
      recorded: ['p1', 'p2'],
      settled: true,
    });
  });

  it('says, when reopened on a submission that got no answer, that nothing is recorded twice', async () => {
    const context = await setUp({ ...DATA, resumed: true });

    expect(context.root.querySelector('.dialog-notice')?.textContent).toContain(
      'هیچ کاری دو بار ثبت نمی‌شود',
    );
    await answer(context, [recorded('p1', 'تعویض روغن'), recorded('p2', 'بررسی تابلو برق')]);
  });
});
