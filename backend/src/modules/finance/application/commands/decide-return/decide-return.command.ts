import { ReturnDecisionRequest } from '@finance/domain/value/return-decision';
import { Identity } from '@framework/domain';

/** What a sales return does, decided («تعیین تکلیف مرجوعی», area 7) by the signed-in user on its customer's account. */
export class DecideReturnCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly request: ReturnDecisionRequest,
    public readonly actorId: Identity,
  ) {}
}
