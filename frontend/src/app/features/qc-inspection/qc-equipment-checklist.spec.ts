import { TestBed } from '@angular/core/testing';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { of } from 'rxjs';
import { describe, expect, it, onTestFinished, vi } from 'vitest';

import { AppQcEquipment } from '../../core/qc/qc-equipment-gateway';
import { QcChecklist } from './qc-checklist';
import { QcEquipmentChecklist } from './qc-equipment-checklist';
import {
  QcSubmissionDialog,
  QcSubmissionDialogData,
  QcSubmissionOutcome,
} from './qc-submission-dialog';
import { choiceGroup, chosen, toggle } from './testing/activity-choice';

const EQUIPMENT: AppQcEquipment = {
  id: 'e1',
  name: 'اکسترودر 1',
  retired: false,
  activities: [
    { activityId: 'q1', activityName: 'بازرسی ابعادی', lastPerformedAt: '2026-09-23T06:30:00Z' },
    { activityId: 'q2', activityName: 'بازرسی ظاهری', lastPerformedAt: null },
    { activityId: 'q3', activityName: 'بازرسی رنگ', lastPerformedAt: null },
  ],
};

const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

const settled = (recorded: string[]): QcSubmissionOutcome => ({
  sent: true,
  recorded,
  settled: true,
  trackingNumber: 'TR-100',
});

/** Sent, but no answer came: nothing known to be recorded, the submission still pending. */
const UNANSWERED: QcSubmissionOutcome = {
  sent: true,
  recorded: [],
  settled: false,
  trackingNumber: 'TR-100',
};

/** Each dialog opened closes with the next of `outcomes` (the last one repeating). */
async function render(...outcomes: (QcSubmissionOutcome | undefined)[]) {
  TestBed.configureTestingModule({});
  const queue = outcomes.length ? outcomes : [undefined];
  const open = vi.spyOn(TestBed.inject(MatDialog), 'open').mockImplementation(() => {
    const outcome = queue.length > 1 ? queue.shift() : queue[0];
    return { afterClosed: () => of(outcome) } as MatDialogRef<unknown, unknown>;
  });
  const fixture = TestBed.createComponent(QcEquipmentChecklist);
  fixture.componentRef.setInput('equipment', EQUIPMENT);
  fixture.componentRef.setInput('checklist', new QcChecklist());
  const submitted = vi.fn();
  fixture.componentInstance.submitted.subscribe(submitted);
  await fixture.whenStable();
  return { fixture, open, submitted, root: fixture.nativeElement as HTMLElement };
}

type Context = Awaited<ReturnType<typeof render>>;

/** The control a `<label for>` with exactly this text names. */
function labelled<T extends HTMLElement>(root: HTMLElement, name: string): T | null {
  const label = Array.from(root.querySelectorAll('label')).find(
    (candidate) => candidate.textContent?.replace(/\s+/g, ' ').trim() === name,
  );
  const id = label?.getAttribute('for');
  return id ? root.querySelector<T>(`#${id}`) : null;
}

const notes = (root: HTMLElement, activity: string) =>
  labelled<HTMLTextAreaElement>(root, `توضیحات ${activity}`);

const recordButton = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('button')).find(
    (button) => button.textContent?.trim() === 'ثبت انجام',
  );

async function choose({ fixture, root }: Context, activity: string, choice: string) {
  toggle(root, activity, choice)?.click();
  await fixture.whenStable();
}

/** «مشکلی نبود», the plain "done". */
const markOk = (context: Context, activity: string) => choose(context, activity, 'مشکلی نبود');

const issue = (context: Context, activity: string) => choose(context, activity, 'ایراد داشت');

const errors = (root: HTMLElement) =>
  Array.from(root.querySelectorAll('mat-error')).map((error) => error.textContent?.trim());

const BLANK = 'برای ایراد، توضیحات لازم است.';

async function writeNotes({ fixture, root }: Context, activity: string, text: string) {
  const field = notes(root, activity)!;
  field.value = text;
  field.dispatchEvent(new Event('input'));
  await fixture.whenStable();
}

async function record({ fixture, root }: Context) {
  recordButton(root)?.click();
  await fixture.whenStable();
}

describe('QcEquipmentChecklist', () => {
  it('names no equipment of its own — the recording dialog around it does', async () => {
    const { root } = await render();

    expect(root.querySelector('section, h2, h3')).toBeNull();
  });

  it('keeps the table «فعالیت» | «آخرین انجام», each activity and its last execution', async () => {
    const { root } = await render();

    const table = root.querySelector('table');
    expect(
      Array.from(table?.querySelectorAll('thead th') ?? []).map((cell) => cell.textContent?.trim()),
    ).toEqual(['فعالیت', 'آخرین انجام']);
    expect(
      Array.from(table?.querySelectorAll('tbody tr') ?? []).map((row) =>
        Array.from(row.querySelectorAll('td')).map((cell) =>
          (cell.querySelector('.choice__name') ?? cell).textContent?.trim(),
        ),
      ),
    ).toEqual([
      ['بازرسی ابعادی', '۱۴۰۵/۰۷/۰۱ ۱۰:۰۰'],
      ['بازرسی ظاهری', 'بدون سابقه'],
      ['بازرسی رنگ', 'بدون سابقه'],
    ]);
  });

  it('offers each activity three choices in a group named by it, «بررسی نشد» checked', async () => {
    const { root } = await render();

    for (const { activityName } of EQUIPMENT.activities) {
      const group = choiceGroup(root, activityName)!;
      expect(
        Array.from(group.querySelectorAll('button')).map((button) => button.textContent?.trim()),
      ).toEqual(['بررسی نشد', 'مشکلی نبود', 'ایراد داشت']);
      expect(chosen(root, activityName)).toBe('بررسی نشد');
    }
    expect(root.querySelectorAll('mat-button-toggle-group')).toHaveLength(3);
    expect(root.querySelector('input:not([type]), input[type="text"], textarea')).toBeNull();
  });

  it('offers notes under «ایراد داشت» only, and empties them on any other choice', async () => {
    const context = await render();

    await markOk(context, 'بازرسی ابعادی');
    expect(context.root.querySelector('textarea')).toBeNull();

    await issue(context, 'بازرسی ابعادی');
    expect(notes(context.root, 'بازرسی ابعادی')).not.toBeNull();
    expect(context.root.querySelectorAll('textarea')).toHaveLength(1);
    await writeNotes(context, 'بازرسی ابعادی', 'خراش');

    await markOk(context, 'بازرسی ابعادی');
    expect(context.root.querySelector('textarea')).toBeNull();
    await issue(context, 'بازرسی ابعادی');
    expect(notes(context.root, 'بازرسی ابعادی')?.value).toBe('');
  });

  it('marks the notes required and stops them at the API’s 2000 characters', async () => {
    const context = await render();
    await issue(context, 'بازرسی ابعادی');

    expect(notes(context.root, 'بازرسی ابعادی')?.required).toBe(true);
    expect(notes(context.root, 'بازرسی ابعادی')?.maxLength).toBe(2000);
  });

  it('shows no error on blank notes before «ثبت انجام», even once they are left', async () => {
    const context = await render();
    await issue(context, 'بازرسی ابعادی');

    notes(context.root, 'بازرسی ابعادی')!.dispatchEvent(new Event('blur'));
    await context.fixture.whenStable();

    expect(errors(context.root)).toEqual([]);
  });

  it.each(['', ' \n '])(
    'sends nothing while an issue has the notes %j, says so under its field and focuses it',
    async (text) => {
      const context = await render();
      document.body.append(context.root);
      onTestFinished(() => context.root.remove());
      await markOk(context, 'بازرسی ابعادی');
      await issue(context, 'بازرسی ظاهری');
      await writeNotes(context, 'بازرسی ظاهری', text);

      await record(context);

      expect(context.open).not.toHaveBeenCalled();
      expect(errors(context.root)).toEqual([BLANK]);
      const field = notes(context.root, 'بازرسی ظاهری')!;
      const described = field.getAttribute('aria-describedby')!.split(' ');
      expect(described.map((id) => document.getElementById(id)?.textContent?.trim())).toContain(
        BLANK,
      );
      expect(document.activeElement).toBe(field);
    },
  );

  it('takes the error away once the notes are filled or the choice changes', async () => {
    const context = await render();
    await issue(context, 'بازرسی ابعادی');
    await issue(context, 'بازرسی ظاهری');
    await record(context);
    expect(errors(context.root)).toEqual([BLANK, BLANK]);

    await writeNotes(context, 'بازرسی ابعادی', 'خراش');
    expect(errors(context.root)).toEqual([BLANK]);
    await writeNotes(context, 'بازرسی ابعادی', '');
    expect(errors(context.root)).toEqual([BLANK]);

    await markOk(context, 'بازرسی ظاهری');
    expect(errors(context.root)).toEqual([]);
    await issue(context, 'بازرسی ظاهری');
    expect(errors(context.root)).toEqual([]);
  });

  it('tells the inspector to choose an activity when all are «بررسی نشد», and opens nothing', async () => {
    const context = await render();
    await markOk(context, 'بازرسی ابعادی');
    await choose(context, 'بازرسی ابعادی', 'بررسی نشد');

    await record(context);

    expect(context.root.querySelector('[role="alert"]')?.textContent?.trim()).toBe(
      'دست کم یک فعالیت باید انتخاب شود.',
    );
    expect(context.open).not.toHaveBeenCalled();

    await markOk(context, 'بازرسی ابعادی');
    expect(context.root.querySelector('[role="alert"]')).toBeNull();
  });

  it('opens the submission on the chosen activities, in their order, with results and notes', async () => {
    const context = await render();
    await markOk(context, 'بازرسی رنگ');
    await issue(context, 'بازرسی ابعادی');
    await writeNotes(context, 'بازرسی ابعادی', 'خراش جزئی');

    await record(context);

    expect(context.open).toHaveBeenCalledWith(
      QcSubmissionDialog,
      expect.objectContaining({
        disableClose: true,
        data: {
          equipment: { id: 'e1', name: 'اکسترودر 1' },
          activities: [
            {
              activityId: 'q1',
              activityName: 'بازرسی ابعادی',
              result: 'issue',
              notes: 'خراش جزئی',
            },
            { activityId: 'q3', activityName: 'بازرسی رنگ', result: 'ok', notes: '' },
          ],
          submission: { submissionId: expect.stringMatching(UUID_V4), trackingNumber: '' },
        },
      }),
    );
  });

  it('puts what was recorded back to «بررسی نشد», keeps the rest, and says it was sent', async () => {
    const context = await render(settled(['q1']));
    await markOk(context, 'بازرسی ابعادی');
    await issue(context, 'بازرسی ظاهری');
    await writeNotes(context, 'بازرسی ظاهری', 'دوباره بررسی شود');

    await record(context);

    expect(chosen(context.root, 'بازرسی ابعادی')).toBe('بررسی نشد');
    expect(chosen(context.root, 'بازرسی ظاهری')).toBe('ایراد داشت');
    expect(notes(context.root, 'بازرسی ظاهری')?.value).toBe('دوباره بررسی شود');
    expect(context.submitted).toHaveBeenCalledTimes(1);
  });

  it('keeps every choice, and says nothing, when the submission was cancelled unsent', async () => {
    const context = await render({
      sent: false,
      recorded: [],
      settled: false,
      trackingNumber: '',
    });
    await markOk(context, 'بازرسی ابعادی');

    await record(context);

    expect(chosen(context.root, 'بازرسی ابعادی')).toBe('مشکلی نبود');
    expect(context.submitted).not.toHaveBeenCalled();
  });

  describe('the submission id', () => {
    const submissionOf = (open: Context['open'], call: number) =>
      (open.mock.calls[call][1] as { data: QcSubmissionDialogData }).data.submission;

    it('is a new one for every new submission', async () => {
      const context = await render(settled(['q1']));
      await markOk(context, 'بازرسی ابعادی');
      await record(context);
      await markOk(context, 'بازرسی ابعادی');
      await record(context);

      expect(submissionOf(context.open, 1).submissionId).not.toBe(
        submissionOf(context.open, 0).submissionId,
      );
    });

    it('is kept, with its tracking number, when no answer came and the same activities are sent again', async () => {
      const context = await render(UNANSWERED, undefined);
      await issue(context, 'بازرسی ابعادی');
      await writeNotes(context, 'بازرسی ابعادی', 'خراش جزئی');
      await record(context);

      await record(context);

      expect(submissionOf(context.open, 1)).toEqual({
        submissionId: submissionOf(context.open, 0).submissionId,
        trackingNumber: 'TR-100',
      });
    });

    it('stays pending when the reopened dialog is left unsent', async () => {
      const context = await render(UNANSWERED, undefined, undefined);
      await markOk(context, 'بازرسی ابعادی');
      await record(context);
      await record(context);

      await record(context);

      expect(submissionOf(context.open, 2).submissionId).toBe(
        submissionOf(context.open, 0).submissionId,
      );
    });

    it('is a new one once every activity of the pending submission was answered', async () => {
      const context = await render(UNANSWERED, settled([]), undefined);
      await markOk(context, 'بازرسی ابعادی');
      await record(context);
      await record(context);

      await record(context);

      expect(submissionOf(context.open, 2)).toEqual({
        submissionId: expect.not.stringMatching(submissionOf(context.open, 0).submissionId),
        trackingNumber: '',
      });
    });

    it('is a new one when a result changed after no answer came', async () => {
      const context = await render(UNANSWERED, undefined);
      await markOk(context, 'بازرسی ابعادی');
      await record(context);
      await issue(context, 'بازرسی ابعادی');
      await writeNotes(context, 'بازرسی ابعادی', 'خراش');

      await record(context);

      expect(submissionOf(context.open, 1).submissionId).not.toBe(
        submissionOf(context.open, 0).submissionId,
      );
    });

    it('is a new one when the notes changed after no answer came', async () => {
      const context = await render(UNANSWERED, undefined);
      await issue(context, 'بازرسی ابعادی');
      await writeNotes(context, 'بازرسی ابعادی', 'خراش');
      await record(context);
      await writeNotes(context, 'بازرسی ابعادی', 'خراش عمیق');

      await record(context);

      expect(submissionOf(context.open, 1).submissionId).not.toBe(
        submissionOf(context.open, 0).submissionId,
      );
      expect(submissionOf(context.open, 1).trackingNumber).toBe('');
    });
  });
});
