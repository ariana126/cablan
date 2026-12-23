import { CustomerAccountEvent } from './customer-account-event';
import { ProformaSnapshot } from './proforma-snapshot';

/** A closed pro-forma was reopened (area 7b), with a reason: what closing had released of its prepayments is owed again (`released`, as decimal Rial text). */
export class ReleaseUndone extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly proforma: ProformaSnapshot,
    public readonly released: string,
  ) {
    super(detailCode, customerName, reason);
  }
}
