import { d, Question, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { DeleteRequest, Send } from '@serenity-js/rest';
import { Click } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { taskDependingOn } from '../common/task-depending-on';
import { ShiftProgramsPage } from '../ui/shift-programs-page';
import { theProgramNamed } from './shift-calendar';
import {
  LocateShiftProgramsPage,
  SubmitTheShiftDialog,
} from './shift-programs-form';

/** No door judges the answer, as in `define-shift-program.ts`. */
export const CancelShiftProgram = {
  named: (name: string): Task =>
    Task.where(
      d`#actor cancels the shift program ${name}`,
      LocateShiftProgramsPage(),
      WaitUntil(ShiftProgramsPage.cancelButtonOf(name), isPresent()),
      Click.on(ShiftProgramsPage.cancelButtonOf(name)),
      SubmitTheShiftDialog(ShiftProgramsPage.confirmCancellationButton()),
    ),

  viaApiNamed: (name: string): Task =>
    taskDependingOn(
      `#actor cancels the shift program ${name} (via API)`,
      Question.about('the shift program to cancel', () =>
        theProgramNamed(name),
      ),
      ({ id }) => [Send.a(DeleteRequest.to(`shift-programs/${id}`))],
    ),
};
