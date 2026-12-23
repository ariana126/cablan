import { CustomerAccountEvent } from './customer-account-event';
import { ProformaSnapshot } from './proforma-snapshot';

/**
 * A pro-forma was voided or closed (area 7b), with a reason: what had paid
 * it went to the customer's credit (`credit`), and closing released what no
 * invoice used of its prepayments (`released`) — each as decimal Rial text,
 * `null` when there was none.
 */
export class ProformaMoneyFreed extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    reason: string,
    public readonly proforma: ProformaSnapshot,
    public readonly credit: string | null,
    public readonly released: string | null,
  ) {
    super(detailCode, customerName, reason);
  }
}
