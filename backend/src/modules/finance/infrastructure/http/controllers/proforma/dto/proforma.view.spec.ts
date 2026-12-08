import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ProformaSummary } from '@finance/domain/value/proforma-summary';

import { ProformaView } from './proforma.view';

function proforma(finalAmount: bigint): ProformaSummary {
  return {
    reference: '101',
    number: '1405091401',
    date: CalendarDate.fromString('2026-12-05'),
    validUntil: null,
    customer: null,
    finalAmount,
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
});
