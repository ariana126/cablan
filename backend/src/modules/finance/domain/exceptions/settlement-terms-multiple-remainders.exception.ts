import { DomainException } from '@framework/domain';

/** At most one term is the remainder (design T2). 400 `settlement-terms-multiple-remainders`. */
export class SettlementTermsMultipleRemainders extends DomainException {
  constructor(public readonly reference: string) {
    super(`The terms of pro-forma ${reference} have more than one remainder`);
  }
}
