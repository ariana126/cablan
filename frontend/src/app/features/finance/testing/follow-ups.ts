/** `GET /api/finance/follow-ups` (finance area 8): one item of each way a row can link, and none. */
const PARS = { detailCode: '02/1/002', name: 'الکتریک پارس' };
const PANAHANDEH = { detailCode: '02/5/700', name: 'پناهنده' };

export const FOLLOW_UPS = [
  {
    kind: 'overdue-firm',
    date: '2026-12-06',
    amount: 30000000,
    customer: PARS,
    title: 'پیش‌پرداخت · 1405090801',
    proformaReference: '20-1405090801',
    invoiceReference: null,
  },
  {
    kind: 'overdue-firm',
    date: '2026-12-24',
    amount: 12000000,
    customer: PANAHANDEH,
    title: 'قسط 1 · فاکتور 10800',
    proformaReference: null,
    invoiceReference: 'inv-10800',
  },
  {
    kind: 'proforma-mismatch',
    date: null,
    amount: 0,
    customer: { detailCode: '02/9/001', name: null },
    title: 'پیش‌فاکتور 1405090802',
    proformaReference: '20-1405090802',
    invoiceReference: null,
  },
  {
    kind: 'proforma-missing',
    date: null,
    amount: 4000000,
    customer: null,
    title: 'پیش‌فاکتور 20-1405080001',
    proformaReference: null,
    invoiceReference: null,
  },
  {
    kind: 'invoice-without-terms',
    date: '2026-12-27',
    amount: 10000000,
    customer: PANAHANDEH,
    title: 'فاکتور 10801',
    proformaReference: null,
    invoiceReference: 'inv-10801',
  },
  {
    kind: 'unallocated-receipt',
    date: null,
    amount: 35000000,
    customer: PARS,
    title: '3 دریافت',
    proformaReference: null,
    invoiceReference: null,
  },
];
