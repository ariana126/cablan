import { DomainException } from '@framework/domain';

/** The terms add up to more than the pro-forma's final amount (design §5.1). 400 `settlement-terms-exceed-final-amount`. */
export class SettlementTermsExceedFinalAmount extends DomainException {
  constructor(public readonly reference: string) {
    super(`The terms of pro-forma ${reference} exceed its final amount`);
  }
}
