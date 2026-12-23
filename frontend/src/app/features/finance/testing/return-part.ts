import { AppReturnPart } from '../../../core/finance/return-part';

/**
 * Return 7811 of the Gherkin (finance area 7): 20,000,000 of invoice 10412, whose two instalments
 * still owe 14,000,000 — the rest would go to credit. Its pro-forma is approved, so the goods may go
 * back into its forecast.
 */
export const UNDECIDED_RETURN: AppReturnPart = {
  reference: 'ret-7811-1',
  inNosa: true,
  number: '7811',
  // 1405/10/20
  date: '2027-01-10',
  amount: 20000000,
  invoice: { reference: 'inv-10412', number: '10412' },
  proforma: { reference: '20-1405090801', number: '1405090801' },
  detailCode: '02/1/002',
  status: 'undecided',
  flags: ['undecided-return'],
  blockedBy: null,
  proposal: {
    reduction: 14000000,
    credit: 6000000,
    mayForecast: true,
    proformaVersion: 9,
    rows: [
      {
        obligationId: 'o-2',
        title: 'قسط 2 فاکتور 10412',
        dueDate: '2027-02-20',
        stillOwed: 7000000,
        amount: 7000000,
      },
      {
        obligationId: 'o-1',
        title: 'قسط 1 فاکتور 10412',
        dueDate: '2027-01-21',
        stillOwed: 7000000,
        amount: 7000000,
      },
    ],
  },
  decision: null,
};

/** Its invoice isn't converted yet, so nothing can be decided. */
export const BLOCKED_RETURN: AppReturnPart = {
  ...UNDECIDED_RETURN,
  reference: 'ret-7812-1',
  number: '7812',
  blockedBy: 'invoice-not-converted',
  proposal: null,
};

/** Decided, of an invoice without a pro-forma: all of it off the invoice's obligations. */
export const DECIDED_RETURN: AppReturnPart = {
  reference: 'ret-7790-1',
  inNosa: true,
  number: '7790',
  // 1405/10/12
  date: '2027-01-02',
  amount: 5000000,
  invoice: { reference: 'inv-10800', number: '10800' },
  proforma: null,
  detailCode: '02/1/002',
  status: 'decided',
  flags: [],
  blockedBy: null,
  proposal: null,
  decision: {
    id: 'd-1',
    reduction: 5000000,
    credit: 0,
    forecast: null,
    by: 'فرهادی',
    at: '2027-01-02T05:30:00.000Z',
    proformaVersion: null,
  },
};

/** Decided with goods put back into forecast, and then lost by Nosa. */
export const LOST_RETURN: AppReturnPart = {
  ...DECIDED_RETURN,
  reference: 'ret-7700-1',
  inNosa: false,
  number: null,
  date: null,
  amount: null,
  invoice: { reference: 'inv-10412', number: '10412' },
  proforma: { reference: '20-1405090801', number: '1405090801' },
  flags: ['return-mismatch'],
  decision: {
    ...DECIDED_RETURN.decision!,
    id: 'd-2',
    reduction: 1000000,
    credit: 2000000,
    forecast: { amount: 3000000, date: '2027-01-30' },
    proformaVersion: 9,
  },
};

/** Its invoice is from before the finance start date, or can't be found. */
export const BEFORE_START_RETURN: AppReturnPart = {
  ...UNDECIDED_RETURN,
  reference: 'ret-7600-1',
  number: '7600',
  invoice: null,
  proforma: null,
  status: 'before-start',
  flags: ['return-before-start'],
  proposal: null,
};
