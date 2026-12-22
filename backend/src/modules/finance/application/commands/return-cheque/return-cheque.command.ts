import { Identity } from '@framework/domain';

/** A bounced cheque returned to unpaid («برگشت چک به پرداخت‌نشده», area 5), with a reason, by the signed-in user. */
export class ReturnChequeCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
