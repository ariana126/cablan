import { ProformaListItem } from '@finance/application/queries/proforma.read-model';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { Obligation } from '@finance/domain/value/obligation';
import { SettlementTerm } from '@finance/domain/value/settlement-term';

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
      paymentTerms: { method: null, description: null },
    },
    status: 'awaiting',
    approvalDate: null,
    flags: ['no-validity-date', 'no-detail-code'],
    invoiceCount: 0,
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

  it.each([0, 2])('carries an invoice count of %p as a number', (count) => {
    expect(
      ProformaView.of({ ...proforma(1n), invoiceCount: count }).invoiceCount,
    ).toBe(count);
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

const NO_SETTLEMENT = {
  version: 0,
  settlement: null,
  deliveries: [],
  obligations: [],
  invoices: [],
  obligationInvoices: new Map(),
  invoiceNumbers: new Map(),
  historyReturns: new Map(),
  obligationSettlements: new Map(),
  endings: { void: null, close: null },
  link: null,
  linkedFrom: [],
  canLink: true,
  termsProposal: null,
  proformaNumbers: new Map(),
};

describe('ProformaDetailView', () => {
  it('carries the allowed moves and each move of the history, newest first as given', () => {
    const view = ProformaDetailView.of({
      ...proforma(1n),
      status: 'approved',
      approvalDate: CalendarDate.fromString('2026-12-18'),
      allowedMoves: ['step-back', 'void', 'close'],
      ...NO_SETTLEMENT,
      history: [
        {
          move: 'step-back',
          fromStatus: 'approved',
          toStatus: 'awaiting',
          by: { userId: 'user-2', name: 'فرهادی' },
          at: new Date('2026-12-19T07:00:00.000Z'),
          reason: 'دلیل',
          approvalDate: null,
          invoiceReference: null,
        },
        {
          move: 'approve',
          fromStatus: 'awaiting',
          toStatus: 'approved',
          by: { userId: 'user-1', name: 'کریمی' },
          at: new Date('2026-12-18T07:00:00.000Z'),
          reason: null,
          approvalDate: CalendarDate.fromString('2026-12-18'),
          invoiceReference: null,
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
        invoice: null,
        salesReturn: null,
        linkedProforma: null,
      },
      {
        move: 'approve',
        fromStatus: 'awaiting',
        toStatus: 'approved',
        by: 'کریمی',
        at: '2026-12-18T07:00:00.000Z',
        reason: null,
        approvalDate: '2026-12-18',
        invoice: null,
        salesReturn: null,
        linkedProforma: null,
      },
    ]);
  });

  it('shows a pro-forma nobody acted on with Nosa’s payment terms and no settlement', () => {
    const item = proforma(1n);
    const view = ProformaDetailView.of({
      ...item,
      proforma: {
        ...item.proforma,
        paymentTerms: {
          method: '60 درصد پیش پرداخت',
          description: 'تحویل در دو مرحله',
        },
      },
      allowedMoves: ['approve', 'void'],
      history: [],
      ...NO_SETTLEMENT,
    });

    expect(view).toMatchObject({
      version: 0,
      nosaPaymentMethod: '60 درصد پیش پرداخت',
      nosaDescription: 'تحویل در دو مرحله',
      settlementTerms: null,
      deliveries: [],
      obligations: [],
    });
  });

  it('carries the terms as entered and as resolved, the deliveries and the obligations', () => {
    const prepayment = SettlementTerm.of({
      prepayment: true,
      amount: { kind: 'percentage', percent: 30 },
      methods: ['cash'],
      due: { basis: 'after-approval', days: 3 },
    });
    const rest = SettlementTerm.of({
      prepayment: false,
      amount: { kind: 'remainder' },
      methods: ['goods', 'cheque'],
      due: { basis: 'after-invoice', days: 30, deliveryNumber: 1 },
    });

    const view = ProformaDetailView.of({
      ...proforma(165_920_000n),
      ...NO_SETTLEMENT,
      status: 'approved',
      approvalDate: CalendarDate.fromString('2026-12-10'),
      allowedMoves: ['step-back', 'void', 'close'],
      history: [],
      version: 4,
      settlement: {
        terms: [
          {
            term: prepayment,
            title: 'پیش‌پرداخت',
            resolvedAmount: 49_776_000n,
            dueOn: CalendarDate.fromString('2026-12-13'),
          },
          {
            term: rest,
            title: 'قسط 1',
            resolvedAmount: 116_144_000n,
            dueOn: null,
          },
        ],
        total: 165_920_000n,
        finalAmount: 165_920_000n,
        complete: false,
      },
      deliveries: [{ number: 1, date: null, note: 'مرحله اول' }],
      obligations: [
        Obligation.fromPersistence({
          id: 'obligation-1',
          termPosition: 0,
          termTitle: 'پیش‌پرداخت',
          kind: 'firm',
          amount: 49_776_000n,
          dueDate: CalendarDate.fromString('2026-12-13'),
          methods: ['cash'],
          state: 'out',
          outReason: 'delivery-date-changed',
          outAt: new Date('2026-12-11T06:30:00.000Z'),
          outVersion: 4,
          conversionId: null,
        }),
      ],
      invoices: [],
      obligationInvoices: new Map(),
      invoiceNumbers: new Map(),
      historyReturns: new Map(),
      obligationSettlements: new Map([
        [
          'obligation-1',
          {
            settled: 13_000_000n,
            released: 0n,
            stillOwed: 36_776_000n,
            settlements: [
              {
                id: 'settlement-1',
                kind: 'allocation',
                amount: 13_000_000n,
                accountDetailCode: '02/1/002',
                receipt: {
                  reference: 'rcp-520-1',
                  label: 'دریافت سند 520',
                  description: 'واریز به ملی 6007',
                  inNosa: true,
                },
                returnNumber: null,
              },
            ],
          },
        ],
      ]),
    });

    expect(view.version).toBe(4);
    expect(view.settlementTerms).toEqual({
      terms: [
        {
          title: 'پیش‌پرداخت',
          prepayment: true,
          amountKind: 'percentage',
          amount: 30,
          resolvedAmount: 49_776_000,
          methods: ['cash'],
          dueBasis: 'after-approval',
          dueDate: null,
          dueDays: 3,
          deliveryNumber: null,
          dueOn: '2026-12-13',
        },
        {
          title: 'قسط 1',
          prepayment: false,
          amountKind: 'remainder',
          amount: null,
          resolvedAmount: 116_144_000,
          methods: ['cheque', 'goods'],
          dueBasis: 'after-invoice',
          dueDate: null,
          dueDays: 30,
          deliveryNumber: 1,
          dueOn: null,
        },
      ],
      total: 165_920_000,
      finalAmount: 165_920_000,
      complete: false,
    });
    expect(view.deliveries).toEqual([
      { number: 1, date: null, note: 'مرحله اول' },
    ]);
    expect(view.obligations).toEqual([
      {
        id: 'obligation-1',
        termTitle: 'پیش‌پرداخت',
        kind: 'firm',
        amount: 49_776_000,
        dueDate: '2026-12-13',
        methods: ['cash'],
        state: 'out',
        outReason: 'delivery-date-changed',
        outAt: '2026-12-11T06:30:00.000Z',
        invoice: null,
        outInvoice: null,
        settled: 13_000_000,
        released: 0,
        stillOwed: 36_776_000,
        settlements: [
          {
            id: 'settlement-1',
            kind: 'allocation',
            amount: 13_000_000,
            accountDetailCode: '02/1/002',
            receipt: {
              reference: 'rcp-520-1',
              label: 'دریافت سند 520',
              description: 'واریز به ملی 6007',
              inNosa: true,
            },
            returnNumber: null,
          },
        ],
      },
    ]);
  });

  it('names the invoices obligations and history entries concern, the number null once Nosa no longer links it, and lists the invoices', () => {
    const converted = (id: string, conversionId: string | null) =>
      Obligation.fromPersistence({
        id,
        termPosition: 1,
        termTitle: 'قسط 1',
        kind: conversionId === null ? 'forecast' : 'firm',
        amount: 3_500_000n,
        dueDate: CalendarDate.fromString('2027-01-22'),
        methods: ['cheque'],
        state: conversionId === null ? 'out' : 'active',
        outReason: conversionId === null ? 'converted' : null,
        outAt:
          conversionId === null ? new Date('2026-12-07T06:30:00.000Z') : null,
        outVersion: conversionId === null ? 4 : null,
        conversionId,
      });

    const view = ProformaDetailView.of({
      ...proforma(100_000_000n),
      allowedMoves: ['close'],
      ...NO_SETTLEMENT,
      history: [
        {
          move: 'convert-invoice',
          fromStatus: 'approved',
          toStatus: 'approved',
          by: { userId: 'user-1', name: 'کریمی' },
          at: new Date('2026-12-07T06:30:00.000Z'),
          reason: null,
          approvalDate: null,
          invoiceReference: 'inv-2',
        },
      ],
      obligations: [
        converted('firm-1', 'conversion-1'),
        converted('forecast-1', null),
      ],
      obligationInvoices: new Map([
        ['firm-1', { invoice: 'inv-1', outInvoice: null }],
        ['forecast-1', { invoice: null, outInvoice: 'inv-2' }],
      ]),
      invoiceNumbers: new Map([['inv-1', '1405100101']]),
      historyReturns: new Map(),
      obligationSettlements: new Map(),
      invoices: [
        {
          reference: 'inv-1',
          number: '1405100101',
          date: CalendarDate.fromString('2026-12-23'),
          amountForProforma: 10_000_000n,
          totalAmount: 12_000_000n,
          linked: true,
          status: 'converted',
          canConvert: false,
          canUndo: true,
          returns: [],
        },
        {
          reference: 'inv-2',
          number: null,
          date: null,
          amountForProforma: null,
          totalAmount: null,
          linked: false,
          status: 'converted',
          canConvert: false,
          canUndo: true,
          returns: [],
        },
      ],
    });

    expect(view.history[0].invoice).toEqual({
      reference: 'inv-2',
      number: null,
    });
    expect(
      view.obligations.map(({ id, invoice, outInvoice }) => ({
        id,
        invoice,
        outInvoice,
      })),
    ).toEqual([
      {
        id: 'firm-1',
        invoice: { reference: 'inv-1', number: '1405100101' },
        outInvoice: null,
      },
      {
        id: 'forecast-1',
        invoice: null,
        outInvoice: { reference: 'inv-2', number: null },
      },
    ]);
    expect(view.invoices).toEqual([
      {
        reference: 'inv-1',
        number: '1405100101',
        date: '2026-12-23',
        amountForProforma: 10_000_000,
        totalAmount: 12_000_000,
        linked: true,
        status: 'converted',
        canConvert: false,
        canUndo: true,
        returns: [],
      },
      {
        reference: 'inv-2',
        number: null,
        date: null,
        amountForProforma: null,
        totalAmount: null,
        linked: false,
        status: 'converted',
        canConvert: false,
        canUndo: true,
        returns: [],
      },
    ]);
  });
});
