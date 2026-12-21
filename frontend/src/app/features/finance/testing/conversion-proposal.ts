import { AppConversionProposal } from '../../../core/finance/proformas-gateway';

/**
 * The BRD example (design §5.2): invoice 10347, 20,000,000 for 1405090801 — a 6,000,000 prepayment
 * share, two 7,000,000 firm obligations, and the two forecasts each shrunk by 7,000,000.
 */
export const PROPOSAL: AppConversionProposal = {
  invoice: {
    reference: 'inv-10347',
    number: '10347',
    date: '2026-12-23',
    amountForProforma: 20000000,
    totalAmount: 24000000,
  },
  prepaymentShare: 6000000,
  prepaymentShareLeft: 30000000,
  convertible: 14000000,
  firm: [
    {
      termPosition: 2,
      termTitle: 'قسط 1',
      amount: 7000000,
      dueDate: '2027-01-22',
      methods: ['cheque', 'cash'],
    },
    {
      termPosition: 3,
      termTitle: 'قسط 2',
      amount: 7000000,
      dueDate: '2027-02-21',
      methods: ['cheque'],
    },
  ],
  shrinks: [
    {
      obligationId: 'o-1',
      termTitle: 'قسط 1',
      currentAmount: 35000000,
      shrink: 7000000,
      remainingAmount: 28000000,
      remainderDueDate: '2027-01-25',
    },
    {
      obligationId: 'o-2',
      termTitle: 'قسط 2',
      currentAmount: 35000000,
      shrink: 7000000,
      remainingAmount: 28000000,
      remainderDueDate: '2027-02-24',
    },
  ],
  shrinkTotal: 14000000,
  surplus: 0,
  version: 7,
};
