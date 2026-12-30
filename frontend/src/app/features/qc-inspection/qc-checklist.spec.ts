import { describe, expect, it } from 'vitest';

import { QcChecklist } from './qc-checklist';

const OFFERED = ['q1', 'q2', 'q3'];

describe('QcChecklist', () => {
  it('starts with nothing chosen', () => {
    const checklist = new QcChecklist();

    expect(checklist.choiceOf('q1')).toBeNull();
    expect(checklist.chosenAmong(OFFERED)).toEqual([]);
  });

  it('gives the chosen activities in the order they are offered, each with its result and notes', () => {
    const checklist = new QcChecklist();

    checklist.choose('q3', 'ok');
    checklist.choose('q1', 'issue');
    checklist.writeNotes('q1', 'خراش جزئی');

    expect(checklist.chosenAmong(OFFERED)).toEqual([
      { activityId: 'q1', result: 'issue', notes: 'خراش جزئی' },
      { activityId: 'q3', result: 'ok', notes: '' },
    ]);
  });

  it('drops the notes on any change away from an issue', () => {
    const checklist = new QcChecklist();
    checklist.choose('q1', 'issue');
    checklist.writeNotes('q1', 'x');

    checklist.choose('q1', 'ok');

    expect(checklist.chosenAmong(['q1'])).toEqual([{ activityId: 'q1', result: 'ok', notes: '' }]);
    checklist.choose('q1', 'issue');
    expect(checklist.notesOf('q1')).toBe('');
  });

  it('leaves out an activity set back to not checked', () => {
    const checklist = new QcChecklist();
    checklist.choose('q1', 'issue');
    checklist.writeNotes('q1', 'x');

    checklist.choose('q1', null);

    expect(checklist.chosenAmong(OFFERED)).toEqual([]);
    expect(checklist.notesOf('q1')).toBe('');
  });

  it.each([
    ['not chosen', null],
    ['found fine', 'ok'],
  ] as const)('ignores notes for an activity %s', (_, choice) => {
    const checklist = new QcChecklist();
    checklist.choose('q1', choice);

    checklist.writeNotes('q1', 'خراش جزئی');

    expect(checklist.notesOf('q1')).toBe('');
    expect(checklist.choiceOf('q1')).toBe(choice);
  });

  it('names the issues offered whose notes are blank, spaces and new lines included', () => {
    const checklist = new QcChecklist();
    checklist.choose('q1', 'issue');
    checklist.writeNotes('q1', ' \n');
    checklist.choose('q2', 'ok');
    checklist.choose('q3', 'issue');
    checklist.writeNotes('q3', 'خراش');

    expect(checklist.blankIssuesAmong(OFFERED)).toEqual(['q1']);
    expect(checklist.blankIssuesAmong(['q2', 'q3'])).toEqual([]);
  });

  it('leaves out a chosen activity no longer offered', () => {
    const checklist = new QcChecklist();
    checklist.choose('q1', 'ok');
    checklist.choose('q2', 'ok');

    expect(checklist.chosenAmong(['q2'])).toEqual([{ activityId: 'q2', result: 'ok', notes: '' }]);
  });

  describe('a pending submission — sent, but not every activity answered', () => {
    function withPending() {
      const checklist = new QcChecklist();
      checklist.choose('q1', 'issue');
      checklist.writeNotes('q1', 'خراش جزئی');
      checklist.choose('q2', 'ok');
      checklist.hold({ submissionId: 's-1', trackingNumber: 'TR-100' }, OFFERED);
      return checklist;
    }

    it('has none at first', () => {
      expect(new QcChecklist().pendingSubmission(OFFERED)).toBeUndefined();
    });

    it('is offered again while the same activities keep the same results and notes', () => {
      const checklist = withPending();
      checklist.choose('q2', 'ok');

      expect(checklist.pendingSubmission(OFFERED)).toEqual({
        submissionId: 's-1',
        trackingNumber: 'TR-100',
      });
    });

    it('is dropped once it is released', () => {
      const checklist = withPending();

      checklist.release();

      expect(checklist.pendingSubmission(OFFERED)).toBeUndefined();
    });

    it('is dropped when an activity is chosen or set back to not checked', () => {
      const added = withPending();
      added.choose('q3', 'ok');
      expect(added.pendingSubmission(OFFERED)).toBeUndefined();

      const removed = withPending();
      removed.choose('q2', null);
      expect(removed.pendingSubmission(OFFERED)).toBeUndefined();
    });

    it('is dropped when a result changes', () => {
      const checklist = withPending();

      checklist.choose('q2', 'issue');

      expect(checklist.pendingSubmission(OFFERED)).toBeUndefined();
    });

    it('is dropped when notes change, and kept when they are written unchanged', () => {
      const same = withPending();
      same.writeNotes('q1', 'خراش جزئی');
      expect(same.pendingSubmission(OFFERED)).toBeDefined();

      const changed = withPending();
      changed.writeNotes('q1', 'خراش عمیق');
      expect(changed.pendingSubmission(OFFERED)).toBeUndefined();
    });

    it('is kept when clearing removes nothing chosen', () => {
      const checklist = withPending();

      checklist.clear([]);
      checklist.clear(['q3']);

      expect(checklist.pendingSubmission(OFFERED)).toBeDefined();
    });

    it('is not offered for a set it was not held for', () => {
      expect(withPending().pendingSubmission(['q1'])).toBeUndefined();
    });
  });

  it('clears the given activities and keeps the rest as they were', () => {
    const checklist = new QcChecklist();
    checklist.choose('q1', 'ok');
    checklist.choose('q2', 'issue');
    checklist.writeNotes('q2', 'دوباره بررسی شود');

    checklist.clear(['q1']);

    expect(checklist.choiceOf('q1')).toBeNull();
    expect(checklist.chosenAmong(OFFERED)).toEqual([
      { activityId: 'q2', result: 'issue', notes: 'دوباره بررسی شود' },
    ]);
  });
});
