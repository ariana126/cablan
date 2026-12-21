import { SettlementTerm } from '@finance/domain/value/settlement-term';
import { Identity } from '@framework/domain';

/**
 * A save of a pro-forma's settlement terms (area 2), by the signed-in user:
 * the whole list, in the user's order. `expectedVersion` is the record's
 * version the user saw; `reason` is as typed (trimmed by the domain;
 * required once approved, ignored while awaiting).
 */
export class SaveSettlementTermsCommand {
  constructor(
    public readonly reference: string,
    public readonly expectedVersion: number,
    public readonly reason: string | null,
    public readonly terms: readonly SettlementTerm[],
    public readonly actorId: Identity,
  ) {}
}
