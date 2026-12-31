import { Activity, actorCalled } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { LastResponse } from '@serenity-js/rest';
import { systemClock } from '../../support/system-clock';
import { FreezeTimeAt } from '../common/clock';
import { performAsTheSystemAdmin } from '../common/observer';
import { LogInAsPersona } from '../common/personas';
import { keepingTheSpotlight } from '../common/spotlight';
import { CancelShiftProgram } from './cancel-shift-program';
import { CorrectShiftDay } from './correct-shift-day';
import { DefineShiftProgram } from './define-shift-program';
import { EditShiftProgram } from './edit-shift-program';
import {
  cycleOpenOnItsFirstDay,
  EndOfShift,
  ROUTINE_SHIFTS,
  Shift,
  ShiftProgramSpec,
} from './shift-program-details';

/**
 * The facts a scenario starts from, over the API, each request checked: a program that is defined,
 * by the System Admin, and what a named persona has done, whose audit entry the scenario reads.
 */

const define = (spec: ShiftProgramSpec): Activity[] => [
  DefineShiftProgram.viaApiUsing(spec),
  Ensure.that(LastResponse.status(), equals(201)),
];

const accepted = (change: Activity): Activity[] => [
  change,
  Ensure.that(LastResponse.status(), equals(204)),
];

const asThePersona = (name: string, activities: Activity[]): Promise<void> =>
  keepingTheSpotlight(() =>
    actorCalled(name).attemptsTo(LogInAsPersona(name), ...activities),
  );

export const aProgramIsDefined = (spec: ShiftProgramSpec): Promise<void> =>
  performAsTheSystemAdmin(...define(spec));

export const programWasDefinedBy = (
  personaName: string,
  spec: ShiftProgramSpec,
): Promise<void> => asThePersona(personaName, define(spec));

/** After the «اکنون» of the audit rule, whose sentences about an unstarted program name no start. */
const A_LATER_SHIFT: EndOfShift = { shift: 'شب', day: '1405/10/19' };

const anUnstartedProgram = (name: string): ShiftProgramSpec => ({
  name,
  kind: 'one_time',
  cycleDays: 2,
  start: A_LATER_SHIFT,
  days: cycleOpenOnItsFirstDay(ROUTINE_SHIFTS, 2),
});

export const unstartedProgramWasEditedBy = (
  personaName: string,
  programName: string,
): Promise<void> =>
  asThePersona(personaName, [
    ...define(anUnstartedProgram(programName)),
    ...accepted(
      EditShiftProgram.changingItsFirstDayViaApiTo(programName, [
        { name: 'صبح', from: '06:00', to: '10:00' },
      ]),
    ),
  ]);

export const unstartedProgramWasCancelledBy = (
  personaName: string,
  programName: string,
): Promise<void> =>
  asThePersona(personaName, [
    ...define(anUnstartedProgram(programName)),
    ...accepted(CancelShiftProgram.viaApiNamed(programName)),
  ]);

export const shiftDayWasCorrectedBy = (
  personaName: string,
  date: string,
  shifts: Shift[] = ROUTINE_SHIFTS,
): Promise<void> =>
  asThePersona(
    personaName,
    accepted(CorrectShiftDay.viaApiUsing(date, shifts)),
  );

const turnTheClockTo = (instant: Date): Promise<void> =>
  keepingTheSpotlight(() =>
    actorCalled('یاشار').attemptsTo(FreezeTimeAt(instant)),
  );

/**
 * «… اجرا شده باشد». A program can't be defined to start in the past, so where the clock is already
 * past `start` — a feature's background registered its records first — it is turned back there to
 * define it, and then put back.
 */
export const aProgramHasRunSince = async (
  start: Date,
  spec: ShiftProgramSpec,
): Promise<void> => {
  const now = systemClock.now();
  if (start >= now) {
    return aProgramIsDefined(spec);
  }
  await turnTheClockTo(start);
  await aProgramIsDefined(spec);
  await turnTheClockTo(now);
};
