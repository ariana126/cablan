import { CalendarDate } from './calendar-date.vo';
import { Receipt, receiptLabel } from './receipt';

function receipt(overrides: Partial<Receipt> = {}): Receipt {
  return {
    reference: 'rcp-520-1',
    kind: 'cash',
    customer: { detailCode: '02/5/620', name: 'مهندس پور جعفری' },
    date: CalendarDate.fromString('2026-12-15'),
    voucherNumber: '520',
    lineInVoucher: null,
    description: 'واریز به ملی 6007',
    cheque: null,
    amount: 30_000_000n,
    chequeMismatch: false,
    ...overrides,
  };
}

describe('receiptLabel', () => {
  it('names a line by its voucher', () => {
    expect(receiptLabel(receipt(), 'rcp-520-1')).toBe('دریافت سند 520');
  });

  it('names one of several lines of the customer in a voucher by its place too', () => {
    expect(receiptLabel(receipt({ lineInVoucher: 2 }), 'rcp-520-2')).toBe(
      'دریافت سند 520 (2)',
    );
  });

  it('names a split cheque by its number', () => {
    const cheque = receipt({
      kind: 'cheque',
      cheque: {
        number: '594227',
        bank: 'ملت',
        dueDate: CalendarDate.fromString('2026-10-18'),
        standing: { state: 'in-hand', bounce: null },
      },
      description: null,
    });

    expect(receiptLabel(cheque, 'chq-512-594227')).toBe('چک 594227');
  });

  it('names a receipt the sales data no longer holds by its reference', () => {
    expect(receiptLabel(null, 'rcp-520-1')).toBe('دریافت rcp-520-1');
  });
});
