import {
  allocatedToSales,
  cheque,
  CUSTOMER_CODE,
  CUSTOMER_NAME,
  deposit,
} from '../../application/support/account-fixtures';
import { CustomerAccount } from '../customer-account.aggregate';
import { receiptsToSales } from './receipts-to-sales';

const TO_SALES = deposit('520', 30_000_000n);
const SET_ASIDE = deposit('513', 4_305_000n);
const PENDING = cheque('530', '594227', 8_000_000n);

/** The customer's account, `TO_SALES` allocated to sales and `SET_ASIDE` set aside after it was. */
function decided(): CustomerAccount {
  const account = allocatedToSales(
    CustomerAccount.opened(CUSTOMER_CODE),
    TO_SALES.reference,
    SET_ASIDE.reference,
  );
  account.setAsideReceipt(2, SET_ASIDE.reference, SET_ASIDE, 'تعدیل مس', {
    by: { userId: 'user-9', name: 'محمد' },
    at: new Date('2026-12-16T06:30:00.000Z'),
    customerName: CUSTOMER_NAME,
  });
  return account;
}

describe('receiptsToSales', () => {
  it('keeps only the receipts allocated to sales', () => {
    expect(receiptsToSales([PENDING, TO_SALES, SET_ASIDE], decided())).toEqual([
      TO_SALES,
    ]);
  });

  it('keeps none for a customer with no account record', () => {
    expect(receiptsToSales([PENDING, TO_SALES], null)).toEqual([]);
  });

  it('leaves out one that is another customer’s now, whatever this account decided', () => {
    const moved = {
      ...TO_SALES,
      customer: { detailCode: '02/5/700', name: 'پناهنده' },
    };

    expect(receiptsToSales([moved], decided())).toEqual([]);
  });
});
