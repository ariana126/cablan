import { Identity } from '@framework/domain';

import { QcExecutionDeleted } from './events/qc-execution-deleted.event';
import { QcExecutionRecorded } from './events/qc-execution-recorded.event';
import { QcIssueNotesRequired } from './exceptions/qc-issue-notes-required.exception';
import { QcExecution, QcExecutionProps } from './qc-execution.aggregate';
import { QcTrackingNumber } from './value/qc-tracking-number.vo';

const equipmentId = Identity.new();
const activityId = Identity.new();
const performedById = Identity.new();
const performedAt = new Date('2026-09-23T04:30:00.000Z');
const subject = { equipmentName: 'اکسترودر 1', activityName: 'بازرسی ابعادی' };

function props(notes: string | null = null): QcExecutionProps {
  return {
    equipmentId,
    activityId,
    performedById,
    performedByName: 'نیکروش',
    performedAt,
    trackingNumber: QcTrackingNumber.fromString('TR-100'),
    result: 'ok',
    notes,
    submissionId: null,
  };
}

describe('QcExecution', () => {
  it('records who did which activity on which equipment, when, for which tracking number', () => {
    const sut = QcExecution.record(props('خراش جزئی روی روکش'), subject);

    expect(sut.releaseEvents()).toEqual([
      new QcExecutionRecorded(
        sut.id.asString(),
        equipmentId.asString(),
        'اکسترودر 1',
        activityId.asString(),
        'بازرسی ابعادی',
        performedAt,
        'نیکروش',
        'TR-100',
        'ok',
        'خراش جزئی روی روکش',
      ),
    ]);
  });

  it('keeps its notes trimmed', () => {
    const sut = QcExecution.record(props('  خراش جزئی  '), subject);

    expect(sut.notes()).toBe('خراش جزئی');
  });

  it.each(['', ' '.repeat(3)])('keeps blank notes (%p) as none', (notes) => {
    const sut = QcExecution.record(props(notes), subject);

    expect(sut.notes()).toBeNull();
  });

  describe('reporting an issue', () => {
    it.each([null, '', '  \n '])(
      'refuses one with blank notes (%p)',
      (notes) => {
        expect(() =>
          QcExecution.record({ ...props(notes), result: 'issue' }, subject),
        ).toThrow(QcIssueNotesRequired);
      },
    );

    it('keeps its result and its notes, trimmed', () => {
      const sut = QcExecution.record(
        { ...props(' خراش '), result: 'issue' },
        subject,
      );

      expect(sut.result()).toBe('issue');
      expect(sut.notes()).toBe('خراش');
    });

    it('says so in its event', () => {
      const sut = QcExecution.record(
        { ...props('خراش'), result: 'issue' },
        subject,
      );

      expect(sut.releaseEvents()).toEqual([
        expect.objectContaining({ result: 'issue', notes: 'خراش' }),
      ]);
    });
  });

  it('keeps the notes of one with no problem', () => {
    const sut = QcExecution.record(props('قطر در حد مجاز'), subject);

    expect(sut.result()).toBe('ok');
    expect(sut.notes()).toBe('قطر در حد مجاز');
  });

  it('keeps the submission it was sent in (issue #132)', () => {
    const submissionId = Identity.new();

    const sut = QcExecution.record({ ...props(), submissionId }, subject);

    expect(sut.submissionId()).toEqual(submissionId);
  });

  describe('sent again in its submission (issue #132)', () => {
    const sent = {
      equipmentId,
      performedById,
      trackingNumber: QcTrackingNumber.fromString('TR-100'),
    };

    it('was sent the same way', () => {
      const sut = QcExecution.record(props(), subject);

      expect(sut.wasSentAs(sent)).toBe(true);
    });

    it.each([
      ['for another equipment', { ...sent, equipmentId: Identity.new() }],
      ['by another inspector', { ...sent, performedById: Identity.new() }],
      [
        'for another tracking number',
        { ...sent, trackingNumber: QcTrackingNumber.fromString('TR-200') },
      ],
    ])('was not sent %s', (_label, sending) => {
      const sut = QcExecution.record(props(), subject);

      expect(sut.wasSentAs(sending)).toBe(false);
    });
  });

  it('records its deletion under the names its equipment and activity have now', () => {
    const sut = QcExecution.record(props(), subject);
    sut.releaseEvents();

    sut.delete({ equipmentName: 'اکسترودر یک', activityName: 'بازرسی ابعاد' });

    expect(sut.releaseEvents()).toEqual([
      new QcExecutionDeleted(
        sut.id.asString(),
        equipmentId.asString(),
        'اکسترودر یک',
        activityId.asString(),
        'بازرسی ابعاد',
        performedAt,
        'نیکروش',
        'TR-100',
      ),
    ]);
  });
});
