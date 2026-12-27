import { ProformaLine, proformaLinesTotal } from './proforma-line';

function goodsLine(amount: bigint): ProformaLine {
  return {
    kind: 'goods',
    goods: { code: '10203', name: 'کابل افشان ۱×۲٫۵' },
    title: 'کابل افشان ۱×۲٫۵',
    quantity: '1000',
    unit: 'متر',
    unitPrice: 95_000n,
    discount: 0n,
    tax: 0n,
    fare: 0n,
    amount,
  };
}

const DEDUCTION: ProformaLine = {
  kind: 'adjustment',
  goods: null,
  title: 'کسورات',
  quantity: null,
  unit: null,
  unitPrice: null,
  discount: 0n,
  tax: 0n,
  fare: 0n,
  amount: -1_000_000n,
};

describe('proformaLinesTotal', () => {
  it('is 0 for no lines', () => {
    expect(proformaLinesTotal([])).toBe(0n);
  });

  it('sums the line amounts, adjustments included', () => {
    const lines = [goodsLine(90_000_000n), goodsLine(75_920_000n), DEDUCTION];

    expect(proformaLinesTotal(lines)).toBe(164_920_000n);
  });
});
