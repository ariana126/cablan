import { Identity } from '@framework/domain';

import { ReceiptDecisionRequest } from '../receipt-decision-write';

/** Sets a receipt aside («کنار گذاشتن»), by the signed-in user. */
export class SetAsideReceiptCommand implements ReceiptDecisionRequest {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
