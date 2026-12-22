import { DomainException } from '@framework/domain';

/** An amount of a settlement, or an instalment of an invoice's terms (area 3b), is not above 0 — of `subject`: an account's detail code, or an invoice's reference. 400 `settlement-amount-zero`. */
export class SettlementAmountZero extends DomainException {
  constructor(public readonly subject: string) {
    super(`An amount of ${subject} is not above 0`);
  }
}
