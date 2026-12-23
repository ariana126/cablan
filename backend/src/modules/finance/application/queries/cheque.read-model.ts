import { BouncedChequeFlag } from '@finance/domain/value/account-flags';
import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { ChequeState } from '@finance/domain/value/cheque-standing';
import { ReceiptCustomer } from '@finance/domain/value/receipt';

/** «چک‌های دریافتی» (area 8, design §5.3), as of the sales data now. */
export interface ChequeList {
  /** The start date: a cheque received before it is not here. */
  readonly receivedFrom: CalendarDate;
  readonly today: CalendarDate;
  /**
   * The lines that do not match their voucher's cheques, so have no due date
   * and are not among `items`. One set aside is not counted: nothing is asked
   * about it, as in the follow-ups.
   */
  readonly mismatchedLines: {
    readonly count: number;
    /** In Rial. */
    readonly amount: bigint;
  };
  /** By due date, then number read as a number, then reference. */
  readonly items: readonly ChequeListItem[];
}

export interface ChequeListItem {
  readonly reference: string;
  readonly number: string;
  readonly customer: ReceiptCustomer;
  readonly receivedOn: CalendarDate;
  readonly dueDate: CalendarDate;
  /** In Rial. */
  readonly amount: bigint;
  /** In Rial: neither allocated nor moved to credit; 0 while a bounce is in force, or set aside. */
  readonly unallocated: bigint;
  readonly state: ChequeState;
  /** The day of the bounce in force. */
  readonly bouncedOn: CalendarDate | null;
  /** Set aside from sales («خارج از فرآیند فروش»). */
  readonly setAside: boolean;
  readonly flag: BouncedChequeFlag | null;
}
