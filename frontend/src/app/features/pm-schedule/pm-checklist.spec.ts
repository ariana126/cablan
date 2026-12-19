import { describe, expect, it } from 'vitest';

import { PmChecklist } from './pm-checklist';

const offered = (checklist: PmChecklist, ...planItemIds: string[]): PmChecklist => {
  checklist.offer(planItemIds);
  return checklist;
};

/** Writes a ticked row's notes and hours, as its two fields do. */
const write = (checklist: PmChecklist, planItemId: string, notes: string, operatingHours = '') =>
  checklist.rows.update((rows) =>
    rows.map((row) => (row.planItemId === planItemId ? { ...row, notes, operatingHours } : row)),
  );

describe('PmChecklist', () => {
  it('offers one unticked row per item, in the order given', () => {
    const checklist = offered(new PmChecklist(), 'p1', 'p2');

    expect(checklist.rows()).toEqual([
      { planItemId: 'p1', ticked: false, notes: '', operatingHours: '' },
      { planItemId: 'p2', ticked: false, notes: '', operatingHours: '' },
    ]);
    expect(checklist.ticked()).toEqual([]);
  });

  it('gives the ticked rows in their order, each with its own notes and hours', () => {
    const checklist = offered(new PmChecklist(), 'p1', 'p2', 'p3');
    checklist.tick('p3', true);
    checklist.tick('p1', true);
    write(checklist, 'p1', 'فیلتر هم تعویض شد', '1250');

    expect(checklist.ticked()).toEqual([
      { planItemId: 'p1', ticked: true, notes: 'فیلتر هم تعویض شد', operatingHours: '1250' },
      { planItemId: 'p3', ticked: true, notes: '', operatingHours: '' },
    ]);
  });

  it('forgets a row’s notes and hours when it is unticked', () => {
    const checklist = offered(new PmChecklist(), 'p1');
    checklist.tick('p1', true);
    write(checklist, 'p1', 'یادداشت', '12');

    checklist.tick('p1', false);
    checklist.tick('p1', true);

    expect(checklist.ticked()).toEqual([
      { planItemId: 'p1', ticked: true, notes: '', operatingHours: '' },
    ]);
  });

  it('keeps what was written for an item still offered, and drops an item no longer offered', () => {
    const checklist = offered(new PmChecklist(), 'p1', 'p2');
    checklist.tick('p1', true);
    checklist.tick('p2', true);
    write(checklist, 'p2', 'یادداشت');

    checklist.offer(['p2', 'p4']);

    expect(checklist.rows()).toEqual([
      { planItemId: 'p2', ticked: true, notes: 'یادداشت', operatingHours: '' },
      { planItemId: 'p4', ticked: false, notes: '', operatingHours: '' },
    ]);
  });

  it('unticks the items a submission recorded and keeps the rest', () => {
    const checklist = offered(new PmChecklist(), 'p1', 'p2');
    checklist.tick('p1', true);
    checklist.tick('p2', true);

    checklist.clear(['p1']);

    expect(checklist.ticked().map((row) => row.planItemId)).toEqual(['p2']);
  });

  describe('a pending submission — sent, its answer never came', () => {
    function held() {
      const checklist = offered(new PmChecklist(), 'p1', 'p2');
      checklist.tick('p1', true);
      write(checklist, 'p1', 'یادداشت', '12');
      checklist.hold('s-1');
      return checklist;
    }

    it('has none at first', () => {
      expect(offered(new PmChecklist(), 'p1').pendingSubmissionId()).toBeUndefined();
    });

    // Review focus 2: the rescan resumes the same id over the same ticks.
    it('is offered again while the same rows are ticked with the same notes and hours', () => {
      const checklist = held();
      checklist.offer(['p1', 'p2']);

      expect(checklist.pendingSubmissionId()).toBe('s-1');
    });

    it('is dropped once released', () => {
      const checklist = held();
      checklist.release();

      expect(checklist.pendingSubmissionId()).toBeUndefined();
    });

    it('is not offered once a tick, the notes or the hours changed', () => {
      const ticking = held();
      ticking.tick('p2', true);
      const noting = held();
      write(noting, 'p1', 'یادداشت دیگر', '12');
      const counting = held();
      write(counting, 'p1', 'یادداشت', '13');

      expect(ticking.pendingSubmissionId()).toBeUndefined();
      expect(noting.pendingSubmissionId()).toBeUndefined();
      expect(counting.pendingSubmissionId()).toBeUndefined();
    });
  });
});
