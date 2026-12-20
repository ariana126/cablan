/**
 * A pro-forma's commercial status (design §5.1). One with no record is
 * `awaiting`. Stored and carried as these exact strings — the HTTP contract.
 */
export const PROFORMA_STATUS_NAMES = [
  'awaiting',
  'approved',
  'void',
  'closed',
] as const;

export type ProformaStatusName = (typeof PROFORMA_STATUS_NAMES)[number];

/** The moves between statuses, in the order the contract lists them. */
export const PROFORMA_MOVE_NAMES = [
  'approve',
  'step-back',
  'void',
  'close',
  'reopen',
] as const;

export type ProformaMoveName = (typeof PROFORMA_MOVE_NAMES)[number];
