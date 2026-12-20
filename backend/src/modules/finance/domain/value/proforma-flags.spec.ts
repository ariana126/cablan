import { CalendarDate } from './calendar-date.vo';
import { proformaFlags } from './proforma-flags';
import { ProformaSummary } from './proforma-summary';

const TODAY = CalendarDate.fromString('2026-12-20');

function proforma(overrides: Partial<ProformaSummary> = {}): ProformaSummary {
  return {
    reference: 'ref-1',
    number: '1405091401',
    date: CalendarDate.fromString('2026-12-05'),
    validUntil: CalendarDate.fromString('2027-01-31'),
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 1000n,
    ...overrides,
  };
}

function validUntil(day: string): Partial<ProformaSummary> {
  return { validUntil: CalendarDate.fromString(day) };
}

describe('proformaFlags', () => {
  it('flags nothing on a complete pro-forma far from expiry', () => {
    expect(proformaFlags(proforma(), 'awaiting', TODAY)).toEqual([]);
  });

  it.each(['2026-12-20', '2026-12-21', '2026-12-23'])(
    'flags expires-soon when valid until %s (within three days, its own day included)',
    (day) => {
      expect(
        proformaFlags(proforma(validUntil(day)), 'awaiting', TODAY),
      ).toEqual(['expires-soon']);
    },
  );

  it('does not flag expires-soon four days ahead', () => {
    expect(
      proformaFlags(proforma(validUntil('2026-12-24')), 'approved', TODAY),
    ).toEqual([]);
  });

  it('flags expired the day after the validity date', () => {
    expect(
      proformaFlags(proforma(validUntil('2026-12-19')), 'approved', TODAY),
    ).toEqual(['expired']);
  });

  it.each(['void', 'closed'] as const)(
    'flags no expiry on a %s pro-forma',
    (status) => {
      expect(
        proformaFlags(proforma(validUntil('2026-12-19')), status, TODAY),
      ).toEqual([]);
      expect(
        proformaFlags(proforma(validUntil('2026-12-21')), status, TODAY),
      ).toEqual([]);
    },
  );

  it('flags a missing validity date and a missing detail code, whatever the status, in order', () => {
    for (const status of ['awaiting', 'approved', 'void', 'closed'] as const) {
      expect(
        proformaFlags(
          proforma({ validUntil: null, customer: null }),
          status,
          TODAY,
        ),
      ).toEqual(['no-validity-date', 'no-detail-code']);
    }
  });

  it('lists an expiry flag before the incompleteness flags', () => {
    expect(
      proformaFlags(
        proforma({ ...validUntil('2026-12-01'), customer: null }),
        'awaiting',
        TODAY,
      ),
    ).toEqual(['expired', 'no-detail-code']);
  });
});
