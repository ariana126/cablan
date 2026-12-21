import { DomainException } from '@framework/domain';

/** An amount of a settlement is not above 0. 400 `settlement-amount-zero`. */
export class SettlementAmountZero extends DomainException {
  constructor(public readonly detailCode: string) {
    super(
      `A settlement on customer account ${detailCode} moves an amount not above 0`,
    );
  }
}
