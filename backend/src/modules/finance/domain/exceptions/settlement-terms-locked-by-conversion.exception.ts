import { DomainException } from '@framework/domain';

/**
 * A change of the settlement terms of a pro-forma with an active conversion
 * (design §5.6): undo the conversions first. 409
 * `settlement-terms-locked-by-conversion`.
 */
export class SettlementTermsLockedByConversion extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `Pro-forma ${reference}'s settlement terms are locked by a converted invoice`,
    );
  }
}
