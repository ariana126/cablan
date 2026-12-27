import { AppProformaLine } from '../../../core/finance/proformas-gateway';

/** A goods line with nothing taken off or added, to be overridden where a test cares. */
export function goodsLine(overrides: Partial<AppProformaLine> = {}): AppProformaLine {
  return {
    kind: 'goods',
    goodsCode: '101',
    title: 'کابل افشان ۲×۱٫۵',
    quantity: '1000',
    unit: 'متر',
    unitPrice: 100000,
    discount: 0,
    tax: 0,
    fare: 0,
    amount: 100000000,
    ...overrides,
  };
}

/** Two goods lines, a discount on the first alone: one adjustment column shows, and there is a sum. */
export const DISCOUNTED_LINES: readonly AppProformaLine[] = [
  goodsLine({ discount: 4080000, amount: 95920000 }),
  goodsLine({
    goodsCode: '205',
    title: 'سیم مفتولی ۱×۴',
    quantity: '500',
    unitPrice: 140000,
    amount: 70000000,
  }),
];

/** Nothing taken off or added, so no adjustment column shows; its quantity is a fraction. */
export const PLAIN_LINES: readonly AppProformaLine[] = [
  goodsLine({ quantity: '12.5', unitPrice: 8000, amount: 100000 }),
];

/** An addition or deduction, which has no goods. */
export const ADJUSTMENT_LINE: AppProformaLine = {
  kind: 'adjustment',
  goodsCode: null,
  title: 'هزینه بسته‌بندی',
  quantity: null,
  unit: null,
  unitPrice: null,
  discount: 0,
  tax: 0,
  fare: 0,
  amount: 250000,
};
