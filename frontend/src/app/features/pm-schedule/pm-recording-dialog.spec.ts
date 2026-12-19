import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ApplicationRef } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of, Subject } from 'rxjs';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AppDailyPmTask } from '../../core/maintenance/pm-schedule-gateway';
import { PmChecklist } from './pm-checklist';
import { PmRecordingDialog, PmRecordingDialogData } from './pm-recording-dialog';
import {
  PmSubmissionDialog,
  PmSubmissionDialogData,
  PmSubmissionOutcome,
} from './pm-submission-dialog';

const task = (planItemId: string, activityName: string, dueDate: string): AppDailyPmTask => ({
  equipmentId: 'e1',
  equipmentName: 'اکسترودر 1',
  planItemId,
  activityId: `a-${planItemId}`,
  activityName,
  activitySpecialty: 'mechanical',
  dueDate,
  status: 'overdue',
  daysOverdue: 3,
});

/** The scanned equipment's rows, in the daily list's order (overdue first). */
const TASKS = [task('p1', 'تعویض روغن', '2026-09-23'), task('p2', 'بررسی تابلو برق', '2026-09-25')];

const DAILY = { method: 'GET', url: '/api/pm-schedule/daily' };

const RECORDED: PmSubmissionOutcome = { sent: true, recorded: ['p1'], settled: true };
/** Sent, but no answer came: the submission is still pending. */
const UNANSWERED: PmSubmissionOutcome = { sent: true, recorded: [], settled: false };

/** The dialog over `TASKS` on `checklist`; each submission it opens closes with the next outcome. */
function render(checklist = new PmChecklist(), ...outcomes: (PmSubmissionOutcome | undefined)[]) {
  const close = vi.fn();
  const keydown = new Subject<KeyboardEvent>();
  const backdrop = new Subject<MouseEvent>();
  TestBed.configureTestingModule({
    providers: [
      provideHttpClient(),
      provideHttpClientTesting(),
      {
        provide: MAT_DIALOG_DATA,
        useValue: {
          equipment: { id: 'e1', name: 'اکسترودر 1' },
          tasks: TASKS,
          checklist,
        } satisfies PmRecordingDialogData,
      },
      {
        provide: MatDialogRef,
        useValue: { close, keydownEvents: () => keydown, backdropClick: () => backdrop },
      },
    ],
  });
  const queue = outcomes.length ? outcomes : [undefined];
  const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(() => {
    const outcome = queue.length > 1 ? queue.shift() : queue[0];
    return { afterClosed: () => of(outcome) } as MatDialogRef<unknown, unknown>;
  });
  const fixture = TestBed.createComponent(PmRecordingDialog);
  return {
    fixture,
    close,
    open,
    keydown,
    backdrop,
    httpMock: TestBed.inject(HttpTestingController),
    root: fixture.nativeElement as HTMLElement,
  };
}

type Context = ReturnType<typeof render>;

const clean = (text: string | null | undefined) => text?.replace(/\s+/g, ' ').trim() ?? '';

const buttonNamed = (root: HTMLElement, name: string) =>
  Array.from(root.querySelectorAll('button')).find((button) => clean(button.textContent) === name);

/** A control by the exact text of the label that names it. */
function labelled<T extends HTMLElement>(root: HTMLElement, name: string): T | null {
  const label = Array.from(root.querySelectorAll('label')).find(
    (candidate) => clean(candidate.textContent).replace(/\s*\*$/, '') === name,
  );
  const id = label?.getAttribute('for');
  return id ? root.querySelector<T>(`#${id}`) : null;
}

const checkbox = (root: HTMLElement, name: string) => labelled<HTMLInputElement>(root, name);

async function type({ fixture, root }: Context, name: string, value: string) {
  const field = labelled<HTMLInputElement | HTMLTextAreaElement>(root, name)!;
  field.value = value;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

async function tick({ fixture, root }: Context, name: string) {
  checkbox(root, name)!.click();
  await fixture.whenStable();
}

async function record({ fixture, root }: Context) {
  buttonNamed(root, 'ثبت انجام')!.click();
  TestBed.inject(ApplicationRef).tick();
  await fixture.whenStable();
}

const submissionOf = (open: Context['open'], call: number) =>
  (open.mock.calls[call][1] as { data: PmSubmissionDialogData }).data;

describe('PmRecordingDialog', () => {
  afterEach(() => TestBed.inject(HttpTestingController).verify());

  it('is titled exactly by the equipment’s name, with no close button in its head', async () => {
    const { fixture, root } = render();
    await fixture.whenStable();

    expect(clean(root.querySelector('h2')?.textContent)).toBe('اکسترودر 1');
    expect(buttonNamed(root, 'بستن')).toBeUndefined();
    expect(buttonNamed(root, 'پایان')).toBeDefined();
  });

  it('offers each row as a checkbox named by its activity and its due date, in the list’s order', async () => {
    const { fixture, root } = render();
    await fixture.whenStable();

    expect(checkbox(root, 'تعویض روغن ۱۴۰۵/۰۷/۰۱')).not.toBeNull();
    expect(checkbox(root, 'بررسی تابلو برق ۱۴۰۵/۰۷/۰۳')).not.toBeNull();
    expect(root.querySelectorAll('input[type="checkbox"]')).toHaveLength(2);
  });

  it('offers notes and operating hours for a ticked row only', async () => {
    const context = render();
    await context.fixture.whenStable();

    expect(labelled(context.root, 'توضیحات تعویض روغن')).toBeNull();
    await tick(context, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');

    expect(labelled(context.root, 'توضیحات تعویض روغن')).not.toBeNull();
    expect(labelled(context.root, 'ساعت کارکرد تعویض روغن')).not.toBeNull();
    expect(labelled(context.root, 'توضیحات بررسی تابلو برق')).toBeNull();
    expect(labelled(context.root, 'ساعت کارکرد بررسی تابلو برق')).toBeNull();
  });

  it('refuses to send with nothing ticked', async () => {
    const context = render();
    await context.fixture.whenStable();

    await record(context);

    expect(clean(context.root.querySelector('[role="alert"]')?.textContent)).toBe(
      'دست کم یک کار باید انتخاب شود',
    );
    expect(context.open).not.toHaveBeenCalled();
  });

  it('sends notes and operating hours per ticked row only', async () => {
    const context = render();
    await context.fixture.whenStable();

    await tick(context, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');
    await tick(context, 'بررسی تابلو برق ۱۴۰۵/۰۷/۰۳');
    await type(context, 'توضیحات تعویض روغن', 'فیلتر هم تعویض شد');
    await type(context, 'ساعت کارکرد تعویض روغن', '۱۲۵۰٫۵');
    await record(context);

    expect(context.open).toHaveBeenCalledWith(
      PmSubmissionDialog,
      expect.objectContaining({ disableClose: true }),
    );
    const data = submissionOf(context.open, 0);
    expect(data.equipment).toEqual({ id: 'e1', name: 'اکسترودر 1' });
    expect(data.items).toEqual([
      {
        planItemId: 'p1',
        activityName: 'تعویض روغن',
        dueDate: '2026-09-23',
        notes: 'فیلتر هم تعویض شد',
        operatingHours: 1250.5,
      },
      {
        planItemId: 'p2',
        activityName: 'بررسی تابلو برق',
        dueDate: '2026-09-25',
        notes: '',
        operatingHours: null,
      },
    ]);
    expect(data.submissionId).toMatch(/^[0-9a-f-]{36}$/);
    expect(data.resumed).toBe(false);
  });

  // Review focus 3.
  it.each(['-5', 'abc'])(
    'refuses to send while a ticked row’s operating hours are invalid (%s)',
    async (hours) => {
      const context = render();
      await context.fixture.whenStable();

      await tick(context, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');
      await type(context, 'ساعت کارکرد تعویض روغن', hours);
      await record(context);

      expect(context.open).not.toHaveBeenCalled();
      const field = labelled(context.root, 'ساعت کارکرد تعویض روغن')!.closest('mat-form-field');
      expect(clean(field?.querySelector('mat-error')?.textContent)).toBe(
        'ساعت کارکرد باید عددی صفر یا بیشتر با حداکثر دو رقم اعشار باشد.',
      );
    },
  );

  it('once something was recorded, unticks it, reads its rows again and closes with `true`', async () => {
    const context = render(new PmChecklist(), RECORDED);
    await context.fixture.whenStable();

    await tick(context, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');
    await record(context);
    context.httpMock
      .expectOne(DAILY)
      .flush([
        TASKS[1],
        { ...TASKS[1], equipmentId: 'e2', equipmentName: 'کشش 2', planItemId: 'x9' },
      ]);
    await context.fixture.whenStable();

    expect(checkbox(context.root, 'تعویض روغن ۱۴۰۵/۰۷/۰۱')).toBeNull();
    expect(checkbox(context.root, 'بررسی تابلو برق ۱۴۰۵/۰۷/۰۳')?.checked).toBe(false);
    expect(context.root.querySelectorAll('input[type="checkbox"]')).toHaveLength(1);
    buttonNamed(context.root, 'پایان')?.click();
    expect(context.close).toHaveBeenCalledWith(true);
  });

  it('says nothing is left once every row was recorded', async () => {
    const context = render(new PmChecklist(), { ...RECORDED, recorded: ['p1', 'p2'] });
    await context.fixture.whenStable();

    await tick(context, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');
    await tick(context, 'بررسی تابلو برق ۱۴۰۵/۰۷/۰۳');
    await record(context);
    context.httpMock.expectOne(DAILY).flush([]);
    await context.fixture.whenStable();

    expect(context.root.textContent).toContain('برای این تجهیز کار سررسیده یا عقب افتاده ای نیست');
    expect(buttonNamed(context.root, 'ثبت انجام')).toBeUndefined();
  });

  it('closes with `false` when nothing was sent — by «پایان», Escape or a click outside', async () => {
    const { close, fixture, keydown, backdrop, root } = render();
    await fixture.whenStable();

    buttonNamed(root, 'پایان')?.click();
    keydown.next(new KeyboardEvent('keydown', { key: 'Escape' }));
    backdrop.next(new MouseEvent('click'));

    expect(close.mock.calls).toEqual([[false], [false], [false]]);
  });

  describe('the submission id', () => {
    it('a new submission after a full answer gets a new submissionId', async () => {
      const context = render(new PmChecklist(), { ...RECORDED, recorded: [] }, RECORDED);
      await context.fixture.whenStable();

      await tick(context, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');
      await record(context);
      context.httpMock.expectOne(DAILY).flush(TASKS);
      await context.fixture.whenStable();
      await record(context);
      context.httpMock.expectOne(DAILY).flush(TASKS);
      await context.fixture.whenStable();

      expect(submissionOf(context.open, 1).submissionId).not.toBe(
        submissionOf(context.open, 0).submissionId,
      );
    });

    it('a rescan of the same equipment reopens its pending submission', async () => {
      const checklist = new PmChecklist();
      const first = render(checklist, UNANSWERED);
      await first.fixture.whenStable();
      await tick(first, 'تعویض روغن ۱۴۰۵/۰۷/۰۱');
      await type(first, 'توضیحات تعویض روغن', 'یادداشت');
      await record(first);
      first.httpMock.expectOne(DAILY).flush(TASKS);
      await first.fixture.whenStable();
      buttonNamed(first.root, 'پایان')?.click();
      const sent = submissionOf(first.open, 0);
      first.fixture.destroy();
      TestBed.resetTestingModule();

      const again = render(checklist);
      await again.fixture.whenStable();
      expect(checkbox(again.root, 'تعویض روغن ۱۴۰۵/۰۷/۰۱')?.checked).toBe(true);
      expect(labelled<HTMLTextAreaElement>(again.root, 'توضیحات تعویض روغن')?.value).toBe(
        'یادداشت',
      );
      await record(again);

      expect(submissionOf(again.open, 0)).toEqual(
        expect.objectContaining({ submissionId: sent.submissionId, resumed: true }),
      );
    });
  });
});
