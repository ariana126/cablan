import { DomainException } from '@framework/domain';

/** The settlement was already undone. 400 `settlement-already-undone`. */
export class SettlementAlreadyUndone extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly settlementId: string,
  ) {
    super(
      `Settlement ${settlementId} of customer account ${detailCode} is already undone`,
    );
  }
}
