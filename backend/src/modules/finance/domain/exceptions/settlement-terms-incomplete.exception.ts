import { DomainException } from '@framework/domain';

/** A conversion on a pro-forma whose terms are not complete against its final amount now (design §5.1). 409 `settlement-terms-incomplete`. */
export class SettlementTermsIncomplete extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference}'s settlement terms are not complete`);
  }
}
