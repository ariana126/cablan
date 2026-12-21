import { Identity } from '@framework/domain';

/** A receipt set aside brought back into the sales process (area 4, design R6), with a reason, by the signed-in user. */
export class BringBackReceiptCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
