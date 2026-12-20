import { ProformaListItem } from '@finance/application/queries/proforma.read-model';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';

import { ProformaDetailView, ProformaView } from './proforma.view';

function proforma(finalAmount: bigint): ProformaListItem {
  return {
    proforma: {
      reference: '101',
      number: '1405091401',
      date: CalendarDate.fromString('2026-12-05'),
      validUntil: null,
      customer: null,
      finalAmount,
    },
    status: 'awaiting',
    approvalDate: null,
    flags: ['no-validity-date', 'no-detail-code'],
  };
}

describe('ProformaView', () => {
  it('carries the largest amount JSON holds exactly', () => {
    expect(ProformaView.of(proforma(9_007_199_254_740_991n)).finalAmount).toBe(
      9_007_199_254_740_991,
    );
  });

  it.each([9_007_199_254_740_992n, -9_007_199_254_740_992n])(
    'refuses to round a final amount of %p',
    (amount) => {
      expect(() => ProformaView.of(proforma(amount))).toThrow(
        `Pro-forma 1405091401's final amount ${amount} is beyond what a JSON number carries exactly`,
      );
    },
  );

  it('shows an unknown customer as a customer of nulls', () => {
    expect(ProformaView.of(proforma(1n)).customer).toEqual({
      detailCode: null,
      name: null,
    });
  });

  it('carries the status, the approval date as ISO and the flags', () => {
    const view = ProformaView.of({
      ...proforma(1n),
      status: 'approved',
      approvalDate: CalendarDate.fromString('2026-12-18'),
    });

    expect(view).toMatchObject({
      status: 'approved',
      approvalDate: '2026-12-18',
      flags: ['no-validity-date', 'no-detail-code'],
    });
  });
});

describe('ProformaDetailView', () => {
  it('carries the allowed moves and each move of the history, newest first as given', () => {
    const view = ProformaDetailView.of({
      ...proforma(1n),
      status: 'approved',
      approvalDate: CalendarDate.fromString('2026-12-18'),
      allowedMoves: ['step-back', 'void', 'close'],
      history: [
        {
          move: 'step-back',
          fromStatus: 'approved',
          toStatus: 'awaiting',
          by: { userId: 'user-2', name: 'فرهادی' },
          at: new Date('2026-12-19T07:00:00.000Z'),
          reason: 'دلیل',
          approvalDate: null,
        },
        {
          move: 'approve',
          fromStatus: 'awaiting',
          toStatus: 'approved',
          by: { userId: 'user-1', name: 'کریمی' },
          at: new Date('2026-12-18T07:00:00.000Z'),
          reason: null,
          approvalDate: CalendarDate.fromString('2026-12-18'),
        },
      ],
    });

    expect(view.allowedMoves).toEqual(['step-back', 'void', 'close']);
    expect(view.history).toEqual([
      {
        move: 'step-back',
        fromStatus: 'approved',
        toStatus: 'awaiting',
        by: 'فرهادی',
        at: '2026-12-19T07:00:00.000Z',
        reason: 'دلیل',
        approvalDate: null,
      },
      {
        move: 'approve',
        fromStatus: 'awaiting',
        toStatus: 'approved',
        by: 'کریمی',
        at: '2026-12-18T07:00:00.000Z',
        reason: null,
        approvalDate: '2026-12-18',
      },
    ]);
  });
});
