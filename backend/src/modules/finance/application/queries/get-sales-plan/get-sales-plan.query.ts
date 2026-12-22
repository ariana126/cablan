import { CalendarDate } from '@finance/domain/value/calendar-date.vo';
import { PlanPeriodUnit } from '@finance/domain/value/plan-periods';

/** The sales plan (area 6), by month or by day; `null` for a range end or a customer left out. */
export class GetSalesPlanQuery {
  constructor(
    public readonly by: PlanPeriodUnit,
    public readonly from: CalendarDate | null,
    public readonly to: CalendarDate | null,
    public readonly detailCode: string | null,
  ) {}
}
