import { DomainEvent } from '@framework/domain';

/**
 * What every write on a customer's account records (area 4, design §5.5) —
 * one event per write, so one audit entry: the account's detail code and the
 * customer's name as the sales data gave it at the write (`null` when it
 * gave none), the subject «<name> (<detailCode>)», and the reason (`null`
 * where the action needs none).
 */
export abstract class CustomerAccountEvent implements DomainEvent {
  constructor(
    public readonly detailCode: string,
    public readonly customerName: string | null,
    public readonly reason: string | null,
  ) {}
}
