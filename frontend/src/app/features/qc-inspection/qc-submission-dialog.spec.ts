import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { PROBLEM } from '../../core/http/problem-details';
import { QcSubmissionDialog, QcSubmissionDialogData } from './qc-submission-dialog';

const DATA: QcSubmissionDialogData = {
  equipment: { id: 'e1', name: 'اکسترودر 1' },
  activities: [
    { activityId: 'q1', activityName: 'بازرسی ابعادی', result: 'issue', notes: 'خراش جزئی' },
    { activityId: 'q2', activityName: 'بازرسی ظاهری', result: 'ok', notes: '' },
  ],
  submission: { submissionId: 's-1', trackingNumber: '' },
};

/** The same activities, reopened on a submission whose earlier sending got no answer. */
const PENDING: QcSubmissionDialogData = {
  ...DATA,
  submission: { submissionId: 's-1', trackingNumber: 'TR-100' },
};

const SUBMIT = { method: 'POST', url: '/api/qc-equipment/e1/executions' };

const recorded = (activityId: string, activityName: string) => ({
  activityId,
  activityName,
  outcome: 'recorded',
  executionId: `x-${activityId}`,
  problemType: null,
});

const notAssigned = (activityId: string, activityName: string) => ({
  activityId,
  activityName,
  outcome: 'refused',
  executionId: null,
  problemType: 'qc-activity-not-assigned',
});

async function setUp(data: QcSubmissionDialogData = DATA) {
  const close = vi.fn();
  const keydown = new Subject<KeyboardEvent>();
  const backdropClick = new Subject<MouseEvent>();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: MatDialogRef,
        useValue: {
          close,
          disableClose: true,
          keydownEvents: () => keydown,
          backdropClick: () => backdropClick,
        },
      },
      { provide: MAT_DIALOG_DATA, useValue: data },
    ],
  });
  const fixture = TestBed.createComponent(QcSubmissionDialog);
  await fixture.whenStable();
  const root = fixture.nativeElement as HTMLElement;
  return {
    fixture,
    close,
    keydown,
    backdropClick,
    root,
    httpMock: TestBed.inject(HttpTestingController),
  };
}

type Context = Awaited<ReturnType<typeof setUp>>;

const buttonNamed = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll('button')).find(
    (button) => (button.getAttribute('aria-label') ?? button.textContent?.trim()) === name,
  );

const buttonNames = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('button')).map(
    (button) => button.getAttribute('aria-label') ?? button.textContent?.trim(),
  );

function trackingNumberField(root: HTMLElement): HTMLInputElement {
  const label = Array.from(root.querySelectorAll('label')).find((candidate) =>
    candidate.textContent?.trim().startsWith('شماره ردیابی'),
  );
  return root.querySelector<HTMLInputElement>(`#${label?.getAttribute('for')}`)!;
}

async function typeTrackingNumber({ fixture, root }: Context, value: string) {
  const input = trackingNumberField(root);
  input.value = value;
  input.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

async function submit(context: Context, trackingNumber = 'TR-100') {
  await typeTrackingNumber(context, trackingNumber);
  buttonNamed(context.root, 'ثبت')?.click();
  await context.fixture.whenStable();
}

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

async function click(context: Context, name: string) {
  buttonNamed(context.root, name)?.click();
  await context.fixture.whenStable();
}

const resultItems = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('.result')).map((item) =>
    item.textContent?.replace(/\s+/g, ' ').trim(),
  );

describe('QcSubmissionDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('names the equipment, lists the chosen activities and asks for the tracking number', async () => {
    const { root } = await setUp();

    expect(root.querySelector('h2')?.textContent?.trim()).toBe('اکسترودر 1');
    expect(root.textContent).toContain('بازرسی ابعادی');
    expect(root.textContent).toContain('بازرسی ظاهری');
    expect(trackingNumberField(root)).not.toBeNull();
    expect(buttonNames(root)).toEqual(['انصراف', 'ثبت']);
  });

  it('shows the result of each activity beside its name, before anything is sent', async () => {
    const { root } = await setUp();

    expect(
      Array.from(root.querySelectorAll('.activities__item')).map((item) =>
        Array.from(item.querySelectorAll('span')).map((span) => span.textContent?.trim()),
      ),
    ).toEqual([
      ['بازرسی ابعادی', 'ایراد داشت', 'خراش جزئی'],
      ['بازرسی ظاهری', 'مشکلی نبود'],
    ]);
  });

  it.each([
    ['empty', ''],
    ['only spaces', '   '],
  ])('refuses an %s tracking number on the field, sending nothing', async (_, value) => {
    const context = await setUp();

    await submit(context, value);

    expect(context.root.querySelector('mat-error')?.textContent?.trim()).toBe(
      'شماره ردیابی را وارد کنید.',
    );
  });

  it('sends every chosen activity with its result and notes, one tracking number and the submission id', async () => {
    const context = await setUp();

    await submit(context);
    const body = await answer(context, [
      recorded('q1', 'بازرسی ابعادی'),
      recorded('q2', 'بازرسی ظاهری'),
    ]);

    expect(body).toEqual({
      submissionId: 's-1',
      trackingNumber: 'TR-100',
      activities: [
        { activityId: 'q1', result: 'issue', notes: 'خراش جزئی' },
        { activityId: 'q2', result: 'ok' },
      ],
    });
  });

  it('shows each activity as recorded, and offers only «بستن»', async () => {
    const context = await setUp();

    await submit(context);
    await answer(context, [recorded('q1', 'بازرسی ابعادی'), recorded('q2', 'بازرسی ظاهری')]);

    expect(resultItems(context.root)).toEqual(['بازرسی ابعادی ثبت شد', 'بازرسی ظاهری ثبت شد']);
    expect(context.root.querySelector('[role="status"]')?.textContent).toContain('ثبت شد');
    expect(buttonNames(context.root)).toEqual(['بستن']);
  });

  it('closes with what was recorded', async () => {
    const context = await setUp();
    await submit(context);
    await answer(context, [recorded('q1', 'بازرسی ابعادی'), notAssigned('q2', 'بازرسی ظاهری')]);

    await click(context, 'بستن');

    expect(context.close).toHaveBeenCalledWith({
      sent: true,
      recorded: ['q1'],
      settled: true,
      trackingNumber: 'TR-100',
    });
  });

  it('says why an activity was refused, and offers to send the same submission again', async () => {
    const context = await setUp();
    await submit(context);
    const first = await answer(context, [
      recorded('q1', 'بازرسی ابعادی'),
      notAssigned('q2', 'بازرسی ظاهری'),
    ]);

    expect(resultItems(context.root)).toEqual([
      'بازرسی ابعادی ثبت شد',
      'بازرسی ظاهری ثبت نشد "بازرسی ظاهری" به "اکسترودر 1" تخصیص داده نشده است.',
    ]);
    expect(buttonNames(context.root)).toEqual(['بستن', 'ارسال دوباره']);

    await click(context, 'ارسال دوباره');
    const second = await answer(context, [
      recorded('q1', 'بازرسی ابعادی'),
      recorded('q2', 'بازرسی ظاهری'),
    ]);

    expect(second).toEqual(first);
    expect(resultItems(context.root)).toEqual(['بازرسی ابعادی ثبت شد', 'بازرسی ظاهری ثبت شد']);
  });

  it('locks the tracking number once the submission is sent', async () => {
    const context = await setUp();
    await submit(context);
    await answer(context, [recorded('q1', 'بازرسی ابعادی'), notAssigned('q2', 'بازرسی ظاهری')]);

    expect(trackingNumberField(context.root).readOnly).toBe(true);
  });

  it('names a refused activity that no longer exists by what was chosen', async () => {
    const context = await setUp();
    await submit(context);
    await answer(context, [
      recorded('q1', 'بازرسی ابعادی'),
      {
        ...notAssigned('q2', 'بازرسی ظاهری'),
        activityName: null,
        problemType: 'qc-activity-not-found',
      },
    ]);

    expect(resultItems(context.root)[1]).toBe(
      'بازرسی ظاهری ثبت نشد این فعالیت QC دیگر وجود ندارد.',
    );
  });

  it('offers to send the same submission again when no answer came', async () => {
    const context = await setUp();
    await submit(context);
    const first = context.httpMock.expectOne(SUBMIT);
    first.error(new ProgressEvent('error'), { status: 0 });
    await settle(context);

    expect(context.root.querySelector('[role="alert"]')?.textContent).toContain(
      'پاسخ ثبت از سرور نرسید.',
    );
    expect(trackingNumberField(context.root).readOnly).toBe(true);
    expect(buttonNames(context.root)).toEqual(['انصراف', 'ارسال دوباره']);

    await click(context, 'ارسال دوباره');
    const second = await answer(context, [
      recorded('q1', 'بازرسی ابعادی'),
      recorded('q2', 'بازرسی ظاهری'),
    ]);

    expect(second).toEqual(first.request.body);
    expect(context.root.querySelector('[role="alert"]')).toBeNull();
  });

  it('shows a refusal of the whole submission in its alert, with «بستن» only', async () => {
    const context = await setUp();
    await submit(context);
    context.httpMock
      .expectOne(SUBMIT)
      .flush(
        { type: PROBLEM.equipmentRetired, status: 409 },
        { status: 409, statusText: 'Conflict' },
      );
    await settle(context);

    expect(context.root.querySelector('[role="alert"]')?.textContent).toContain(
      '«اکسترودر 1» کنار گذاشته شده است؛ ثبت انجام ممکن نیست.',
    );
    expect(buttonNames(context.root)).toEqual(['بستن']);

    await click(context, 'بستن');
    expect(context.close).toHaveBeenCalledWith({
      sent: true,
      recorded: [],
      settled: true,
      trackingNumber: 'TR-100',
    });
  });

  it('puts the API’s refusal of the tracking number on its field and lets it be corrected', async () => {
    const context = await setUp();
    await submit(context);
    context.httpMock.expectOne(SUBMIT).flush(
      {
        type: PROBLEM.validationError,
        status: 400,
        errors: [{ field: 'trackingNumber', message: 'trackingNumber should not be empty' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle(context);

    expect(context.root.querySelector('mat-error')?.textContent?.trim()).toBe(
      'شماره ردیابی را وارد کنید.',
    );
    expect(trackingNumberField(context.root).readOnly).toBe(false);
    expect(buttonNames(context.root)).toEqual(['انصراف', 'ثبت']);
  });

  it('says so in its alert when the API refuses an activity’s notes', async () => {
    const context = await setUp();
    await submit(context);
    context.httpMock.expectOne(SUBMIT).flush(
      {
        type: PROBLEM.validationError,
        status: 400,
        errors: [{ field: 'activities.0.notes', message: 'notes should not be empty' }],
      },
      { status: 400, statusText: 'Bad Request' },
    );
    await settle(context);

    expect(context.root.querySelector('[role="alert"]')?.textContent).toContain(
      'ثبت پذیرفته نشد؛ فعالیت‌های انتخاب‌شده یا توضیحات آن‌ها را بررسی کنید.',
    );
  });

  it('closes having sent nothing on «انصراف»', async () => {
    const context = await setUp();

    await click(context, 'انصراف');

    expect(context.close).toHaveBeenCalledWith({
      sent: false,
      recorded: [],
      settled: false,
      trackingNumber: '',
    });
  });

  it('closes with the same outcome on Escape, once sent', async () => {
    const context = await setUp();
    await submit(context);
    await answer(context, [recorded('q1', 'بازرسی ابعادی'), recorded('q2', 'بازرسی ظاهری')]);

    context.keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(context.close).toHaveBeenCalledWith({
      sent: true,
      recorded: ['q1', 'q2'],
      settled: true,
      trackingNumber: 'TR-100',
    });
  });

  it('closes on a click outside it', async () => {
    const context = await setUp();

    context.backdropClick.next(new MouseEvent('click'));

    expect(context.close).toHaveBeenCalledWith({
      sent: false,
      recorded: [],
      settled: false,
      trackingNumber: '',
    });
  });

  it('says, when no answer came, that some activities may be recorded and resending is safe', async () => {
    const context = await setUp();
    await submit(context);
    context.httpMock.expectOne(SUBMIT).error(new ProgressEvent('error'), { status: 0 });
    await settle(context);

    expect(context.root.querySelector('[role="alert"]')?.textContent).toContain(
      'ممکن است برخی فعالیت‌ها ثبت شده باشند.',
    );
    expect(context.root.querySelector('[role="alert"]')?.textContent).toContain(
      '«ارسال دوباره» بی‌خطر است',
    );
  });

  it('closes unsettled, with the tracking number, when it is left after no answer came', async () => {
    const context = await setUp();
    await submit(context);
    context.httpMock.expectOne(SUBMIT).error(new ProgressEvent('error'), { status: 0 });
    await settle(context);

    await click(context, 'انصراف');

    expect(context.close).toHaveBeenCalledWith({
      sent: true,
      recorded: [],
      settled: false,
      trackingNumber: 'TR-100',
    });
  });

  it('ignores Escape and a click outside while the submission is on its way', async () => {
    const context = await setUp();
    await submit(context);

    context.keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    context.backdropClick.next(new MouseEvent('click'));
    expect(context.close).not.toHaveBeenCalled();

    await answer(context, [recorded('q1', 'بازرسی ابعادی'), recorded('q2', 'بازرسی ظاهری')]);
    context.keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(context.close).toHaveBeenCalledTimes(1);
  });

  describe('reopened on a submission that got no answer', () => {
    it('shows its tracking number locked, and says the earlier sending may have recorded some', async () => {
      const { root } = await setUp(PENDING);

      const field = trackingNumberField(root);
      expect(field.value).toBe('TR-100');
      expect(field.readOnly).toBe(true);
      expect(root.querySelector('.dialog-notice')?.textContent).toContain(
        'ممکن است برخی فعالیت‌ها ثبت شده باشند',
      );
      expect(buttonNames(root)).toEqual(['انصراف', 'ثبت']);
    });

    it('sends the same submission again', async () => {
      const context = await setUp(PENDING);

      buttonNamed(context.root, 'ثبت')?.click();
      await context.fixture.whenStable();
      const body = await answer(context, [
        recorded('q1', 'بازرسی ابعادی'),
        recorded('q2', 'بازرسی ظاهری'),
      ]);

      expect(body).toEqual({
        submissionId: 's-1',
        trackingNumber: 'TR-100',
        activities: [
          { activityId: 'q1', result: 'issue', notes: 'خراش جزئی' },
          { activityId: 'q2', result: 'ok' },
        ],
      });
    });

    it('stays unsettled when it is left again unsent', async () => {
      const context = await setUp(PENDING);

      await click(context, 'انصراف');

      expect(context.close).toHaveBeenCalledWith({
        sent: false,
        recorded: [],
        settled: false,
        trackingNumber: 'TR-100',
      });
    });
  });
});
