import { Identity } from '@framework/domain';

import { SettlementRowRequest } from '../account-write';

/**
 * An allocation of one receipt to obligations of the customer (area 4,
 * design §5.3), by the signed-in user: the account's version the user saw,
 * the receipt and one or more rows (pro-forma, obligation, amount in Rial).
 */
export class AllocateReceiptCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly receiptReference: string,
    public readonly rows: readonly SettlementRowRequest[],
    public readonly actorId: Identity,
  ) {}
}
