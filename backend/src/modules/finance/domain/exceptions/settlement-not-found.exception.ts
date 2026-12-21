import { DomainException } from '@framework/domain';

/** The account has no settlement of that kind with this id. 404 `settlement-not-found`. */
export class SettlementNotFound extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly settlementId: string,
  ) {
    super(
      `Customer account ${detailCode} has no such settlement ${settlementId}`,
    );
  }
}
