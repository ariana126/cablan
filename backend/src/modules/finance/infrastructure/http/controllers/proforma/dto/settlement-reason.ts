import { PROFORMA_MOVE_REASON_MAX_LENGTH } from '@finance/domain/proforma-status.aggregate';

/** Trims a string; anything else is left for the validators to refuse. */
export function trimmed({ value }: { value: unknown }): unknown {
  return typeof value === 'string' ? value.trim() : value;
}

/**
 * Validate the reason only when one is sent: whether one is needed is the
 * domain's call — once approved a missing or blank one is 400
 * `proforma-move-reason-required`, after the version and status checks (the
 * contract's order).
 */
export function whenReasonGiven(dto: { readonly reason?: unknown }): boolean {
  return dto.reason !== undefined && dto.reason !== null;
}

export const SETTLEMENT_REASON_PROPERTY = {
  type: String,
  nullable: true,
  maxLength: PROFORMA_MOVE_REASON_MAX_LENGTH,
  description:
    'Why; trimmed. Required and not blank once approved (400 proforma-move-reason-required), ignored while awaiting',
  example: null,
};

/** The version the user saw; another current version is 409 `proforma-changed`. */
export const EXPECTED_VERSION_DESCRIPTION =
  'The pro-forma’s version the user saw (its detail’s `version`); another current version is 409 proforma-changed';
