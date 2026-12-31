import { RecentShiftsPreset } from '@shift-scheduling/domain/service/recent-shifts';

/** The shifts a preset such as «شیفت قبلی» means now. */
export class ListRecentShiftsQuery {
  constructor(public readonly preset: RecentShiftsPreset) {}
}
