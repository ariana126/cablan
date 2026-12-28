import { CalendarDate } from './calendar-date.vo';
import { ChequeStanding } from './cheque-standing';
import { Receipt } from './receipt';
import {
  planAmounts,
  PlanDecision,
  PlanEntry,
  PlanInvoice,
  PlanObligation,
  PlanOpening,
  PlanProforma,
  PlanReceipt,
  salesPlan,
} from './sales-plan';

const day = (iso: string) => CalendarDate.fromString(iso);
const TODAY = day('2026-12-31');
const YESTERDAY = day('2026-12-30');
const CUSTOMER = { detailCode: '02/1/002', name: 'الکتریک پارس' };
const NOTHING = { entries: [], decisions: [] };

function obligation(overrides: Partial<PlanObligation> = {}): PlanObligation {
  return {
    title: 'قسط 1',
    kind: 'firm',
    dueDate: day('2027-01-21'),
    stillOwed: 14_000_000n,
    heldByReturn: null,
    ...overrides,
  };
}

function proforma(
  obligations: PlanObligation[],
  overrides: Partial<PlanProforma> = {},
): PlanProforma {
  return {
    reference: 'ref-1',
    number: '1405090801',
    customer: CUSTOMER,
    finalAmount: 100_000_000n,
    mismatched: false,
    termsIncomplete: false,
    obligations,
    ...overrides,
  };
}

/** Invoice 10800, with terms of its own. */
function invoice(
  obligations: PlanObligation[],
  overrides: Partial<PlanInvoice> = {},
): PlanInvoice {
  return {
    reference: 'inv-10800',
    number: '10800',
    customer: CUSTOMER,
    mismatched: false,
    obligations,
    ...overrides,
  };
}

/** A deposit in voucher 520 on 2026-12-15, nothing used of it. */
function deposit(
  amount: bigint,
  overrides: Partial<PlanReceipt> = {},
  facts: Partial<Receipt> = {},
): PlanReceipt {
  return {
    reference: 'rcp-520-1',
    receipt: {
      reference: 'rcp-520-1',
      kind: 'cash',
      customer: CUSTOMER,
      date: day('2026-12-15'),
      voucherNumber: '520',
      lineInVoucher: null,
      description: 'واریز به ملی 6007',
      cheque: null,
      amount,
      chequeMismatch: false,
      ...facts,
    },
    customer: CUSTOMER,
    used: 0n,
    unallocated: amount,
    bouncedFlag: null,
    ...overrides,
  };
}

/** Cheque 594227 of 8,000,000 due 2027-01-22. */
function cheque(
  standing: ChequeStanding,
  overrides: Partial<PlanReceipt> = {},
): PlanReceipt {
  return deposit(8_000_000n, overrides, {
    kind: 'cheque',
    description: null,
    cheque: {
      number: '594227',
      bank: null,
      dueDate: day('2027-01-22'),
      standing,
    },
  });
}

const BOUNCED: ChequeStanding = {
  state: 'bounced',
  bounce: { reference: 'mv-3', on: day('2026-12-23') },
};

function planOf(sources: {
  proformas?: PlanProforma[];
  invoices?: PlanInvoice[];
  receipts?: PlanReceipt[];
  openings?: PlanOpening[];
}) {
  const { entries, decisions } = wholePlanOf(sources);
  return { entries, decisions };
}

/** The same with area 8's issues that owe nothing. */
function wholePlanOf(sources: Parameters<typeof planOf>[0]) {
  return salesPlan({
    today: TODAY,
    proformas: [],
    invoices: [],
    receipts: [],
    openings: [],
    ...sources,
  });
}

/** An entry of the pro-forma's first instalment. */
function entry(overrides: Partial<PlanEntry>): PlanEntry {
  return {
    column: 'firm',
    date: day('2027-01-21'),
    amount: 14_000_000n,
    unallocated: 0n,
    customer: CUSTOMER,
    title: 'قسط 1 · 1405090801',
    chequeState: null,
    proformaReference: 'ref-1',
    invoiceReference: null,
    ...overrides,
  };
}

/** A decision about the pro-forma itself. */
function decision(overrides: Partial<PlanDecision>): PlanDecision {
  return {
    kind: 'proforma-mismatch',
    dueDate: null,
    amount: 100_000_000n,
    customer: CUSTOMER,
    title: 'پیش‌فاکتور 1405090801',
    proformaReference: 'ref-1',
    invoiceReference: null,
    ...overrides,
  };
}

describe('salesPlan', () => {
  describe('receipts', () => {
    it('counts a deposit whole on its date', () => {
      const receipts = [
        deposit(20_000_000n, { used: 13_000_000n, unallocated: 7_000_000n }),
      ];

      expect(planOf({ receipts })).toEqual({
        entries: [
          entry({
            column: 'received',
            date: day('2026-12-15'),
            amount: 20_000_000n,
            unallocated: 7_000_000n,
            title: 'واریز به ملی 6007',
            proformaReference: null,
          }),
        ],
        decisions: [],
      });
    });

    it.each<[string, string | null, string]>([
      ['its description, trimmed', ' واریز به ملت ', 'واریز به ملت'],
      ['its voucher without a description', null, 'دریافت سند 520'],
      ['its voucher when the description is blank', '  ', 'دریافت سند 520'],
    ])(
      'names a receipt other than a cheque by %s',
      (_case, description, title) => {
        const receipts = [
          deposit(1n, {}, { description }),
          deposit(1n, {}, { description, chequeMismatch: true }),
        ];

        const { entries, decisions } = planOf({ receipts });

        expect([...entries, ...decisions].map((each) => each.title)).toEqual([
          title,
          title,
        ]);
      },
    );

    it('names a cheque by its number, whatever its description', () => {
      const received = cheque({ state: 'in-hand', bounce: null });
      const receipt = { ...received.receipt!, description: 'دریافت چک' };

      const { entries } = planOf({ receipts: [{ ...received, receipt }] });

      expect(entries[0].title).toBe('چک 594227');
    });

    it('counts a cheque on its due date, never its receipt date', () => {
      const receipts = [cheque({ state: 'passed-on', bounce: null })];

      expect(planOf({ receipts })).toEqual({
        entries: [
          entry({
            column: 'cheques',
            date: day('2027-01-22'),
            amount: 8_000_000n,
            unallocated: 8_000_000n,
            title: 'چک 594227',
            chequeState: 'passed-on',
            proformaReference: null,
          }),
        ],
        decisions: [],
      });
    });

    it.each(['bounced-cheque', 'bounced-cheque-awaiting'] as const)(
      'lists a bounced cheque that paid something (%s)',
      (bouncedFlag) => {
        const receipts = [
          cheque(BOUNCED, { used: 5_000_000n, unallocated: 0n, bouncedFlag }),
        ];

        expect(planOf({ receipts })).toEqual({
          entries: [],
          decisions: [
            decision({
              kind: bouncedFlag,
              dueDate: day('2027-01-22'),
              amount: 8_000_000n,
              title: 'چک 594227',
              proformaReference: null,
            }),
          ],
        });
      },
    );

    it('drops a bounced cheque that paid nothing', () => {
      const receipts = [cheque(BOUNCED, { unallocated: 0n })];

      expect(planOf({ receipts })).toEqual(NOTHING);
    });

    it('lists a line that doesn’t match its cheques', () => {
      const receipts = [
        deposit(15_000_000n, {}, { kind: 'cheque', chequeMismatch: true }),
      ];

      expect(planOf({ receipts })).toEqual({
        entries: [],
        decisions: [
          decision({
            kind: 'cheque-mismatch',
            amount: 15_000_000n,
            title: 'واریز به ملی 6007',
            proformaReference: null,
          }),
        ],
      });
    });

    it.each<[string, PlanReceipt]>([
      [
        'a deposit',
        deposit(10_000_000n, { used: 12_000_000n, unallocated: 0n }),
      ],
      [
        'a line that doesn’t match its cheques either',
        deposit(
          10_000_000n,
          { used: 12_000_000n, unallocated: 0n },
          { chequeMismatch: true },
        ),
      ],
    ])(
      'lists a receipt used beyond its amount, whole: %s',
      (_case, receipt) => {
        expect(planOf({ receipts: [receipt] })).toEqual({
          entries: [],
          decisions: [
            decision({
              kind: 'receipt-mismatch',
              amount: 10_000_000n,
              title: 'واریز به ملی 6007',
              proformaReference: null,
            }),
          ],
        });
      },
    );

    it('lists a bounced cheque used beyond its amount as a receipt mismatch alone', () => {
      const receipts = [
        cheque(BOUNCED, {
          used: 9_000_000n,
          unallocated: 0n,
          bouncedFlag: 'bounced-cheque',
        }),
      ];

      expect(planOf({ receipts })).toEqual({
        entries: [],
        decisions: [
          decision({
            kind: 'receipt-mismatch',
            amount: 8_000_000n,
            title: 'چک 594227',
            proformaReference: null,
          }),
        ],
      });
    });

    it('lists a used receipt no longer held', () => {
      const receipts = [
        deposit(0n, { receipt: null, used: 12_000_000n, unallocated: 0n }),
      ];

      expect(planOf({ receipts })).toEqual({
        entries: [],
        decisions: [
          decision({
            kind: 'receipt-mismatch',
            amount: 12_000_000n,
            title: 'دریافت rcp-520-1',
            proformaReference: null,
          }),
        ],
      });
    });

    it('drops a receipt no longer held that paid nothing', () => {
      const receipts = [deposit(0n, { receipt: null })];

      expect(planOf({ receipts })).toEqual(NOTHING);
    });
  });

  describe('pro-formas', () => {
    it('counts what obligations still owe', () => {
      const proformas = [
        proforma([
          obligation(),
          obligation({
            title: 'قسط 2',
            kind: 'forecast',
            dueDate: day('2027-02-20'),
            stillOwed: 21_000_000n,
          }),
        ]),
      ];

      expect(planOf({ proformas })).toEqual({
        entries: [
          entry({ column: 'firm', amount: 14_000_000n }),
          entry({
            column: 'forecast',
            date: day('2027-02-20'),
            amount: 21_000_000n,
            title: 'قسط 2 · 1405090801',
          }),
        ],
        decisions: [],
      });
    });

    it('keeps an obligation due today and lists yesterday’s', () => {
      const proformas = [
        proforma([
          obligation({ dueDate: TODAY }),
          obligation({ dueDate: YESTERDAY }),
          obligation({ kind: 'forecast', dueDate: YESTERDAY }),
        ]),
      ];
      const overdue = {
        dueDate: YESTERDAY,
        amount: 14_000_000n,
        title: 'قسط 1 · 1405090801',
      };

      expect(planOf({ proformas })).toEqual({
        entries: [entry({ date: TODAY })],
        decisions: [
          decision({ kind: 'overdue-firm', ...overdue }),
          decision({ kind: 'overdue-forecast', ...overdue }),
        ],
      });
    });

    it.each<[string, Partial<PlanObligation>, Partial<PlanProforma>]>([
      ['ahead', {}, {}],
      ['overdue', { dueDate: YESTERDAY }, {}],
      ['mismatched', {}, { mismatched: true }],
      ['no longer held', {}, { number: null }],
      ['of incomplete terms', {}, { termsIncomplete: true }],
    ])('leaves out what is fully settled: %s', (_case, due, facts) => {
      const proformas = [
        proforma([obligation({ stillOwed: 0n, ...due })], facts),
      ];

      expect(planOf({ proformas })).toEqual(NOTHING);
    });

    it('takes a mismatched pro-forma out whole, once', () => {
      const proformas = [
        proforma(
          [
            obligation({ dueDate: YESTERDAY, stillOwed: 30_000_000n }),
            obligation({ kind: 'forecast', stillOwed: 70_000_000n }),
          ],
          {
            mismatched: true,
            termsIncomplete: true,
            finalAmount: 110_000_000n,
          },
        ),
      ];

      expect(planOf({ proformas })).toEqual({
        entries: [],
        decisions: [
          decision({ kind: 'proforma-mismatch', amount: 100_000_000n }),
        ],
      });
    });

    it('lists a pro-forma no longer held, before anything else about it', () => {
      const proformas = [
        proforma([obligation({ dueDate: YESTERDAY, stillOwed: 30_000_000n })], {
          number: null,
          customer: null,
          finalAmount: 0n,
          mismatched: true,
          termsIncomplete: true,
        }),
      ];

      expect(planOf({ proformas })).toEqual({
        entries: [],
        decisions: [
          decision({
            kind: 'proforma-missing',
            amount: 30_000_000n,
            customer: null,
            title: 'پیش‌فاکتور ref-1',
            proformaReference: null,
          }),
        ],
      });
    });

    it('lists incomplete terms at the final amount when nothing is owed yet', () => {
      const proformas = [
        proforma([], { termsIncomplete: true, finalAmount: 50_000_000n }),
      ];

      expect(planOf({ proformas })).toEqual({
        entries: [],
        decisions: [
          decision({ kind: 'incomplete-terms', amount: 50_000_000n }),
        ],
      });
    });

    it('lists incomplete terms at what is owed otherwise', () => {
      const proformas = [
        proforma([obligation({ stillOwed: 30_000_000n })], {
          termsIncomplete: true,
          finalAmount: 50_000_000n,
        }),
      ];

      expect(planOf({ proformas })).toEqual({
        entries: [],
        decisions: [
          decision({ kind: 'incomplete-terms', amount: 30_000_000n }),
        ],
      });
    });
  });

  describe('obligations a sales return holds', () => {
    const UNDECIDED = {
      kind: 'undecided-return' as const,
      invoiceReference: 'inv-10347',
      invoiceNumber: '10347',
    };
    const MISMATCHED = { ...UNDECIDED, kind: 'return-mismatch' as const };

    it('are one decision per invoice for what they still owe, overdue or not; the rest stays where it was', () => {
      const proformas = [
        proforma([
          obligation({ dueDate: YESTERDAY, heldByReturn: UNDECIDED }),
          obligation({ stillOwed: 6_000_000n, heldByReturn: UNDECIDED }),
          obligation({
            stillOwed: 3_000_000n,
            heldByReturn: {
              kind: 'return-mismatch',
              invoiceReference: 'inv-10412',
              invoiceNumber: null,
            },
          }),
          obligation({ title: 'پیش‌پرداخت' }),
        ]),
      ];

      const nowhere = { proformaReference: null, invoiceReference: null };
      expect(planOf({ proformas })).toEqual({
        entries: [entry({ title: 'پیش‌پرداخت · 1405090801' })],
        decisions: [
          decision({
            ...nowhere,
            kind: 'undecided-return',
            amount: 20_000_000n,
            title: 'فاکتور 10347 · 1405090801',
          }),
          decision({
            ...nowhere,
            kind: 'return-mismatch',
            amount: 3_000_000n,
            title: 'فاکتور inv-10412 · 1405090801',
          }),
        ],
      });
    });

    it('are no decision once they owe nothing', () => {
      const proformas = [
        proforma([obligation({ stillOwed: 0n, heldByReturn: UNDECIDED })]),
      ];

      expect(planOf({ proformas })).toEqual(NOTHING);
    });

    it('are listed once, with their pro-forma, when it is mismatched whole', () => {
      const proformas = [
        proforma([obligation({ heldByReturn: MISMATCHED })], {
          mismatched: true,
        }),
      ];

      expect(planOf({ proformas }).decisions.map(({ kind }) => kind)).toEqual([
        'proforma-mismatch',
      ]);
    });
  });

  describe('invoices with terms of their own', () => {
    const ABOUT = { proformaReference: null, invoiceReference: 'inv-10800' };

    it('counts an obligation due today and lists yesterday’s, titled by the invoice', () => {
      const invoices = [
        invoice([
          obligation({ dueDate: YESTERDAY, stillOwed: 20_000_000n }),
          obligation({ title: 'قسط 2', dueDate: TODAY }),
        ]),
      ];

      expect(planOf({ invoices })).toEqual({
        entries: [
          entry({ ...ABOUT, date: TODAY, title: 'قسط 2 · فاکتور 10800' }),
        ],
        decisions: [
          decision({
            ...ABOUT,
            kind: 'overdue-firm',
            dueDate: YESTERDAY,
            amount: 20_000_000n,
            title: 'قسط 1 · فاکتور 10800',
          }),
        ],
      });
    });

    it('takes a mismatched one out whole, once, for what it still owes', () => {
      const invoices = [
        invoice(
          [
            obligation({ dueDate: YESTERDAY, stillOwed: 15_000_000n }),
            obligation({ stillOwed: 30_000_000n }),
          ],
          { mismatched: true },
        ),
      ];

      expect(planOf({ invoices })).toEqual({
        entries: [],
        decisions: [
          decision({
            ...ABOUT,
            kind: 'sales-invoice-mismatch',
            amount: 45_000_000n,
            title: 'فاکتور 10800',
          }),
        ],
      });
    });

    it('names one the sales data doesn’t hold by its reference', () => {
      const gone = { number: null, customer: null };
      const invoices = [
        invoice([obligation()], { ...gone, mismatched: true }),
        invoice([obligation()], gone),
      ];

      const { entries, decisions } = planOf({ invoices });

      expect(decisions).toEqual([
        decision({
          ...ABOUT,
          kind: 'sales-invoice-mismatch',
          amount: 14_000_000n,
          customer: null,
          title: 'فاکتور inv-10800',
        }),
      ]);
      expect(entries.map(({ title }) => title)).toEqual([
        'قسط 1 · فاکتور inv-10800',
      ]);
    });

    it('drops a mismatched one that is fully paid', () => {
      const invoices = [
        invoice([obligation({ stillOwed: 0n })], { mismatched: true }),
      ];

      expect(planOf({ invoices })).toEqual(NOTHING);
    });
  });

  // Area 8: what the plan has no amount for, yet someone must look at.
  describe('issues that owe nothing', () => {
    const PAID = obligation({ stillOwed: 0n });

    it.each<[string, Partial<PlanProforma>, Partial<PlanDecision>]>([
      ['a mismatch', { mismatched: true }, { kind: 'proforma-mismatch' }],
      [
        'incomplete terms',
        { termsIncomplete: true },
        { kind: 'incomplete-terms' },
      ],
      [
        'a pro-forma no longer held',
        { number: null, customer: null },
        {
          kind: 'proforma-missing',
          customer: null,
          title: 'پیش‌فاکتور ref-1',
          proformaReference: null,
        },
      ],
    ])(
      'lists %s of a paid pro-forma once, no decision',
      (_case, facts, issue) => {
        const plan = wholePlanOf({
          proformas: [proforma([PAID, PAID], facts)],
        });

        expect(plan).toEqual({
          ...NOTHING,
          settledIssues: [decision({ amount: 0n, ...issue })],
        });
      },
    );

    it('lists a mismatched invoice that is paid', () => {
      const plan = wholePlanOf({
        invoices: [invoice([PAID], { mismatched: true })],
      });

      expect(plan).toEqual({
        ...NOTHING,
        settledIssues: [
          decision({
            kind: 'sales-invoice-mismatch',
            amount: 0n,
            title: 'فاکتور 10800',
            proformaReference: null,
            invoiceReference: 'inv-10800',
          }),
        ],
      });
    });

    it('never lists one that owes something: it is a decision', () => {
      const plan = wholePlanOf({
        proformas: [
          proforma([obligation()], { mismatched: true }),
          proforma([obligation()], { termsIncomplete: true }),
          proforma([obligation()], { number: null }),
        ],
        invoices: [invoice([obligation()], { mismatched: true })],
      });

      expect(plan.decisions).toHaveLength(4);
      expect(plan.settledIssues).toEqual([]);
    });

    it.each<[string, Parameters<typeof planOf>[0]]>([
      [
        'a pro-forma no longer held with no active obligation',
        { proformas: [proforma([], { number: null })] },
      ],
      [
        'a bounced cheque that paid nothing',
        { receipts: [cheque(BOUNCED, { unallocated: 0n })] },
      ],
      [
        'an overdue obligation that is paid',
        {
          proformas: [
            proforma([obligation({ stillOwed: 0n, dueDate: YESTERDAY })]),
          ],
        },
      ],
      [
        'a return held by a paid invoice',
        {
          proformas: [
            proforma([
              obligation({
                stillOwed: 0n,
                heldByReturn: {
                  kind: 'undecided-return',
                  invoiceReference: 'inv-10347',
                  invoiceNumber: '10347',
                },
              }),
            ]),
          ],
        },
      ],
    ])('lists nothing for %s', (_case, sources) => {
      expect(wholePlanOf(sources)).toEqual({ ...NOTHING, settledIssues: [] });
    });
  });

  it('orders entries by date, column, then title', () => {
    const on = day('2027-01-22');
    const { entries } = planOf({
      proformas: [
        proforma([
          obligation({ title: 'قسط 10', dueDate: on }),
          obligation({ title: 'قسط 2', dueDate: on }),
          obligation({ kind: 'forecast', dueDate: on }),
          obligation(),
        ]),
      ],
      receipts: [
        cheque({ state: 'in-hand', bounce: null }),
        deposit(1n, {}, { date: on }),
      ],
    });

    expect(entries.map((each) => [each.column, each.title])).toEqual([
      ['firm', 'قسط 1 · 1405090801'],
      ['received', 'واریز به ملی 6007'],
      ['cheques', 'چک 594227'],
      ['firm', 'قسط 2 · 1405090801'],
      ['firm', 'قسط 10 · 1405090801'],
      ['forecast', 'قسط 1 · 1405090801'],
    ]);
  });

  it('orders decisions by kind, due date, then title', () => {
    const { decisions } = planOf({
      proformas: [
        proforma([obligation()], { mismatched: true, number: '2' }),
        proforma([obligation()], { mismatched: true, number: '1' }),
        proforma([
          obligation({ title: 'ب', dueDate: YESTERDAY }),
          obligation({ title: 'الف', dueDate: YESTERDAY }),
          obligation({ title: 'ج', dueDate: day('2026-12-01') }),
        ]),
      ],
      receipts: [deposit(1n, {}, { chequeMismatch: true })],
    });

    expect(decisions.map((each) => each.title)).toEqual([
      'ج · 1405090801',
      'الف · 1405090801',
      'ب · 1405090801',
      'واریز به ملی 6007',
      'پیش‌فاکتور 1',
      'پیش‌فاکتور 2',
    ]);
  });
});

describe('planAmounts', () => {
  it('adds each column apart, unallocated from receipts and cheques', () => {
    const entries = [
      entry({ column: 'received', amount: 20n, unallocated: 7n }),
      entry({ column: 'received', amount: 5n, unallocated: 0n }),
      entry({ column: 'cheques', amount: 8n, unallocated: 8n }),
      entry({ column: 'firm', amount: 14n }),
      entry({ column: 'forecast', amount: 21n }),
      entry({ column: 'forecast', amount: 1n }),
    ];

    expect(planAmounts(entries)).toEqual({
      received: 25n,
      cheques: 8n,
      firm: 14n,
      forecast: 22n,
      unallocated: 15n,
    });
  });

  it('is nothing for no entry', () => {
    expect(planAmounts([])).toEqual({
      received: 0n,
      cheques: 0n,
      firm: 0n,
      forecast: 0n,
      unallocated: 0n,
    });
  });

  describe('opening obligations', () => {
    const opening = (overrides: Partial<PlanObligation> = {}): PlanOpening => ({
      customer: CUSTOMER,
      obligations: [obligation({ title: 'تعهد اولیه', ...overrides })],
    });
    const about = {
      customer: CUSTOMER,
      title: 'تعهد اولیه',
      proformaReference: null,
      invoiceReference: null,
    };

    it('counts one due from today on as firm on its due date, behind no document', () => {
      expect(planOf({ openings: [opening({ dueDate: TODAY })] })).toEqual({
        entries: [entry({ ...about, date: TODAY })],
        decisions: [],
      });
    });

    it('leaves one due before today out of the firm column, to be decided on as overdue', () => {
      expect(planOf({ openings: [opening({ dueDate: YESTERDAY })] })).toEqual({
        entries: [],
        decisions: [
          decision({
            ...about,
            kind: 'overdue-firm',
            dueDate: YESTERDAY,
            amount: 14_000_000n,
          }),
        ],
      });
    });

    it('holds nowhere one that owes nothing', () => {
      expect(wholePlanOf({ openings: [opening({ stillOwed: 0n })] })).toEqual({
        entries: [],
        decisions: [],
        settledIssues: [],
      });
    });
  });
});
