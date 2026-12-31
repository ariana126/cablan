import {
  ShiftCalendarReader,
  ShiftRef,
  TimeWindow,
} from '@framework/application';
import { Injectable } from '@nestjs/common';

interface ShiftFiltered {
  readonly shifts?: ShiftRef[];
  readonly registeredInWindows?: TimeWindow[];
}

/**
 * Turns a daily-BOM filter's shifts into the stretches of time the read ports
 * filter by. One `windowsOf` call, since each loads the whole calendar.
 */
@Injectable()
export class ShiftWindowsResolver {
  constructor(private readonly shiftCalendar: ShiftCalendarReader) {}

  async resolve<F extends ShiftFiltered>(filters: F): Promise<F> {
    // Not `=== undefined`: a request's `null` passes its DTO.
    if (!filters.shifts) {
      return filters;
    }
    return {
      ...filters,
      registeredInWindows: await this.shiftCalendar.windowsOf(filters.shifts),
    };
  }
}
