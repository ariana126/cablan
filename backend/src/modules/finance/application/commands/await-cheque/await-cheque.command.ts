import { Identity } from '@framework/domain';

/** A bounced cheque left to be collected again («در انتظار وصول», area 5), with a reason, by the signed-in user. */
export class AwaitChequeCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
