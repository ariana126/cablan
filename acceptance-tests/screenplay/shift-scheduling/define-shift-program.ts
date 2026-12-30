import { d, Question, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter, isEnabled } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { isGone } from '../common/is-gone';
import { WaitUntil } from '../common/polling';
import { ShiftProgramsPage } from '../ui/shift-programs-page';
import { endOfShift } from './shift-calendar';
import { ShiftProgramSpec } from './shift-program-details';
import {
  EnterTheShifts,
  LocateShiftProgramsPage,
  SubmitTheShiftDialog,
} from './shift-programs-form';

const ChooseTheStart = ({ start }: ShiftProgramSpec): Task => {
  if (start instanceof Date) {
    throw new Error('In the browser a program starts at the end of a shift.');
  }
  return Task.where(
    d`#actor starts it at the end of ${start.shift} of ${start.day}`,
    WaitUntil(ShiftProgramsPage.startSelect(), isEnabled()),
    ChooseFromSelect(
      ShiftProgramsPage.startSelect(),
      ShiftProgramsPage.startOption(start.shift, start.day),
    ),
  );
};

/** Neither door judges the answer: a precondition or a plain `When` does, an attempt's `Then` does. */
export const DefineShiftProgram = {
  using: (spec: ShiftProgramSpec): Task =>
    Task.where(
      d`#actor defines the shift program ${spec.name}`,
      LocateShiftProgramsPage(),
      Click.on(ShiftProgramsPage.defineButton()),
      WaitUntil(ShiftProgramsPage.programNameField(), isPresent()),
      Enter.theValue(spec.name).into(ShiftProgramsPage.programNameField()),
      Enter.theValue(spec.cycleDays).into(ShiftProgramsPage.cycleDaysField()),
      WaitUntil(ShiftProgramsPage.cycleDay(spec.cycleDays), isPresent()),
      WaitUntil(ShiftProgramsPage.cycleDay(spec.cycleDays + 1), isGone()),
      Click.on(
        spec.kind === 'one_time'
          ? ShiftProgramsPage.oneTimeOption()
          : ShiftProgramsPage.repeatingOption(),
      ),
      ...spec.days.flatMap((shifts, index) =>
        shifts.length === 0
          ? []
          : [EnterTheShifts(ShiftProgramsPage.cycleDay(index + 1), shifts)],
      ),
      // Last: its options come from a request of their own, and an empty select does not open.
      ChooseTheStart(spec),
      SubmitTheShiftDialog(),
    ),

  viaApiUsing: ({ name, kind, cycleDays, start, days }: ShiftProgramSpec) =>
    Task.where(
      d`#actor defines the shift program ${name} (via API)`,
      Send.a(
        PostRequest.to('shift-programs').with(
          Question.about('the shift program', async () => ({
            name,
            kind,
            startsAt:
              start instanceof Date
                ? start.toISOString()
                : await endOfShift(start),
            cycleDays,
            days: days.map((shifts) => ({ shifts })),
          })),
        ),
      ),
    ),
};
