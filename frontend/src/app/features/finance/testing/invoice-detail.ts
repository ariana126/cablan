import { AppInvoiceDetail } from '../../../core/finance/invoices-gateway';

/** Invoice 10800 of the Gherkin, before anyone entered its terms — the specs' starting point. */
export const INVOICE_WITHOUT_TERMS: AppInvoiceDetail = {
  reference: 'inv-10800',
  inNosa: true,
  number: '10800',
  date: '2026-12-24',
  customer: { detailCode: '02/5/700', name: 'پناهنده' },
  amount: 50000000,
  totalAmount: 60000000,
  status: 'without-terms',
  stillOwed: null,
  flags: [],
  version: 0,
  terms: null,
  obligations: [],
  openProformas: [],
  canSaveTerms: true,
  canRemoveTerms: false,
  returns: [],
  history: [],
};

/** The same with 40 % in cash on the invoice's date and the rest by cheque on a fixed date. */
export const INVOICE_WITH_TERMS: AppInvoiceDetail = {
  ...INVOICE_WITHOUT_TERMS,
  status: 'with-terms',
  stillOwed: 50000000,
  version: 3,
  terms: [
    {
      title: 'قسط 1',
      amountKind: 'percentage',
      amount: 40,
      methods: ['cash'],
      dueBasis: 'after-invoice',
      dueDate: null,
      dueDays: 0,
    },
    {
      title: 'قسط 2',
      amountKind: 'remainder',
      amount: null,
      methods: ['cheque', 'cash'],
      dueBasis: 'date',
      dueDate: '2027-02-22',
      dueDays: null,
    },
  ],
  obligations: [
    {
      id: 'o-1',
      title: 'قسط 1',
      amount: 20000000,
      dueDate: '2026-12-24',
      methods: ['cash'],
      state: 'active',
      settled: 0,
      stillOwed: 20000000,
      settlements: [],
    },
    {
      id: 'o-2',
      title: 'قسط 2',
      amount: 30000000,
      dueDate: '2027-02-22',
      methods: ['cash', 'cheque'],
      state: 'active',
      settled: 0,
      stillOwed: 30000000,
      settlements: [],
    },
    {
      id: 'o-0',
      title: 'قسط 1',
      amount: 50000000,
      dueDate: '2026-12-24',
      methods: ['cash'],
      state: 'out',
      settled: 0,
      stillOwed: 50000000,
      settlements: [],
    },
  ],
  canRemoveTerms: true,
  history: [
    {
      action: 'change-terms',
      by: 'کریمی',
      // 1405/10/10 10:00 in Tehran.
      at: '2026-12-31T06:30:00.000Z',
      reason: 'مشتری چک داد',
    },
    {
      action: 'register-terms',
      by: 'فرهادی',
      at: '2026-12-31T05:30:00.000Z',
      reason: null,
    },
  ],
};
