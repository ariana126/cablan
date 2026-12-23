import { DomainException } from '@framework/domain';

/** The account has no return decision with this id. 404 `return-decision-not-found`. */
export class ReturnDecisionNotFound extends DomainException {
  constructor(
    public readonly detailCode: string,
    public readonly decisionId: string,
  ) {
    super(
      `Customer account ${detailCode} has no return decision ${decisionId}`,
    );
  }
}
