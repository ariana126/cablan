import { d, Question, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { PutRequest, Send } from '@serenity-js/rest';
import { Click, isEnabled } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { taskDependingOn } from '../common/task-depending-on';
import { ShiftProgramsPage } from '../ui/shift-programs-page';
import { theProgramNamed } from './shift-calendar';
import { Shift } from './shift-program-details';
import {
  EnterTheShifts,
  LocateShiftProgramsPage,
  SubmitTheShiftDialog,
} from './shift-programs-form';

/** Sends the whole program back, which is how the API edits one, with `firstDay` as its first day's
 * shifts where given. */
const SendItBack = (name: string, firstDay?: Shift[]): Task =>
  taskDependingOn(
    `#actor edits the shift program ${name} (via API)`,
    Question.about('the shift program to edit', () => theProgramNamed(name)),
    ({ id, kind, startsAt, cycleDays, days }) => [
      Send.a(
        PutRequest.to(`shift-programs/${id}`).with({
          name,
          kind,
          startsAt,
          cycleDays,
          days: firstDay ? [{ shifts: firstDay }, ...days.slice(1)] : days,
        }),
      ),
    ],
  );

/** No door judges the answer, as in `define-shift-program.ts`. */
export const EditShiftProgram = {
  changingItsFirstDayTo: (name: string, shifts: Shift[]): Task =>
    Task.where(
      d`#actor changes the first day of the shift program ${name}`,
      LocateShiftProgramsPage(),
      WaitUntil(ShiftProgramsPage.editButtonOf(name), isPresent()),
      Click.on(ShiftProgramsPage.editButtonOf(name)),
      // Until the starts are read, nothing can be saved.
      WaitUntil(ShiftProgramsPage.startSelect(), isEnabled()),
      EnterTheShifts(ShiftProgramsPage.cycleDay(1), shifts),
      SubmitTheShiftDialog(),
    ),

  changingItsFirstDayViaApiTo: (name: string, shifts: Shift[]): Task =>
    SendItBack(name, shifts),

  /** As it is, its own start included: whether the program may be edited at all is the question. */
  changingNothingViaApi: (name: string): Task => SendItBack(name),
};
