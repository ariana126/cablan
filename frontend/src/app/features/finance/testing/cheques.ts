/**
 * `GET /api/finance/cheques` (finance area 8), today 1405/10/10: one that bounced before today, one
 * due today, two ahead, one of them awaiting collection, and one set aside from the sales process.
 */
const PARS = { detailCode: '02/1/002', name: 'الکتریک پارس' };
const PANAHANDEH = { detailCode: '02/5/700', name: 'پناهنده' };

const CHEQUE = {
  receivedOn: '2026-12-17',
  unallocated: 0,
  state: 'in-hand',
  bouncedOn: null as string | null,
  setAside: false,
  flag: null as string | null,
};

export const CHEQUES = {
  receivedFrom: '2026-10-23',
  today: '2026-12-31',
  mismatchedLines: { count: 1, amount: 10000000 },
  items: [
    {
      ...CHEQUE,
      reference: 'chq-510-594300',
      number: '594300',
      customer: PARS,
      dueDate: '2026-12-26',
      amount: 6000000,
      state: 'bounced',
      bouncedOn: '2026-12-27',
      flag: 'bounced-cheque',
    },
    {
      ...CHEQUE,
      reference: 'chq-550-594400',
      number: '594400',
      customer: PANAHANDEH,
      dueDate: '2026-12-31',
      amount: 5000000,
      unallocated: 5000000,
    },
    {
      ...CHEQUE,
      reference: 'chq-530-594227',
      number: '594227',
      customer: PARS,
      dueDate: '2027-01-22',
      amount: 8000000,
      unallocated: 8000000,
      state: 'passed-on',
    },
    {
      ...CHEQUE,
      reference: 'chq-530-594229',
      number: '594229',
      customer: PARS,
      dueDate: '2027-02-01',
      amount: 9000000,
      state: 'bounced',
      bouncedOn: '2026-12-27',
      flag: 'bounced-cheque-awaiting',
    },
    {
      ...CHEQUE,
      reference: 'chq-530-594228',
      number: '594228',
      customer: PARS,
      dueDate: '2027-02-21',
      amount: 7000000,
      setAside: true,
    },
  ],
};
