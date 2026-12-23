import { SettledAmountSnapshot } from './account-snapshots';
import { CustomerAccountEvent } from './customer-account-event';
import { ReturnSnapshot } from './return-snapshot';

/** A sales return was decided (area 7, design §5.3): what it took off which obligations, the credit it gave and what went back to forecast — amounts as decimal Rial text. */
export class ReturnDecided extends CustomerAccountEvent {
  constructor(
    detailCode: string,
    customerName: string | null,
    public readonly salesReturn: ReturnSnapshot,
    /** In the order given; empty when the invoice owed nothing. */
    public readonly reductions: readonly SettledAmountSnapshot[],
    /** `null` when it gave none. */
    public readonly credit: string | null,
    /** `null` when nothing went back; the date is ISO. */
    public readonly forecast: {
      readonly amount: string;
      readonly date: string;
    } | null,
  ) {
    super(detailCode, customerName, null);
  }
}
