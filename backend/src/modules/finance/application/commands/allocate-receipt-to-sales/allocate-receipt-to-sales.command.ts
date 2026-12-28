import { Identity } from '@framework/domain';

import { ReceiptDecisionRequest } from '../receipt-decision-write';

/** Allocates a receipt to sales («تخصیص به فروش»), by the signed-in user. */
export class AllocateReceiptToSalesCommand implements ReceiptDecisionRequest {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
