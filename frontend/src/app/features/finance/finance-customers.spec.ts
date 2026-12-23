import { describe, expect, it } from 'vitest';

import { customerFilterOptions, customerText } from './finance-customers';

describe('the customers a finance list is filtered by', () => {
  it('offers each customer once, by name, then code; one with no name by its code, last', () => {
    const records = [
      { customer: { detailCode: '02/9/001', name: null } },
      { customer: { detailCode: '02/5/700', name: 'پناهنده' } },
      { customer: null },
      { customer: { detailCode: '02/1/003', name: 'الکتریک پارس' } },
      { customer: { detailCode: '02/1/002', name: 'الکتریک پارس' } },
      { customer: { detailCode: '02/5/700', name: null } },
    ];

    expect(customerFilterOptions(records)).toEqual([
      { value: '', label: 'همه مشتریان' },
      { value: '02/1/002', label: 'الکتریک پارس — 02/1/002', chosenLabel: 'الکتریک پارس' },
      { value: '02/1/003', label: 'الکتریک پارس — 02/1/003', chosenLabel: 'الکتریک پارس' },
      { value: '02/5/700', label: 'پناهنده — 02/5/700', chosenLabel: 'پناهنده' },
      { value: '02/9/001', label: '02/9/001', chosenLabel: '02/9/001' },
    ]);
  });

  it('names a customer by its name, else its code, «-» for none', () => {
    expect(customerText({ detailCode: '02/5/700', name: 'پناهنده' })).toBe('پناهنده');
    expect(customerText({ detailCode: '02/5/700', name: null })).toBe('02/5/700');
    expect(customerText(null)).toBe('-');
  });
});
