import { UndoableSettlementKind } from '@finance/domain/value/account-settlement';
import { Identity } from '@framework/domain';

/**
 * An undo of one settlement of a customer's account (area 4, design R7) —
 * an allocation, a move to credit (the credit moved back to its receipt) or
 * a credit spend, by its id — with a reason, by the signed-in user.
 */
export class UndoSettlementCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly kind: UndoableSettlementKind,
    public readonly settlementId: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
