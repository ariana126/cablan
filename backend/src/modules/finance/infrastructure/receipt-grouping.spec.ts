import { CalendarDate } from '@finance/domain/value/calendar-date.vo';

import { groupReceipts, ReceiptCheque, ReceiptLine } from './receipt-grouping';

const KARIMI = { detailCode: '02/1/002', name: 'کریمی' };
const POUR = { detailCode: '02/5/620', name: 'پور جعفری' };

function line(
  key: string,
  voucher: string,
  amount: bigint,
  overrides: Partial<ReceiptLine> = {},
): ReceiptLine {
  return {
    reference: `ln-${key}`,
    voucherKey: `v-${voucher}`,
    voucherNumber: voucher,
    date: CalendarDate.fromString('2026-12-15'),
    customer: KARIMI,
    description: 'واریز به ملی 6007',
    amount,
    ...overrides,
  };
}

function cheque(
  key: string,
  voucher: string,
  amount: bigint,
  overrides: Partial<ReceiptCheque> = {},
): ReceiptCheque {
  return {
    reference: `chq-${key}`,
    voucherKey: `v-${voucher}`,
    detailCode: KARIMI.detailCode,
    number: `59422${key}`,
    bank: 'ملت',
    dueDate: CalendarDate.fromString('2027-01-10'),
    amount,
    ...overrides,
  };
}

/** A cheque whose bank Nosa does not give. */
const NO_BANK: unknown = expect.objectContaining({ bank: null });

describe('groupReceipts (design §5.1)', () => {
  it('reads a line of a voucher without the customer’s cheques as a cash receipt', () => {
    const [receipt] = groupReceipts([line('1', '520', 30_000_000n)], []);

    expect(receipt).toEqual({
      reference: 'ln-1',
      kind: 'cash',
      customer: KARIMI,
      date: CalendarDate.fromString('2026-12-15'),
      voucherNumber: '520',
      lineInVoucher: null,
      description: 'واریز به ملی 6007',
      cheque: null,
      amount: 30_000_000n,
      chequeMismatch: false,
    });
  });

  it('numbers a customer’s several lines in one voucher in their order, kept together, not another customer’s', () => {
    const receipts = groupReceipts(
      [
        line('1', '520', 1n),
        line('2', '520', 2n, { customer: POUR }),
        line('3', '520', 3n),
      ],
      [],
    );

    expect(
      receipts.map((receipt) => [receipt.reference, receipt.lineInVoucher]),
    ).toEqual([
      ['ln-1', 1],
      ['ln-3', 2],
      ['ln-2', null],
    ]);
  });

  it('reads the customer’s cheques instead of its lines when the two add up alike', () => {
    const receipts = groupReceipts(
      [
        line('1', '10978', 105_000_000n, { description: 'دریافت چک' }),
        line('2', '10978', 20_000_000n, { description: 'دریافت چک' }),
      ],
      [
        cheque('1', '10978', 25_000_000n),
        cheque('2', '10978', 100_000_000n, { bank: null }),
      ],
    );

    expect(receipts).toEqual([
      {
        reference: 'chq-1',
        kind: 'cheque',
        customer: KARIMI,
        date: CalendarDate.fromString('2026-12-15'),
        voucherNumber: '10978',
        lineInVoucher: null,
        description: null,
        cheque: {
          number: '594221',
          bank: 'ملت',
          dueDate: CalendarDate.fromString('2027-01-10'),
        },
        amount: 25_000_000n,
        chequeMismatch: false,
      },
      expect.objectContaining({
        reference: 'chq-2',
        cheque: NO_BANK,
        amount: 100_000_000n,
      }),
    ]);
  });

  it('keeps the lines, as cheques marked mismatched, when the two totals differ', () => {
    const receipts = groupReceipts(
      [line('1', '11130', 171_166_400n)],
      [cheque('1', '11130', 177_466_400n)],
    );

    expect(receipts).toEqual([
      expect.objectContaining({
        reference: 'ln-1',
        kind: 'cheque',
        cheque: null,
        lineInVoucher: null,
        description: 'واریز به ملی 6007',
        chequeMismatch: true,
      }),
    ]);
  });

  it('groups by voucher and customer: another voucher’s or customer’s cheques change nothing', () => {
    const receipts = groupReceipts(
      [line('1', '520', 5n), line('2', '521', 7n, { customer: POUR })],
      [
        cheque('1', '521', 5n),
        cheque('2', '520', 7n, { detailCode: POUR.detailCode }),
      ],
    );

    expect(receipts.map((receipt) => receipt.kind)).toEqual(['cash', 'cash']);
    expect(receipts.map((receipt) => receipt.chequeMismatch)).toEqual([
      false,
      false,
    ]);
  });

  it('reads no receipt from cheques without a line of their customer in the voucher', () => {
    expect(groupReceipts([], [cheque('1', '520', 5n)])).toEqual([]);
  });
});
