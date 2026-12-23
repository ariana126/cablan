import { CalendarDate } from './calendar-date.vo';
import { DeliverySchedule } from './delivery-schedule';
import {
  bouncedChequeFlags,
  invoiceFlags,
  proformaFlags,
  settlementFlags,
} from './proforma-flags';
import { ProformaStatusName } from './proforma-status-name';
import { ProformaSummary } from './proforma-summary';
import { SettlementTerm } from './settlement-term';
import { SettlementTerms } from './settlement-terms';

const TODAY = CalendarDate.fromString('2026-12-20');

function proforma(overrides: Partial<ProformaSummary> = {}): ProformaSummary {
  return {
    reference: 'ref-1',
    number: '1405091401',
    date: CalendarDate.fromString('2026-12-05'),
    validUntil: CalendarDate.fromString('2027-01-31'),
    customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
    finalAmount: 1000n,
    paymentTerms: { method: null, description: null },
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
      proformaFlags(proforma(validUntil('2026-12-24')), 'awaiting', TODAY),
    ).toEqual([]);
  });

  it('flags expired the day after the validity date', () => {
    expect(
      proformaFlags(proforma(validUntil('2026-12-19')), 'awaiting', TODAY),
    ).toEqual(['expired']);
  });

  describe.each(['approved', 'void', 'closed'] as const)(
    'when the pro-forma is %s',
    (status) => {
      it.each(['2026-12-19', '2026-12-20', '2026-12-21', '2026-12-23'])(
        'flags no expiry when valid until %s',
        (day) => {
          expect(
            proformaFlags(proforma(validUntil(day)), status, TODAY),
          ).toEqual([]);
        },
      );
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

/** Half up front three days after approval, the rest on a fixed day. */
const HALF_AND_REST = SettlementTerms.of([
  SettlementTerm.of({
    prepayment: true,
    amount: { kind: 'percentage', percent: 50 },
    methods: ['cash'],
    due: { basis: 'after-approval', days: 3 },
  }),
  SettlementTerm.of({
    prepayment: false,
    amount: { kind: 'remainder' },
    methods: ['cheque'],
    due: { basis: 'date', date: CalendarDate.fromString('2027-01-31') },
  }),
]);

function standing(
  status: ProformaStatusName,
  terms: SettlementTerms | null,
  activeObligationsTotal: bigint,
  activeConversionSurplus = 0n,
  returnedTotal = 0n,
) {
  return {
    status,
    approvalDate:
      status === 'approved' ? CalendarDate.fromString('2026-12-10') : null,
    terms,
    deliveries: DeliverySchedule.none(),
    activeObligationsTotal,
    activeConversionSurplus,
    returnedTotal,
  };
}

describe('settlementFlags', () => {
  it.each([
    ['awaiting', HALF_AND_REST, 0n, []],
    ['approved', null, 0n, ['incomplete-terms']],
    ['approved', HALF_AND_REST, 1000n, []],
    ['approved', HALF_AND_REST, 800n, ['obligations-mismatch']],
  ] as const)(
    'resolves a %s pro-forma’s terms against the final amount now, then flags it',
    (status, terms, activeObligationsTotal, flags) => {
      expect(
        settlementFlags(standing(status, terms, activeObligationsTotal), 1000n),
      ).toEqual(flags);
    },
  );

  it.each([
    [1200n, 200n, []],
    [1100n, 100n, []],
    [1200n, 0n, ['obligations-mismatch']],
    [1000n, 200n, ['obligations-mismatch']],
  ] as const)(
    'nets the active obligations %s of what returns put back into forecast %s',
    (total, returnedTotal, flags) => {
      expect(
        settlementFlags(
          standing('approved', HALF_AND_REST, total, 0n, returnedTotal),
          1000n,
        ),
      ).toEqual(flags);
    },
  );

  it.each([
    [1200n, 200n, []],
    [1200n, 0n, ['obligations-mismatch']],
  ] as const)(
    'nets the active obligations %s of the conversions’ surplus %s',
    (total, surplus, flags) => {
      expect(
        settlementFlags(
          standing('approved', HALF_AND_REST, total, surplus),
          1000n,
        ),
      ).toEqual(flags);
    },
  );
});

function linked(reference: string, amountForProforma: bigint) {
  return { reference, amountForProforma };
}

function converted(invoiceReference: string, invoiceAmount: bigint) {
  return { invoiceReference, invoiceAmount };
}

describe('invoiceFlags', () => {
  it.each([
    ['no invoice', [], [], []],
    ['an invoice not converted', [linked('a', 5n)], [], ['invoice-to-convert']],
    [
      'an invoice converted as it stands',
      [linked('a', 5n)],
      [converted('a', 5n)],
      [],
    ],
    [
      'a converted invoice now another amount',
      [linked('a', 6n)],
      [converted('a', 5n)],
      ['invoice-mismatch'],
    ],
    [
      'a converted invoice no longer linked',
      [],
      [converted('a', 5n)],
      ['invoice-mismatch'],
    ],
    [
      'one of each',
      [linked('a', 6n), linked('b', 1n)],
      [converted('a', 5n)],
      ['invoice-to-convert', 'invoice-mismatch'],
    ],
  ] as const)('flags %s', (_case, invoices, conversions, flags) => {
    expect(invoiceFlags(invoices, conversions)).toEqual(flags);
  });
});

function from(receiptReference: string | null, awaitedBounces: string[] = []) {
  return { amount: 5n, receiptReference, awaitedBounces };
}

describe('bouncedChequeFlags (area 5, design §5.3)', () => {
  const BOUNCES = new Map([
    ['chq-1', { reference: 'mv-3', on: CalendarDate.fromString('2026-12-20') }],
    ['chq-2', { reference: 'mv-9', on: CalendarDate.fromString('2026-12-21') }],
  ]);

  it.each([
    ['no settlement', [], []],
    ['a receipt that did not bounce', [from('rcp-1')], []],
    ['a credit spend', [from(null)], []],
    ['a bounced cheque', [from('rcp-1'), from('chq-1')], ['bounced-cheque']],
    [
      'a bounced cheque awaiting collection',
      [from('chq-1', ['mv-3'])],
      ['bounced-cheque-awaiting'],
    ],
    [
      'two cheques that differ, once each, in order',
      [from('chq-1', ['mv-3']), from('chq-2', ['mv-3']), from('chq-2')],
      ['bounced-cheque', 'bounced-cheque-awaiting'],
    ],
  ])('flags %s', (_, settlements, flags) => {
    expect(
      bouncedChequeFlags(
        settlements,
        (reference) => BOUNCES.get(reference) ?? null,
      ),
    ).toEqual(flags);
  });
});
