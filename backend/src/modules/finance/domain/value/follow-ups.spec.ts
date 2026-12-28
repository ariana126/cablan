import { CalendarDate } from './calendar-date.vo';
import { FollowUp, followUps } from './follow-ups';
import { LinkedInvoice } from './linked-invoice';
import { ProformaFlag } from './proforma-flags';
import { PlanObligation, PlanReceipt } from './sales-plan';
import {
  SalesStanding,
  StandingInvoice,
  StandingProforma,
  StandingReturn,
} from './sales-standing';

const day = (iso: string) => CalendarDate.fromString(iso);
const TODAY = day('2026-12-31');
const CUSTOMER = { detailCode: '02/1/002', name: 'الکتریک پارس' };
const OTHER = { detailCode: '02/5/700', name: 'پناهنده' };

function standing(overrides: Partial<SalesStanding>): SalesStanding {
  return {
    today: TODAY,
    proformas: [],
    invoices: [],
    receipts: [],
    openings: [],
    returns: [],
    invoicesWithoutTerms: [],
    ...overrides,
  };
}

/** Firm, 30,000,000, due 1405/09/15. */
function obligation(overrides: Partial<PlanObligation> = {}): PlanObligation {
  return {
    title: 'پیش‌پرداخت',
    kind: 'firm',
    dueDate: day('2026-12-06'),
    stillOwed: 30_000_000n,
    heldByReturn: null,
    ...overrides,
  };
}

const PAID = obligation({ stillOwed: 0n });

/** Approved, 100,000,000, in step with the sales data and nothing to do on it. */
function proforma(overrides: Partial<StandingProforma> = {}): StandingProforma {
  return {
    reference: 'ref-1',
    number: '1405090801',
    customer: CUSTOMER,
    finalAmount: 100_000_000n,
    mismatched: false,
    termsIncomplete: false,
    obligations: [],
    status: 'approved',
    validUntil: day('2026-12-11'),
    flags: [],
    toConvert: [],
    ...overrides,
  };
}

/** With no detail code. */
const nameless = (overrides: Partial<StandingProforma>) =>
  proforma({ customer: null, flags: ['no-detail-code'], ...overrides });

/** With one invoice to convert. */
const unconverted = (number: string, amount: bigint, date: string) =>
  proforma({ toConvert: [linked(number, amount, date)] });

/** Awaiting, with `flags`. */
const awaiting = (
  flags: readonly ProformaFlag[],
  overrides: Partial<StandingProforma> = {},
) => proforma({ status: 'awaiting', flags, ...overrides });

function invoice(overrides: Partial<StandingInvoice> = {}): StandingInvoice {
  return {
    reference: 'inv-10800',
    number: '10800',
    customer: OTHER,
    mismatched: false,
    obligations: [],
    flags: [],
    ...overrides,
  };
}

function linked(number: string, amount: bigint, date: string): LinkedInvoice {
  return {
    reference: `inv-${number}`,
    number,
    date: day(date),
    proformaReference: 'ref-1',
    amountForProforma: amount,
    totalAmount: amount,
  };
}

/** A cash receipt with all of `amount` unallocated. */
function cash(
  voucher: string,
  amount: bigint,
  overrides: Partial<PlanReceipt> = {},
): PlanReceipt {
  return {
    reference: `rcp-${voucher}-1`,
    receipt: {
      reference: `rcp-${voucher}-1`,
      kind: 'cash',
      customer: CUSTOMER,
      date: day('2026-12-15'),
      voucherNumber: voucher,
      lineInVoucher: null,
      description: null,
      cheque: null,
      amount,
      chequeMismatch: false,
    },
    customer: CUSTOMER,
    used: 0n,
    unallocated: amount,
    bouncedFlag: null,
    ...overrides,
  };
}

/** A cheque in hand due 1405/11/02, with all of `amount` unallocated. */
function cheque(
  number: string,
  amount: bigint,
  overrides: Partial<PlanReceipt> = {},
): PlanReceipt {
  const { receipt } = cash('530', amount);
  return {
    ...cash('530', amount),
    reference: `chq-530-${number}`,
    receipt: {
      ...receipt!,
      reference: `chq-530-${number}`,
      kind: 'cheque',
      cheque: {
        number,
        bank: null,
        dueDate: day('2027-01-22'),
        standing: { state: 'in-hand', bounce: null },
      },
    },
    ...overrides,
  };
}

/** `cheque`, bounced: nothing of it is left to allocate. */
function bouncedCheque(
  number: string,
  amount: bigint,
  bouncedFlag: PlanReceipt['bouncedFlag'],
): PlanReceipt {
  const item = cheque(number, amount);
  return {
    ...item,
    unallocated: 0n,
    bouncedFlag,
    receipt: {
      ...item.receipt!,
      cheque: {
        ...item.receipt!.cheque!,
        standing: {
          state: 'bounced',
          bounce: { reference: 'mv-3', on: day('2026-12-23') },
        },
      },
    },
  };
}

function returned(overrides: Partial<StandingReturn> = {}): StandingReturn {
  return {
    status: 'undecided',
    number: '7811',
    reference: 'ret-7811',
    date: day('2026-12-30'),
    amount: 20_000_000n,
    customer: CUSTOMER,
    invoice: { reference: 'inv-10347', number: '10347' },
    ...overrides,
  };
}

const heldBy = (kind: 'undecided-return' | 'return-mismatch') => ({
  kind,
  invoiceReference: 'inv-10347',
  invoiceNumber: '10347',
});

const RETURN_ITEM: FollowUp = {
  kind: 'undecided-return',
  date: day('2026-12-30'),
  amount: 20_000_000n,
  customer: CUSTOMER,
  title: 'مرجوعی 7811 · فاکتور 10347',
  proformaReference: null,
  invoiceReference: null,
};

/** Kind, date, amount and title of each. */
const brief = (items: readonly FollowUp[]) =>
  items.map((item) => [
    item.kind,
    item.date?.asString() ?? null,
    item.amount,
    item.title,
  ]);

describe('followUps', () => {
  it('asks nothing when nothing needs anyone', () => {
    expect(
      followUps(
        standing({
          proformas: [
            proforma({
              obligations: [PAID, obligation({ dueDate: TODAY })],
            }),
          ],
          invoices: [invoice({ obligations: [PAID] })],
          receipts: [cash('520', 20_000_000n, { unallocated: 0n })],
        }),
      ),
    ).toEqual([]);
  });

  describe("the sales plan's decisions", () => {
    it("takes the plan's decisions as they are", () => {
      const items = followUps(
        standing({
          proformas: [proforma({ obligations: [obligation()] })],
          receipts: [bouncedCheque('594227', 8_000_000n, 'bounced-cheque')],
        }),
      );

      expect(items).toEqual([
        {
          kind: 'bounced-cheque',
          date: day('2027-01-22'),
          amount: 8_000_000n,
          customer: CUSTOMER,
          title: 'چک 594227',
          proformaReference: null,
          invoiceReference: null,
        },
        {
          kind: 'overdue-firm',
          date: day('2026-12-06'),
          amount: 30_000_000n,
          customer: CUSTOMER,
          title: 'پیش‌پرداخت · 1405090801',
          proformaReference: 'ref-1',
          invoiceReference: null,
        },
      ]);
    });

    it('lists a mismatched pro-forma once, for what it owes, never as overdue too', () => {
      const items = followUps(
        standing({
          proformas: [
            proforma({
              finalAmount: 110_000_000n,
              mismatched: true,
              flags: ['obligations-mismatch'],
              obligations: [
                obligation(),
                obligation({ kind: 'forecast', stillOwed: 70_000_000n }),
              ],
            }),
          ],
        }),
      );

      expect(brief(items)).toEqual([
        ['proforma-mismatch', null, 100_000_000n, 'پیش‌فاکتور 1405090801'],
      ]);
    });

    it('lists a paid pro-forma whose amount changed', () => {
      const items = followUps(
        standing({
          proformas: [proforma({ mismatched: true, obligations: [PAID] })],
        }),
      );

      expect(items).toEqual([
        {
          kind: 'proforma-mismatch',
          date: null,
          amount: 0n,
          customer: CUSTOMER,
          title: 'پیش‌فاکتور 1405090801',
          proformaReference: 'ref-1',
          invoiceReference: null,
        },
      ]);
    });
  });

  describe('returns', () => {
    it.each<[string, bigint]>([
      ["not the invoice's debt", 14_000_000n],
      ['of a paid invoice', 0n],
    ])('lists one by its own amount, %s', (_case, stillOwed) => {
      const items = followUps(
        standing({
          proformas: [
            proforma({
              obligations: [
                obligation({
                  stillOwed,
                  heldByReturn: heldBy('undecided-return'),
                }),
              ],
            }),
          ],
          returns: [returned()],
        }),
      );

      expect(items).toEqual([RETURN_ITEM]);
    });

    it('lists two returns of one invoice apart', () => {
      const items = followUps(
        standing({
          returns: [
            returned({ number: '7812', amount: 3_000_000n }),
            returned({ amount: 5_000_000n }),
          ],
        }),
      );

      expect(brief(items)).toEqual([
        [
          'undecided-return',
          '2026-12-30',
          5_000_000n,
          'مرجوعی 7811 · فاکتور 10347',
        ],
        [
          'undecided-return',
          '2026-12-30',
          3_000_000n,
          'مرجوعی 7812 · فاکتور 10347',
        ],
      ]);
    });

    it('lists a mismatched one in place of what its invoice owes, and one from before the start', () => {
      const items = followUps(
        standing({
          proformas: [
            proforma({
              obligations: [
                obligation({ heldByReturn: heldBy('return-mismatch') }),
              ],
            }),
          ],
          returns: [
            returned({
              status: 'mismatched',
              number: null,
              date: null,
              invoice: { reference: 'inv-10347', number: null },
            }),
            returned({ status: 'before-start', number: '7700', invoice: null }),
          ],
        }),
      );

      expect(brief(items)).toEqual([
        [
          'return-mismatch',
          null,
          20_000_000n,
          'مرجوعی ret-7811 · فاکتور inv-10347',
        ],
        ['return-before-start', '2026-12-30', 20_000_000n, 'مرجوعی 7700'],
      ]);
    });
  });

  it('lists each invoice to convert, whatever the status of its pro-forma', () => {
    const items = followUps(
      standing({
        proformas: [
          proforma({
            status: 'closed',
            flags: ['invoice-to-convert'],
            toConvert: [
              linked('10350', 5_000_000n, '2026-12-25'),
              linked('10347', 20_000_000n, '2026-12-23'),
            ],
          }),
        ],
      }),
    );

    expect(items).toEqual([
      {
        kind: 'invoice-to-convert',
        date: day('2026-12-23'),
        amount: 20_000_000n,
        customer: CUSTOMER,
        title: 'فاکتور 10347 · 1405090801',
        proformaReference: 'ref-1',
        invoiceReference: null,
      },
      {
        kind: 'invoice-to-convert',
        date: day('2026-12-25'),
        amount: 5_000_000n,
        customer: CUSTOMER,
        title: 'فاکتور 10350 · 1405090801',
        proformaReference: 'ref-1',
        invoiceReference: null,
      },
    ]);
  });

  it('lists an invoice without terms, for its unlinked part', () => {
    const items = followUps(
      standing({
        invoicesWithoutTerms: [
          {
            reference: 'inv-10900',
            number: '10900',
            date: day('2026-12-24'),
            customer: OTHER,
            amount: 10_000_000n,
            totalAmount: 50_000_000n,
          },
        ],
      }),
    );

    expect(items).toEqual([
      {
        kind: 'invoice-without-terms',
        date: day('2026-12-24'),
        amount: 10_000_000n,
        customer: OTHER,
        title: 'فاکتور 10900',
        proformaReference: null,
        invoiceReference: 'inv-10900',
      },
    ]);
  });

  describe('unallocated money', () => {
    it("adds up a customer's unallocated receipts", () => {
      const mismatched = cash('540', 4_000_000n);
      const items = followUps(
        standing({
          receipts: [
            cash('520', 20_000_000n),
            cheque('594227', 8_000_000n),
            cheque('594228', 7_000_000n),
            {
              ...mismatched,
              receipt: {
                ...mismatched.receipt!,
                kind: 'cheque',
                chequeMismatch: true,
              },
            },
            cash('521', 9_000_000n, { unallocated: 0n }),
          ],
        }),
      );

      expect(items).toMatchObject([
        { kind: 'cheque-mismatch', amount: 4_000_000n },
        {
          kind: 'unallocated-receipt',
          date: null,
          amount: 35_000_000n,
          customer: CUSTOMER,
          title: '3 دریافت',
          proformaReference: null,
          invoiceReference: null,
        },
      ]);
    });

    it('gives each customer its own item', () => {
      const items = followUps(
        standing({
          receipts: [
            cash('520', 20_000_000n, { unallocated: 2_000_000n }),
            cash('521', 9_000_000n, { customer: OTHER }),
          ],
        }),
      );

      expect(items.map((item) => [item.customer, item.amount])).toEqual([
        [OTHER, 9_000_000n],
        [CUSTOMER, 2_000_000n],
      ]);
    });

    it('asks nothing for bounced money', () => {
      expect(
        followUps(
          standing({
            receipts: [bouncedCheque('594227', 8_000_000n, null)],
          }),
        ),
      ).toEqual([]);
    });
  });

  it('lists expiry only while awaiting', () => {
    const items = followUps(
      standing({
        proformas: [
          awaiting(['expired'], { validUntil: day('2026-12-30') }),
          awaiting(['expires-soon'], {
            number: '1405090802',
            validUntil: day('2026-12-31'),
          }),
          awaiting([], { validUntil: day('2027-01-04') }),
          proforma({ validUntil: day('2026-12-30') }),
        ],
      }),
    );

    expect(brief(items)).toEqual([
      ['expired-proforma', '2026-12-30', 100_000_000n, 'پیش‌فاکتور 1405090801'],
      [
        'expiring-proforma',
        '2026-12-31',
        100_000_000n,
        'پیش‌فاکتور 1405090802',
      ],
    ]);
  });

  it('lists a missing validity date only while awaiting', () => {
    const items = followUps(
      standing({
        proformas: (['awaiting', 'approved', 'void', 'closed'] as const).map(
          (status) =>
            proforma({
              status,
              validUntil: null,
              flags: ['no-validity-date'],
            }),
        ),
      }),
    );

    expect(items).toEqual([
      {
        kind: 'no-validity-date',
        date: null,
        amount: 100_000_000n,
        customer: CUSTOMER,
        title: 'پیش‌فاکتور 1405090801',
        proformaReference: 'ref-1',
        invoiceReference: null,
      },
    ]);
  });

  it('lists a missing detail code while it matters', () => {
    const later = day('2027-01-22');
    const items = followUps(
      standing({
        proformas: [
          nameless({ number: '1', status: 'awaiting' }),
          nameless({ number: '2' }),
          nameless({
            number: '3',
            status: 'closed',
            obligations: [
              obligation({ dueDate: later, stillOwed: 5_000_000n }),
            ],
          }),
          nameless({ number: '4', status: 'closed', obligations: [PAID] }),
          nameless({ number: '5', status: 'void' }),
        ],
        invoices: [
          invoice({
            customer: null,
            flags: ['no-detail-code'],
            obligations: [
              obligation({ dueDate: later, stillOwed: 20_000_000n }),
              obligation({ dueDate: later, stillOwed: 30_000_000n }),
            ],
          }),
        ],
      }),
    );

    expect(items).toMatchObject([
      { title: 'پیش‌فاکتور 1', amount: 100_000_000n, customer: null },
      { title: 'پیش‌فاکتور 2', amount: 100_000_000n },
      { title: 'پیش‌فاکتور 3', amount: 100_000_000n },
      {
        title: 'فاکتور 10800',
        amount: 50_000_000n,
        proformaReference: null,
        invoiceReference: 'inv-10800',
      },
    ]);
    expect(new Set(items.map(({ kind }) => kind))).toEqual(
      new Set(['no-detail-code']),
    );
  });

  it('puts one document in each group that needs work', () => {
    const items = followUps(
      standing({
        proformas: [
          awaiting(['no-validity-date', 'no-detail-code'], {
            customer: null,
            validUntil: null,
          }),
        ],
      }),
    );

    expect(items.map(({ kind }) => kind)).toEqual([
      'no-detail-code',
      'no-validity-date',
    ]);
  });

  it('sorts by kind, date, then amount, then title', () => {
    const items = followUps(
      standing({
        proformas: [
          unconverted('4', 5_000_000n, '2026-12-25'),
          unconverted('10', 9_000_000n, '2026-12-25'),
          unconverted('9', 9_000_000n, '2026-12-25'),
          unconverted('7', 1_000_000n, '2026-12-24'),
        ],
        receipts: [bouncedCheque('594227', 8_000_000n, 'bounced-cheque')],
        returns: [
          returned({ status: 'mismatched', number: null, date: null }),
          returned({ status: 'mismatched', number: '7820' }),
        ],
      }),
    );

    expect(items.map(({ title }) => title)).toEqual([
      'چک 594227',
      'مرجوعی 7820 · فاکتور 10347',
      'مرجوعی ret-7811 · فاکتور 10347',
      'فاکتور 7 · 1405090801',
      'فاکتور 9 · 1405090801',
      'فاکتور 10 · 1405090801',
      'فاکتور 4 · 1405090801',
    ]);
  });

  it('follows an overdue opening obligation up like any overdue firm one, on the customer’s account', () => {
    const dueDate = day('2026-12-06');

    expect(
      followUps(
        standing({
          openings: [
            {
              customer: CUSTOMER,
              obligations: [obligation({ title: 'تعهد اولیه', dueDate })],
            },
          ],
        }),
      ),
    ).toEqual([
      {
        kind: 'overdue-firm',
        date: dueDate,
        amount: 30_000_000n,
        customer: CUSTOMER,
        title: 'تعهد اولیه',
        proformaReference: null,
        invoiceReference: null,
      },
    ]);
  });
});
