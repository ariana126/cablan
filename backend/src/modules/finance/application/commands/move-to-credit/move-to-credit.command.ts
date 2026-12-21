import { Identity } from '@framework/domain';

/** A move of part of a receipt to the customer's credit (area 4, design R4), by the signed-in user. */
export class MoveToCreditCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly amount: bigint,
    public readonly actorId: Identity,
  ) {}
}
