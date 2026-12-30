import { d, Task } from '@serenity-js/core';
import { PutRequest, Send } from '@serenity-js/rest';
import { Click } from '@serenity-js/web';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { ShiftProgramsPage } from '../ui/shift-programs-page';
import { Shift } from './shift-program-details';
import {
  EnterTheShifts,
  LocateShiftDay,
  SubmitTheShiftDialog,
} from './shift-programs-form';

/** No door judges the answer, as in `define-shift-program.ts`. */
export const CorrectShiftDay = {
  using: (date: string, shifts: Shift[]): Task =>
    Task.where(
      d`#actor corrects the shifts of ${date}`,
      LocateShiftDay(date),
      Click.on(ShiftProgramsPage.correctButtonOf(date)),
      EnterTheShifts(ShiftProgramsPage.dialog(), shifts),
      SubmitTheShiftDialog(),
    ),

  /** Without `startsAt`: these programs never put two shift days on one date. */
  viaApiUsing: (date: string, shifts: Shift[]): Task =>
    Task.where(
      d`#actor corrects the shifts of ${date} (via API)`,
      Send.a(
        PutRequest.to(`shift-calendar/days/${jalaliDateToIsoDate(date)}`).with({
          shifts,
        }),
      ),
    ),
};
