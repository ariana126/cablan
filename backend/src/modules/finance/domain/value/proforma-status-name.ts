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

/**
 * What a pro-forma's history records: its status moves, and (area 2) each
 * save of its settlement terms or delivery schedule — «ثبت …» when it had
 * none before, «تغییر …» after — (area 3) each invoice converted or its
 * conversion undone, (area 7) each return decision that put goods back
 * into forecast, or its undo, and (area 7b) each link to an older pro-forma,
 * or its removal. Stored and carried as these exact strings.
 */
export const PROFORMA_HISTORY_MOVES = [
  ...PROFORMA_MOVE_NAMES,
  'register-terms',
  'change-terms',
  'register-deliveries',
  'change-deliveries',
  'convert-invoice',
  'undo-conversion',
  'decide-return',
  'undo-return',
  'link-replacement',
  'link-add-on',
  'remove-link',
] as const;

export type ProformaHistoryMove = (typeof PROFORMA_HISTORY_MOVES)[number];
