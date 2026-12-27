import { toProformaLines } from './proforma-lines';
import { ProformaLineRow } from './proforma-lines.sql';

// Rows as the SQL answers them, written by hand: nothing here reaches Nosa.

function goodsRow(overrides: Partial<ProformaLineRow> = {}): ProformaLineRow {
  return {
    lineKey: '7',
    transKind: 0,
    goodsCode: '10203',
    goodsName: 'کابل افشان ۱×۲٫۵',
    ruleName: null,
    quantity: '1000.0000',
    unit: 'متر',
    unitPrice: '95000',
    discount: '5000000',
    tax: '9000000',
    fare: '100000',
    amount: '99100000',
    ...overrides,
  };
}

function ruleRow(overrides: Partial<ProformaLineRow> = {}): ProformaLineRow {
  return {
    lineKey: '8',
    transKind: 2,
    goodsCode: null,
    goodsName: null,
    ruleName: 'کسورات',
    quantity: null,
    unit: null,
    unitPrice: null,
    discount: '0',
    tax: '0',
    fare: '0',
    amount: '-1000000',
    ...overrides,
  };
}

describe('toProformaLines', () => {
  it('knows no pro-forma without rows', () => {
    expect(toProformaLines([])).toBeNull();
  });

  it('reads a pro-forma whose one row has no line as having no lines', () => {
    expect(toProformaLines([{ lineKey: null }])).toEqual([]);
  });

  it('reads a line of goods', () => {
    expect(toProformaLines([goodsRow()])).toEqual([
      {
        kind: 'goods',
        goods: { code: '10203', name: 'کابل افشان ۱×۲٫۵' },
        title: 'کابل افشان ۱×۲٫۵',
        quantity: '1000',
        unit: 'متر',
        unitPrice: 95_000n,
        discount: 5_000_000n,
        tax: 9_000_000n,
        fare: 100_000n,
        amount: 99_100_000n,
      },
    ]);
  });

  it('reads an addition or deduction under its rule’s name, without goods', () => {
    expect(toProformaLines([ruleRow()])).toEqual([
      {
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
      },
    ]);
  });

  it('gives an addition or deduction no quantity, unit or unit price, whatever its row holds', () => {
    const lines = toProformaLines([
      ruleRow({ quantity: '1.0000', unit: 'متر', unitPrice: '95000' }),
    ]);

    expect(lines?.[0]).toMatchObject({
      kind: 'adjustment',
      quantity: null,
      unit: null,
      unitPrice: null,
    });
  });

  it.each([
    ['auxiliary goods', 1],
    ['an adjustment of another line', 3],
  ])('reads %s (kind %i) as goods, which it has', (_, transKind) => {
    const lines = toProformaLines([goodsRow({ transKind })]);

    expect(lines?.[0]).toMatchObject({
      kind: 'goods',
      goods: { code: '10203' },
      quantity: '1000',
    });
  });

  it('keeps the order of the rows', () => {
    const lines = toProformaLines([ruleRow(), goodsRow()]);

    expect(lines?.map((line) => line.kind)).toEqual(['adjustment', 'goods']);
  });

  it.each([
    ['1000.0000', '1000'],
    ['12.5000', '12.5'],
    ['0.0625', '0.0625'],
    ['0.0000', '0'],
    ['-3.1000', '-3.1'],
    ['1000', '1000'],
  ])('reads the quantity %s as %s', (quantity, expected) => {
    expect(toProformaLines([goodsRow({ quantity })])?.[0].quantity).toBe(
      expected,
    );
  });

  it('trims text, and reads a blank unit as none', () => {
    const lines = toProformaLines([
      goodsRow({ goodsCode: ' 10203 ', goodsName: ' کابل ', unit: '  ' }),
    ]);

    expect(lines?.[0]).toMatchObject({
      goods: { code: '10203', name: 'کابل' },
      title: 'کابل',
      unit: null,
    });
  });

  it('gives no unit price when Nosa has none', () => {
    const lines = toProformaLines([goodsRow({ unitPrice: null })]);

    expect(lines?.[0].unitPrice).toBeNull();
  });

  it.each([
    [
      'goods that are not found',
      goodsRow({ goodsCode: null }),
      /line 7: .*goods/,
    ],
    ['a rule without a name', ruleRow({ ruleName: ' ' }), /line 8: .*title/],
    ['money that is no whole number', goodsRow({ tax: '1.5' }), /line 7: /],
  ])('refuses a line with %s, naming the line', (_, row, message) => {
    expect(() => toProformaLines([row])).toThrow(message);
  });
});
