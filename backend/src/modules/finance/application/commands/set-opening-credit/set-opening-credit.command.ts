import { Identity } from '@framework/domain';

/**
 * The customer's opening credit (area 4, design R8, §9.2 of the BRD), with a
 * reason, by the signed-in System Admin — the route admits no one else.
 */
export class SetOpeningCreditCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly amount: bigint,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
