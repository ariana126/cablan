import { invoiceCountOf } from './proforma-invoice-count';

const linked = (...references: string[]) =>
  references.map((reference) => ({ reference }));

const converted = (...references: string[]) =>
  references.map((invoiceReference) => ({
    invoiceReference,
    invoiceAmount: 1000n,
  }));

describe('invoiceCountOf', () => {
  it('is 0 with no invoice linked and none converted', () => {
    expect(invoiceCountOf([], [])).toBe(0);
  });

  it('counts the linked invoices', () => {
    expect(invoiceCountOf(linked('a', 'b'), [])).toBe(2);
  });

  it('counts an invoice the sales data answers twice once', () => {
    expect(invoiceCountOf(linked('a', 'a'), [])).toBe(1);
  });

  it('counts a converted invoice still linked once', () => {
    expect(invoiceCountOf(linked('a'), converted('a'))).toBe(1);
  });

  it('counts an active conversion of an invoice no longer linked', () => {
    expect(invoiceCountOf(linked('a'), converted('a', 'c'))).toBe(2);
  });
});
