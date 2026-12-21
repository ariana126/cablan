import { Identity } from '@framework/domain';

/** A receipt set aside («خارج از فرآیند فروش», area 4, design R6), with a reason, by the signed-in user. */
export class SetAsideReceiptCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
