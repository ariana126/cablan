/**
 * `GET /api/finance/receipt-triage`: a receipt in each state, and two cheques of one voucher. The
 * first three are one customer's, so they carry one version.
 */
const RECEIPT = {
  receipt: '',
  voucherNumber: '530',
  date: '2026-12-17',
  detailCode: '02/1/002',
  customerName: 'الکتریک پارس',
  kind: 'cheque',
  description: null as string | null,
  chequeNumber: null as string | null,
  chequeDueDate: null as string | null,
  amount: 0,
  state: 'pending',
  reason: null as string | null,
  version: 3,
};

export const CHEQUE_594227 = {
  ...RECEIPT,
  receipt: 'chq-530-594227',
  chequeNumber: '594227',
  chequeDueDate: '2027-01-22',
  amount: 8000000,
};
export const CHEQUE_594228 = {
  ...RECEIPT,
  receipt: 'chq-530-594228',
  chequeNumber: '594228',
  chequeDueDate: '2027-02-21',
  amount: 7000000,
};
export const DEPOSIT_520 = {
  ...RECEIPT,
  receipt: 'rcp-520-1',
  voucherNumber: '520',
  date: '2026-12-15',
  kind: 'cash',
  description: 'واریز به ملی 6007',
  amount: 20000000,
};
export const DEPOSIT_550 = {
  ...DEPOSIT_520,
  receipt: 'rcp-550-1',
  voucherNumber: '550',
  detailCode: '02/5/700',
  customerName: 'پناهنده',
  amount: 5000000,
  version: 1,
};

export const PENDING = {
  rows: [CHEQUE_594227, CHEQUE_594228, DEPOSIT_520],
  pendingTotal: { count: 3, amount: 35000000 },
};

/** Every state: one pending, one set aside with its reason, one allocated to sales. */
export const EVERY_STATE = {
  rows: [
    CHEQUE_594227,
    { ...DEPOSIT_520, state: 'set-aside', reason: 'بابت خرید مس است' },
    { ...DEPOSIT_550, state: 'to-sales' },
  ],
  pendingTotal: { count: 1, amount: 8000000 },
};

export const HISTORY = [
  {
    by: 'یاشار',
    at: '2026-12-31T08:00:00.000Z',
    kind: 'to-sales',
    reason: null,
  },
  {
    by: 'محمد',
    at: '2026-12-31T05:30:00.000Z',
    kind: 'set-aside',
    reason: 'بابت خرید مس است',
  },
];
