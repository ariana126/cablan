import { ReasonRequired } from '../exceptions/reason-required.exception';

/** A reason's longest, once trimmed (area 1). The DTOs refuse longer as a 400 first. */
export const REASON_MAX_LENGTH = 500;

/**
 * The reason trimmed — required and not blank (`proforma-move-reason-required`,
 * naming `subject`: a pro-forma's reference or an account's detail code).
 * Longer than the cap is a plain error (a 500): the DTO refuses it as a 400
 * before it gets here.
 */
export function requiredReason(reason: string | null, subject: string): string {
  const trimmed = reason?.trim() ?? '';
  if (trimmed === '') {
    throw new ReasonRequired(subject);
  }
  assertNotTooLong(trimmed);
  return trimmed;
}

/** The reason trimmed, blank as `null`; longer than the cap is a plain error (a 500). */
export function optionalReason(reason: string | null): string | null {
  const trimmed = reason?.trim() ?? '';
  assertNotTooLong(trimmed);
  return trimmed === '' ? null : trimmed;
}

function assertNotTooLong(trimmed: string): void {
  if (trimmed.length > REASON_MAX_LENGTH) {
    throw new Error(`A reason is at most ${REASON_MAX_LENGTH} characters`);
  }
}
