import { GetCurrentShiftHandler } from './get-current-shift/get-current-shift.handler';
import { GetShiftDaysHandler } from './get-shift-days/get-shift-days.handler';
import { ListRecentShiftsHandler } from './list-recent-shifts/list-recent-shifts.handler';
import { ListShiftProgramsHandler } from './list-shift-programs/list-shift-programs.handler';

export const QueryHandlers = [
  ListShiftProgramsHandler,
  GetShiftDaysHandler,
  GetCurrentShiftHandler,
  ListRecentShiftsHandler,
];
