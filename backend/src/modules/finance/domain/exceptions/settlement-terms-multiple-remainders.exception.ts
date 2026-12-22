import { DomainException } from '@framework/domain';

/** At most one term is the remainder (design T2), of a pro-forma's terms or an invoice's (area 3b). 400 `settlement-terms-multiple-remainders`. */
export class SettlementTermsMultipleRemainders extends DomainException {
  constructor(public readonly reference: string) {
    super(`The terms of ${reference} have more than one remainder`);
  }
}
