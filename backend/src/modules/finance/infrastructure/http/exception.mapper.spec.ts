// Loaded first, for its side effect: the framework barrel instantiates every
// module's mapper, a cycle that must not start from the one under test.
import '@framework/infrastructure';

import { ReceiptAlreadySetAside } from '@finance/domain/exceptions/receipt-already-set-aside.exception';
import { ReceiptAlreadyToSales } from '@finance/domain/exceptions/receipt-already-to-sales.exception';
import { ReceiptNotToSales } from '@finance/domain/exceptions/receipt-not-to-sales.exception';

import { FinanceExceptionMapper } from './exception.mapper';

describe('Problem Details of the receipt triage', () => {
  it.each([
    [
      new ReceiptNotToSales('02/1/002', 'rcp-520-1'),
      'receipt-not-to-sales',
      400,
      'این دریافت به فروش تخصیص نیافته است.',
    ],
    [
      new ReceiptAlreadyToSales('02/1/002', 'rcp-520-1'),
      'receipt-already-to-sales',
      409,
      'این دریافت پیش‌تر به فروش تخصیص یافته است.',
    ],
    [
      new ReceiptAlreadySetAside('02/1/002', 'rcp-520-1'),
      'receipt-already-set-aside',
      409,
      'این دریافت پیش‌تر کنار گذاشته شده است.',
    ],
  ])('maps %s to %s', (exception, typeUri, status, detail) => {
    expect(new FinanceExceptionMapper().toProblemDetail(exception)).toEqual(
      expect.objectContaining({ typeUri, status, detail }),
    );
  });
});
