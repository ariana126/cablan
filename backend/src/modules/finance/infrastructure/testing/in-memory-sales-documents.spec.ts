import { SalesDataUnavailable } from '@finance/domain/exceptions/sales-data-unavailable.exception';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { FinanceStartDate } from '@finance/domain/value/finance-start-date.vo';

import {
  HeldChequeMove,
  HeldInvoice,
  HeldProforma,
  HeldProformaLine,
  HeldReturn,
  InMemorySalesDocuments,
} from './in-memory-sales-documents';

// The Gherkin's four pro-formas in Nosa, Jalali dates as Gregorian.
const ARIAN_SIM: HeldProforma = {
  series: 20,
  number: '1405091401',
  date: '2026-12-05', // 1405/09/14
  validUntil: null,
  customer: { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' },
  finalAmount: 168_520_000n,
  paymentMethod: null,
  description: null,
};
const ELECTRIC_PARS: HeldProforma = {
  series: 20,
  number: '1405090801',
  date: '2026-11-29', // 1405/09/08
  validUntil: '2026-12-11', // 1405/09/20
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165_920_000n,
  paymentMethod: null,
  description: null,
};
const NOOR_TABAN_SERIES_10: HeldProforma = {
  series: 10,
  number: '1405090501',
  date: '2026-11-26', // 1405/09/05
  validUntil: '2026-12-06',
  customer: { detailCode: '02/1/003', name: 'نور تابان' },
  finalAmount: 50_000_000n,
  paymentMethod: null,
  description: null,
};
const NOOR_TABAN_BEFORE_START: HeldProforma = {
  series: 20,
  number: '1405072001',
  date: '2026-10-12', // 1405/07/20
  validUntil: '2026-10-22',
  customer: { detailCode: '02/1/003', name: 'نور تابان' },
  finalAmount: 99_000_000n,
  paymentMethod: null,
  description: null,
};

const WITH_PAYMENT_TERMS: HeldProforma = {
  ...ELECTRIC_PARS,
  paymentMethod: '30 درصد پیش پرداخت',
  description: 'تحویل در دو مرحله',
};

const START = FinanceStartDate.fromString('2026-10-23'); // 1405/08/01

describe('InMemorySalesDocuments', () => {
  it('answers the series-20 pro-formas from the start on', async () => {
    const sut = new InMemorySalesDocuments();
    sut.replaceWith([
      ARIAN_SIM,
      ELECTRIC_PARS,
      NOOR_TABAN_SERIES_10,
      NOOR_TABAN_BEFORE_START,
    ]);

    const answered = await sut.proformasSince(START);

    expect(answered.map((proforma) => proforma.number)).toEqual([
      '1405091401',
      '1405090801',
    ]);
  });

  it('answers a pro-forma with its dates and exact amount', async () => {
    const sut = new InMemorySalesDocuments();
    sut.replaceWith([ELECTRIC_PARS]);

    expect(await sut.proformasSince(START)).toEqual([
      {
        reference: 'in-memory-1',
        number: '1405090801',
        date: CalendarDate.fromString('2026-11-29'),
        validUntil: CalendarDate.fromString('2026-12-11'),
        customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
        finalAmount: 165_920_000n,
        paymentTerms: { method: null, description: null },
      },
    ]);
  });

  it('answers one pro-forma by reference with Nosa’s payment method and description', async () => {
    const sut = new InMemorySalesDocuments();
    sut.replaceWith([WITH_PAYMENT_TERMS]);

    const answered = await sut.proformaByReference('in-memory-1', START);

    expect(answered?.paymentTerms).toEqual({
      method: '30 درصد پیش پرداخت',
      description: 'تحویل در دو مرحله',
    });
  });

  it('leaves the payment method and description out of the list, as the port promises', async () => {
    const sut = new InMemorySalesDocuments();
    sut.replaceWith([WITH_PAYMENT_TERMS]);

    const [answered] = await sut.proformasSince(START);

    expect(answered.paymentTerms).toEqual({ method: null, description: null });
  });

  it('keeps a pro-forma whose customer is unknown', async () => {
    const sut = new InMemorySalesDocuments();
    sut.replaceWith([{ ...ARIAN_SIM, customer: null }]);

    const [answered] = await sut.proformasSince(START);

    expect(answered.customer).toBeNull();
  });

  it('forgets what it held once replaced', async () => {
    const sut = new InMemorySalesDocuments();
    sut.replaceWith([ARIAN_SIM]);
    sut.replaceWith([ELECTRIC_PARS]);

    const answered = await sut.proformasSince(START);

    expect(answered.map((proforma) => proforma.number)).toEqual(['1405090801']);
  });

  describe('one pro-forma by reference', () => {
    it('answers the one with that reference', async () => {
      const sut = new InMemorySalesDocuments();
      sut.replaceWith([ARIAN_SIM, ELECTRIC_PARS]);

      const answered = await sut.proformaByReference('in-memory-2', START);

      expect(answered?.number).toBe('1405090801');
    });

    it.each([
      ['another series', 'in-memory-3'],
      ['a date before the start', 'in-memory-4'],
      ['no such reference', 'in-memory-9'],
    ])('answers null for %s', async (_case, reference) => {
      const sut = new InMemorySalesDocuments();
      sut.replaceWith([
        ARIAN_SIM,
        ELECTRIC_PARS,
        NOOR_TABAN_SERIES_10,
        NOOR_TABAN_BEFORE_START,
      ]);

      expect(await sut.proformaByReference(reference, START)).toBeNull();
    });
  });

  describe('invoices (area 3)', () => {
    it('answers one entry per invoice and series-20 pro-forma from the start on, its lines summed', async () => {
      const invoices = await seeded().invoicesLinkedSince(START);

      expect(
        invoices.map((each) => [
          each.reference,
          each.number,
          each.date.asString(),
          each.proformaReference,
          each.amountForProforma,
          each.totalAmount,
        ]),
      ).toEqual([
        [
          'inv-10347',
          '10347',
          '2026-12-23',
          'in-memory-2',
          20_000_000n,
          30_000_000n,
        ],
        [
          'inv-10347',
          '10347',
          '2026-12-23',
          'in-memory-1',
          10_000_000n,
          30_000_000n,
        ],
      ]);
    });

    it('answers one pro-forma’s invoices', async () => {
      const invoices = await seeded().invoicesOfProforma('in-memory-1', START);

      expect(invoices.map((each) => each.amountForProforma)).toEqual([
        10_000_000n,
      ]);
    });

    it('holds no invoice once cleared', async () => {
      const sut = seeded();

      sut.clear();

      expect(await sut.invoicesLinkedSince(START)).toEqual([]);
    });
  });

  describe('invoices without a pro-forma (area 6)', () => {
    const CUSTOMER = { detailCode: '02/5/700', name: 'پناهنده' };

    it('answers an invoice with no line whole', async () => {
      const sut = holdingInvoice({
        totalAmount: 50_000_000n,
        customer: CUSTOMER,
        lines: [],
      });

      expect(await sut.invoicesWithoutProformaSince(START)).toEqual([
        {
          reference: 'inv-10800',
          number: '10800',
          date: CalendarDate.fromString('2026-12-24'),
          customer: CUSTOMER,
          amount: 50_000_000n,
          totalAmount: 50_000_000n,
        },
      ]);
    });

    it('answers an invoice seeded without a customer as nobody’s', async () => {
      const sut = holdingInvoice({ totalAmount: 1n, lines: [] });

      const [answered] = await sut.invoicesWithoutProformaSince(START);

      expect(answered.customer).toBeNull();
    });

    it('answers the rest of a partly linked invoice', async () => {
      const sut = holdingInvoice({
        totalAmount: 30_000_000n,
        lines: [{ proformaNumber: '1405090801', amount: 20_000_000n }],
      });

      const answered = await sut.invoicesWithoutProformaSince(START);

      expect(answered.map((each) => each.amount)).toEqual([10_000_000n]);
    });

    it('counts a line of another series as unlinked', async () => {
      const sut = holdingInvoice({
        totalAmount: 5_000_000n,
        lines: [{ proformaNumber: '1405090501', amount: 5_000_000n }],
      });

      const answered = await sut.invoicesWithoutProformaSince(START);

      expect(answered.map((each) => each.amount)).toEqual([5_000_000n]);
    });

    it('gives an unlinked invoice’s total beside its unlinked part', async () => {
      const sut = holdingInvoice({
        totalAmount: 30_000_000n,
        lines: [{ proformaNumber: '1405090801', amount: 20_000_000n }],
      });

      const [answered] = await sut.invoicesWithoutProformaSince(START);

      expect(answered).toMatchObject({
        amount: 10_000_000n,
        totalAmount: 30_000_000n,
      });
    });

    it('answers asked invoices whatever their date or link', async () => {
      const sut = new InMemorySalesDocuments();
      sut.replaceWith([ELECTRIC_PARS]);
      sut.replaceInvoicesWith([
        { number: '10001', date: '2026-10-22', totalAmount: 7n, lines: [] },
        {
          number: '10347',
          date: '2026-12-23',
          totalAmount: 20_000_000n,
          customer: CUSTOMER,
          lines: [{ proformaNumber: '1405090801', amount: 20_000_000n }],
        },
        { number: '10800', date: '2026-12-24', totalAmount: 9n, lines: [] },
      ]);

      const answered = await sut.invoicesByReferences(
        ['inv-10001', 'inv-10347', 'inv-404'],
        START,
      );

      expect(answered).toEqual([
        {
          reference: 'inv-10001',
          number: '10001',
          date: CalendarDate.fromString('2026-10-22'),
          customer: null,
          amount: 7n,
          totalAmount: 7n,
        },
        {
          reference: 'inv-10347',
          number: '10347',
          date: CalendarDate.fromString('2026-12-23'),
          customer: CUSTOMER,
          amount: 0n,
          totalAmount: 20_000_000n,
        },
      ]);
    });

    it('counts a line of a series-20 pro-forma from before the start as unlinked', async () => {
      const sut = new InMemorySalesDocuments();
      sut.replaceWith([NOOR_TABAN_BEFORE_START]);
      sut.replaceInvoicesWith([
        {
          number: '10800',
          date: '2026-12-24',
          totalAmount: 5_000_000n,
          lines: [{ proformaNumber: '1405072001', amount: 5_000_000n }],
        },
      ]);

      const [unlinked] = await sut.invoicesWithoutProformaSince(START);
      const [asked] = await sut.invoicesByReferences(['inv-10800'], START);

      expect([unlinked?.amount, asked?.amount]).toEqual([
        5_000_000n,
        5_000_000n,
      ]);
    });

    it('answers one customer’s alone, by its exact code', async () => {
      const sut = new InMemorySalesDocuments();
      sut.replaceWith([ELECTRIC_PARS]);
      const invoice = {
        date: '2026-12-24',
        totalAmount: 30_000_000n,
        customer: CUSTOMER,
        lines: [],
      };
      sut.replaceInvoicesWith([
        {
          ...invoice,
          number: '10800',
          lines: [{ proformaNumber: '1405090801', amount: 20_000_000n }],
        },
        { ...invoice, number: '10801', date: '2026-10-22' },
        { ...invoice, number: '10802', customer: null },
        {
          ...invoice,
          number: '10803',
          customer: { detailCode: `${CUSTOMER.detailCode}1`, name: 'دیگری' },
        },
      ]);

      const answered = await sut.invoicesWithoutProformaOf(
        CUSTOMER.detailCode,
        START,
      );

      expect(answered).toEqual([
        {
          reference: 'inv-10800',
          number: '10800',
          date: CalendarDate.fromString('2026-12-24'),
          customer: CUSTOMER,
          amount: 10_000_000n,
          totalAmount: 30_000_000n,
        },
      ]);
    });

    it.each<[string, Partial<HeldInvoice>]>([
      [
        'a fully linked invoice',
        { lines: [{ proformaNumber: '1405090801', amount: 30_000_000n }] },
      ],
      ['one before the start', { date: '2026-10-22' }],
    ])('leaves out %s', async (_case, invoice) => {
      const sut = holdingInvoice(invoice);

      expect(await sut.invoicesWithoutProformaSince(START)).toEqual([]);
    });
  });
});

/** A series-20 and a series-10 pro-forma, and one invoice: 10800 of 30,000,000 on 1405/10/03, linked to nothing unless said. */
function holdingInvoice(invoice: Partial<HeldInvoice>): InMemorySalesDocuments {
  const sut = new InMemorySalesDocuments();
  sut.replaceWith([ELECTRIC_PARS, NOOR_TABAN_SERIES_10]);
  sut.replaceInvoicesWith([
    {
      number: '10800',
      date: '2026-12-24',
      totalAmount: 30_000_000n,
      lines: [],
      ...invoice,
    },
  ]);
  return sut;
}

/** Three pro-formas and four invoices: one linking two of them, one before the start, one naming a series-10 pro-forma, one with no lines. */
function seeded(): InMemorySalesDocuments {
  const sut = new InMemorySalesDocuments();
  sut.replaceWith([ARIAN_SIM, ELECTRIC_PARS, NOOR_TABAN_SERIES_10]);
  sut.replaceInvoicesWith([
    {
      number: '10347',
      date: '2026-12-23',
      totalAmount: 30_000_000n,
      lines: [
        { proformaNumber: '1405090801', amount: 15_000_000n },
        { proformaNumber: '1405090801', amount: 5_000_000n },
        { proformaNumber: '1405091401', amount: 10_000_000n },
      ],
    },
    {
      number: '10001',
      date: '2026-10-01',
      totalAmount: 1000n,
      lines: [{ proformaNumber: '1405090801', amount: 1000n }],
    },
    {
      number: '10500',
      date: '2026-12-29',
      totalAmount: 7n,
      lines: [{ proformaNumber: '1405090501', amount: 7n }],
    },
    { number: '10600', date: '2026-12-29', totalAmount: 9n, lines: [] },
  ]);
  return sut;
}

describe('InMemorySalesDocuments receipts (area 4)', () => {
  const KARIMI = { detailCode: '02/1/002', name: 'الکتریک پارس' };
  const OTHER = { detailCode: '02/1/001', name: 'بازرگانی آرین سیم' };

  function seeded(): InMemorySalesDocuments {
    const sut = new InMemorySalesDocuments();
    sut.replaceReceiptsWith(
      [
        {
          voucherNumber: '520',
          date: '2026-12-15',
          customer: KARIMI,
          description: 'واریز به ملی 6007',
          amount: 30_000_000n,
        },
        {
          voucherNumber: '520',
          date: '2026-12-15',
          customer: OTHER,
          description: null,
          amount: 4_000_000n,
        },
        {
          voucherNumber: '512',
          date: '2026-12-10',
          customer: KARIMI,
          description: 'دریافت چک',
          amount: 47_500_000n,
        },
        {
          voucherNumber: '400',
          date: '2026-10-01',
          customer: KARIMI,
          description: 'پیش از شروع',
          amount: 1n,
        },
      ],
      [
        {
          voucherNumber: '512',
          number: '594227',
          bank: 'ملت',
          dueDate: '2026-10-18',
          detailCode: KARIMI.detailCode,
          amount: 40_000_000n,
        },
        {
          voucherNumber: '512',
          number: '594228',
          bank: null,
          dueDate: '2027-01-18',
          detailCode: KARIMI.detailCode,
          amount: 7_500_000n,
        },
      ],
    );
    return sut;
  }

  it('answers a customer’s receipts from the start on, a voucher’s matching cheques in place of its line', async () => {
    const receipts = await seeded().receiptsOfCustomer(
      KARIMI.detailCode,
      START,
    );

    expect(receipts.map((receipt) => receipt.reference)).toEqual([
      'rcp-520-1',
      'chq-512-594227',
      'chq-512-594228',
    ]);
    expect(receipts[1]).toEqual(
      expect.objectContaining({
        kind: 'cheque',
        date: CalendarDate.fromString('2026-12-10'),
        voucherNumber: '512',
        description: null,
        cheque: {
          number: '594227',
          bank: 'ملت',
          dueDate: CalendarDate.fromString('2026-10-18'),
          standing: { state: 'in-hand', bounce: null },
        },
        amount: 40_000_000n,
      }),
    );
  });

  it('numbers a line by its place among its voucher’s seeded lines, whatever their customers', async () => {
    const receipts = await seeded().receiptsSince(START);

    expect(
      receipts.map((receipt) => [receipt.reference, receipt.customer.name]),
    ).toEqual([
      ['rcp-520-1', KARIMI.name],
      ['rcp-520-2', OTHER.name],
      ['chq-512-594227', KARIMI.name],
      ['chq-512-594228', KARIMI.name],
    ]);
  });

  it('answers receipts by reference whatever their date', async () => {
    const receipts = await seeded().receiptsByReferences([
      'rcp-400-1',
      'chq-512-594228',
      'rcp-999-1',
    ]);

    expect(receipts.map((receipt) => receipt.reference)).toEqual([
      'chq-512-594228',
      'rcp-400-1',
    ]);
  });

  it('holds none once cleared', async () => {
    const sut = seeded();
    sut.clear();

    expect(await sut.receiptsSince(START)).toEqual([]);
  });
});

describe('InMemorySalesDocuments cheque moves (area 5)', () => {
  const PARS = { detailCode: '02/1/002', name: 'الکتریک پارس' };

  /** The one cheque of voucher 530, received on 2026-12-17, after `moves`. */
  async function chequeAfter(moves?: HeldChequeMove[]) {
    const sut = new InMemorySalesDocuments();
    sut.replaceReceiptsWith(
      [
        {
          voucherNumber: '530',
          date: '2026-12-17',
          customer: PARS,
          description: null,
          amount: 8_000_000n,
        },
      ],
      [
        {
          voucherNumber: '530',
          number: '594227',
          bank: null,
          dueDate: '2026-12-19',
          detailCode: PARS.detailCode,
          amount: 8_000_000n,
          moves,
        },
      ],
    );
    const [receipt] = await sut.receiptsSince(START);
    return receipt.cheque?.standing;
  }

  it('answers a cheque with no moves as in hand', async () => {
    const inHand = { state: 'in-hand', bounce: null };

    expect(await chequeAfter()).toEqual(inHand);
    expect(await chequeAfter([])).toEqual(inHand);
  });

  it('answers a bounced cheque with its bounce, named after the cheque', async () => {
    expect(await chequeAfter([{ to: 'bounced', date: '2026-12-20' }])).toEqual({
      state: 'bounced',
      bounce: {
        reference: 'chq-530-594227-b1',
        on: CalendarDate.fromString('2026-12-20'),
      },
    });
  });

  it.each([
    ['passed-on', [{ to: 'passed-on', date: '2026-12-19' }]],
    ['in-collection', [{ to: 'collection', date: '2026-12-19' }]],
    [
      'cashed',
      [
        { to: 'collection', date: '2026-12-19' },
        { to: 'bank', date: '2026-12-19' },
      ],
    ],
    [
      'handed-back',
      [
        { to: 'passed-on', date: '2026-12-19' },
        { to: 'bounced', date: '2026-12-20' },
        { to: 'handed-back', date: '2026-12-21' },
      ],
    ],
  ] as [string, HeldChequeMove[]][])(
    'answers a cheque as %s after its moves',
    async (state, moves) => {
      const standing = await chequeAfter(moves);

      expect(standing?.state).toBe(state);
    },
  );

  it('numbers the bounces of one cheque, the latest in force', async () => {
    const standing = await chequeAfter([
      { to: 'bounced', date: '2026-12-20' },
      { to: 'collection', date: '2026-12-21' },
      { to: 'bounced', date: '2026-12-22' },
    ]);

    expect(standing?.bounce?.reference).toBe('chq-530-594227-b2');
  });
});

/** An invoice of 20,000,000 linked to no pro-forma. */
function heldInvoice(number: string, date = '2026-12-29'): HeldInvoice {
  return { number, date, totalAmount: 20_000_000n, lines: [] };
}

/** The source holding `returns`, beside invoices 10412, 10413 and one from before the start. */
function holding(...returns: HeldReturn[]): InMemorySalesDocuments {
  const sut = new InMemorySalesDocuments();
  sut.replaceWith([
    ELECTRIC_PARS,
    NOOR_TABAN_SERIES_10,
    NOOR_TABAN_BEFORE_START,
  ]);
  sut.replaceInvoicesWith([
    heldInvoice('10412'),
    heldInvoice('10413'),
    heldInvoice('9001', '2026-10-01'),
  ]);
  sut.replaceReturnsWith(returns);
  return sut;
}

describe('InMemorySalesDocuments returns (area 7)', () => {
  const ASGHAR = { detailCode: '02/5/647', name: 'اصغر' };

  function salesReturn(
    lines: HeldReturn['lines'],
    overrides: Partial<HeldReturn> = {},
  ): HeldReturn {
    return {
      number: '7811',
      date: '2027-01-10',
      customer: ASGHAR,
      lines,
      ...overrides,
    };
  }

  it('answers a return with its invoice, pro-forma and customer', async () => {
    const sut = holding(
      salesReturn([
        {
          invoiceNumber: '10412',
          proformaNumber: '1405090801',
          amount: 20_000_000n,
        },
      ]),
    );

    const answered = await sut.returnsSince(START);

    expect(answered).toEqual([
      {
        reference: 'ret-7811-10412-1405090801',
        number: '7811',
        date: CalendarDate.fromString('2027-01-10'),
        customer: ASGHAR,
        invoice: {
          reference: 'inv-10412',
          number: '10412',
          date: CalendarDate.fromString('2026-12-29'),
        },
        proforma: { reference: 'in-memory-1', number: '1405090801' },
        amount: 20_000_000n,
      },
    ]);
  });

  it('answers one return over two invoices as two parts', async () => {
    const sut = holding(
      salesReturn([
        { invoiceNumber: '10412', proformaNumber: null, amount: 3_000_000n },
        { invoiceNumber: '10413', proformaNumber: null, amount: 4_000_000n },
      ]),
    );

    const answered = await sut.returnsSince(START);

    expect(answered.map((part) => [part.reference, part.amount])).toEqual([
      ['ret-7811-10412-0', 3_000_000n],
      ['ret-7811-10413-0', 4_000_000n],
    ]);
  });

  it('sums two lines of one invoice', async () => {
    const line = { invoiceNumber: '10412', proformaNumber: '1405090801' };
    const sut = holding(
      salesReturn([
        { ...line, amount: 3_000_000n },
        { ...line, amount: 4_500_000n },
      ]),
    );

    const answered = await sut.returnsSince(START);

    expect(answered.map((part) => part.amount)).toEqual([7_500_000n]);
  });

  it('answers linked and unlinked lines of one invoice as two parts', async () => {
    const sut = holding(
      salesReturn([
        {
          invoiceNumber: '10412',
          proformaNumber: '1405090801',
          amount: 3_000_000n,
        },
        { invoiceNumber: '10412', proformaNumber: null, amount: 4_000_000n },
      ]),
    );

    const answered = await sut.returnsSince(START);

    expect(
      answered.map((part) => [
        part.reference,
        part.proforma?.number ?? null,
        part.amount,
      ]),
    ).toEqual([
      ['ret-7811-10412-1405090801', '1405090801', 3_000_000n],
      ['ret-7811-10412-0', null, 4_000_000n],
    ]);
  });

  it.each([
    ['of another series', '1405090501'],
    ['from before the start', '1405072001'],
    ['the sales data does not hold', '9999'],
  ])(
    'counts a pro-forma %s as none, with the unlinked lines',
    async (_, proformaNumber) => {
      const sut = holding(
        salesReturn([
          { invoiceNumber: '10412', proformaNumber, amount: 3_000_000n },
          { invoiceNumber: '10412', proformaNumber: null, amount: 1_000_000n },
        ]),
      );

      const answered = await sut.returnsSince(START);

      expect(
        answered.map((part) => [part.reference, part.proforma, part.amount]),
      ).toEqual([['ret-7811-10412-0', null, 4_000_000n]]);
    },
  );

  it.each([
    ['naming none', null],
    ['naming one the sales data does not hold', '8888'],
  ])(
    'answers a line %s as a part with no invoice',
    async (_, invoiceNumber) => {
      const sut = holding(
        salesReturn([
          { invoiceNumber, proformaNumber: null, amount: 3_000_000n },
        ]),
      );

      const answered = await sut.returnsSince(START);

      expect(answered.map((part) => [part.reference, part.invoice])).toEqual([
        ['ret-7811-0-0', null],
      ]);
    },
  );

  it('names an invoice from before the start', async () => {
    const sut = holding(
      salesReturn([
        { invoiceNumber: '9001', proformaNumber: null, amount: 3_000_000n },
      ]),
    );

    const [part] = await sut.returnsSince(START);

    expect(part.invoice?.date).toEqual(CalendarDate.fromString('2026-10-01'));
  });

  it('leaves a return from before the start out, except by reference', async () => {
    const sut = holding(
      salesReturn(
        [{ invoiceNumber: '9001', proformaNumber: null, amount: 3_000_000n }],
        { date: '2026-10-22' },
      ),
    );

    const asked = await sut.returnsByReferences(
      ['ret-7811-9001-0', 'ret-1-1-0'],
      START,
    );

    expect(await sut.returnsSince(START)).toEqual([]);
    expect(await sut.returnsOfCustomer('02/5/647', START)).toEqual([]);
    expect(asked.map((part) => part.reference)).toEqual(['ret-7811-9001-0']);
  });

  it('answers one customer’s returns only', async () => {
    const lines = [
      { invoiceNumber: '10412', proformaNumber: null, amount: 3_000_000n },
    ];
    const sut = holding(
      salesReturn(lines),
      salesReturn(lines, {
        number: '7812',
        customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
      }),
      salesReturn(lines, { number: '7813', customer: null }),
    );

    const answered = await sut.returnsOfCustomer('02/5/647', START);

    expect(answered.map((part) => part.number)).toEqual(['7811']);
  });

  it('holds none once cleared', async () => {
    const sut = holding(
      salesReturn([
        { invoiceNumber: '10412', proformaNumber: null, amount: 3_000_000n },
      ]),
    );

    sut.clear();

    expect(await sut.returnsSince(START)).toEqual([]);
  });
});

// The Gherkin's three lines, of the first two pro-formas.
const AFSHAN_6: HeldProformaLine = {
  proformaNumber: '1405091401',
  goodsCode: '10601',
  goodsName: 'کابل افشان ۱×۶',
  quantity: '2000',
  unit: 'متر',
  unitPrice: 84_260n,
  discount: 0n,
  tax: 0n,
  fare: 0n,
};
const AFSHAN_2_5: HeldProformaLine = {
  proformaNumber: '1405090801',
  goodsCode: '10203',
  goodsName: 'کابل افشان ۱×۲٫۵',
  quantity: '1000',
  unit: 'متر',
  unitPrice: 95_000n,
  discount: 5_000_000n,
  tax: 0n,
  fare: 0n,
};
const MOFTULI_4: HeldProformaLine = {
  proformaNumber: '1405090801',
  goodsCode: '10401',
  goodsName: 'کابل مفتولی ۱×۴',
  quantity: '500',
  unit: 'متر',
  unitPrice: 151_840n,
  discount: 0n,
  tax: 0n,
  fare: 0n,
};

function holdingLines(...lines: HeldProformaLine[]): InMemorySalesDocuments {
  const sut = new InMemorySalesDocuments();
  sut.replaceWith([
    ARIAN_SIM,
    ELECTRIC_PARS,
    NOOR_TABAN_SERIES_10,
    NOOR_TABAN_BEFORE_START,
  ]);
  sut.replaceProformaLinesWith(lines);
  return sut;
}

describe('InMemorySalesDocuments, pro-forma lines', () => {
  it('answers a pro-forma’s own lines in seeding order', async () => {
    const sut = holdingLines(AFSHAN_6, AFSHAN_2_5, MOFTULI_4);

    const lines = await sut.proformaLines('in-memory-2', START);

    expect(lines).toEqual([
      {
        kind: 'goods',
        goods: { code: '10203', name: 'کابل افشان ۱×۲٫۵' },
        title: 'کابل افشان ۱×۲٫۵',
        quantity: '1000',
        unit: 'متر',
        unitPrice: 95_000n,
        discount: 5_000_000n,
        tax: 0n,
        fare: 0n,
        amount: 90_000_000n,
      },
      expect.objectContaining({
        title: 'کابل مفتولی ۱×۴',
        amount: 75_920_000n,
      }),
    ]);
  });

  it('adds tax and fare to a line’s amount', async () => {
    const sut = holdingLines({ ...AFSHAN_2_5, tax: 700n, fare: 30n });

    const lines = await sut.proformaLines('in-memory-2', START);

    expect(lines?.map((line) => line.amount)).toEqual([90_000_730n]);
  });

  it('keeps a decimal quantity and prices it exactly', async () => {
    const sut = holdingLines({
      ...MOFTULI_4,
      quantity: '12.5',
      unitPrice: 151_840n,
    });

    const lines = await sut.proformaLines('in-memory-2', START);

    expect(lines).toEqual([
      expect.objectContaining({ quantity: '12.5', amount: 1_898_000n }),
    ]);
  });

  it('refuses a line that comes to a fraction of a Rial', () => {
    expect(() =>
      holdingLines({ ...MOFTULI_4, quantity: '0.5', unitPrice: 3n }),
    ).toThrow('whole Rials');
  });

  it.each(['', '12.', '.5', '1.2.3', '1,000'])(
    'refuses the quantity "%s" as not a decimal number',
    (quantity) => {
      expect(() => holdingLines({ ...MOFTULI_4, quantity })).toThrow(
        'Not a decimal quantity',
      );
    },
  );

  it('answers an adjustment line by its title, its unit price read as the line’s', async () => {
    const sut = holdingLines({
      ...MOFTULI_4,
      kind: 'adjustment',
      title: 'کرایه حمل',
      goodsCode: '',
      goodsName: '',
      quantity: '',
      unit: '',
      unitPrice: 2_000_000n,
      discount: 100n,
      tax: 20n,
      fare: 3n,
    });

    expect(await sut.proformaLines('in-memory-2', START)).toEqual([
      {
        kind: 'adjustment',
        goods: null,
        title: 'کرایه حمل',
        quantity: null,
        unit: null,
        unitPrice: null,
        discount: 100n,
        tax: 20n,
        fare: 3n,
        amount: 1_999_923n,
      },
    ]);
  });

  it.each([
    ['an unknown reference', 'in-memory-9'],
    ['a series-10 pro-forma', 'in-memory-3'],
    ['a pro-forma dated before the start', 'in-memory-4'],
  ])('answers null for %s', async (_case, reference) => {
    const sut = holdingLines(
      { ...AFSHAN_6, proformaNumber: NOOR_TABAN_SERIES_10.number },
      { ...AFSHAN_6, proformaNumber: NOOR_TABAN_BEFORE_START.number },
    );

    expect(await sut.proformaLines(reference, START)).toBeNull();
  });

  it('answers none for a pro-forma without lines', async () => {
    const sut = holdingLines(AFSHAN_6);

    expect(await sut.proformaLines('in-memory-2', START)).toEqual([]);
  });

  it('keeps the lines when the pro-formas are replaced', async () => {
    const sut = holdingLines(AFSHAN_2_5);

    sut.replaceWith([ELECTRIC_PARS]);

    expect(await sut.proformaLines('in-memory-1', START)).toHaveLength(1);
  });

  it('fails the lines alone while they are unavailable', async () => {
    const sut = holdingLines(AFSHAN_2_5);

    sut.makeProformaLinesAvailable(false);

    await expect(sut.proformaLines('in-memory-2', START)).rejects.toThrow(
      SalesDataUnavailable,
    );
    expect(await sut.proformaByReference('in-memory-2', START)).not.toBeNull();
  });

  it('holds no lines, and gives them again, once cleared', async () => {
    const sut = holdingLines(AFSHAN_2_5);
    sut.makeProformaLinesAvailable(false);

    sut.clear();
    sut.replaceWith([ELECTRIC_PARS]);

    expect(await sut.proformaLines('in-memory-1', START)).toEqual([]);
  });
});
