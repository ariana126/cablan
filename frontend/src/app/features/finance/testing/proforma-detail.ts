import { AppProformaDetail, AppSettlementTerm } from '../../../core/finance/proformas-gateway';

/** 1405090801 of the Gherkin, awaiting, with nothing of area 2 yet — the specs' starting point. */
export const AWAITING_PROFORMA: AppProformaDetail = {
  reference: 'r1',
  number: '1405090801',
  date: '2026-11-29',
  validUntil: '2026-12-11',
  customer: { detailCode: '02/1/002', name: 'الکتریک پارس' },
  finalAmount: 165920000,
  status: 'awaiting',
  approvalDate: null,
  flags: [],
  invoiceCount: 0,
  allowedMoves: ['approve', 'void'],
  history: [],
  version: 0,
  nosaPaymentMethod: null,
  nosaDescription: null,
  settlementTerms: null,
  deliveries: [],
  obligations: [],
  invoices: [],
  endings: {
    void: { blockedBy: null, released: 0, toCredit: 0, rows: [] },
    close: null,
  },
  link: null,
  linkedFrom: [],
  canLink: false,
  termsProposal: null,
};

/** A 30 % prepayment three days after approval. */
export const PREPAYMENT_TERM: AppSettlementTerm = {
  title: 'پیش‌پرداخت',
  prepayment: true,
  amountKind: 'percentage',
  amount: 30,
  resolvedAmount: 49776000,
  methods: ['cash'],
  dueBasis: 'after-approval',
  dueDate: null,
  dueDays: 3,
  deliveryNumber: null,
  dueOn: '2026-12-06',
};

/** The rest by cheque, 30 days after delivery 1's invoice. */
export const REMAINDER_TERM: AppSettlementTerm = {
  title: 'قسط 1',
  prepayment: false,
  amountKind: 'remainder',
  amount: null,
  resolvedAmount: 116144000,
  methods: ['cheque', 'cash'],
  dueBasis: 'after-invoice',
  dueDate: null,
  dueDays: 30,
  deliveryNumber: 1,
  dueOn: null,
};
