import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { PlanPeriod, PlanPeriodUnit } from '@finance/domain/value/plan-periods';
import {
  PlanAmounts,
  PlanCustomer,
  PlanDecision,
  PlanEntry,
} from '@finance/domain/value/sales-plan';

/** One period of the plan with its columns' amounts, all 0 when nothing falls in it. */
export interface SalesPlanRow extends PlanPeriod, PlanAmounts {}

/**
 * «تراز فروش» (area 6): what sales brings in per period, with the records
 * making up every figure, and what is left out of it — every amount in Rial.
 */
export interface SalesPlan {
  readonly by: PlanPeriodUnit;
  /** The range as applied: widened to whole months by month. */
  readonly from: CalendarDate;
  readonly to: CalendarDate;
  /** The last entry's date, whatever the range; `null` with no entry. */
  readonly dataUntil: CalendarDate | null;
  readonly rows: readonly SalesPlanRow[];
  readonly totals: PlanAmounts;
  /** Those of the range. */
  readonly entries: readonly PlanEntry[];
  /** Whatever the range. */
  readonly decisions: readonly PlanDecision[];
  /** Money received that settles nothing yet (design §4.2), whatever the range. */
  readonly waiting: {
    readonly unallocated: bigint;
    readonly credit: bigint;
  };
  /** What the plan can't see (design §4.5; area 3b, §5.7): the invoices with a part no pro-forma stands behind and no terms in force, whatever the range. */
  readonly invoicesWithoutTerms: {
    readonly count: number;
    readonly amount: bigint;
  };
  /** Every customer with anything in the plan, whichever one was asked for. */
  readonly customers: readonly PlanCustomer[];
}
