import { AppEnding, AppLinkCandidate } from '../../../core/finance/proformas-gateway';

/** Closing 1405090801 with 20,000,000 of it invoiced and 20,000,000 of its prepayment paid. */
export const AN_ENDING: AppEnding = {
  blockedBy: null,
  released: 24000000,
  toCredit: 14000000,
  rows: [{ obligationId: 'o1', title: 'پیش‌پرداخت', released: 24000000, toCredit: 14000000 }],
};

/** An ending that touches no money. */
export const EMPTY_ENDING: AppEnding = { blockedBy: null, released: 0, toCredit: 0, rows: [] };

/** 1405090801, approved: replacing it closes it. */
export const CANDIDATE: AppLinkCandidate = {
  reference: 'r0',
  number: '1405090801',
  date: '2026-11-29',
  finalAmount: 100000000,
  status: 'approved',
  replacement: { endsAs: 'closed', ending: AN_ENDING, refusal: null },
  addOn: { refusal: null },
};
