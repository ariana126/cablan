import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Actor, actorInTheSpotlight } from '@serenity-js/core';
import { tehranWallClockInstant } from '../../screenplay/common/jalali-datetime';
import { performAsAnObserverOtherThanTheActor } from '../../screenplay/common/observer';
import { triedThrough } from '../../screenplay/common/refusal-door-context';
import { CancelShiftProgram } from '../../screenplay/shift-scheduling/cancel-shift-program';
import { CorrectShiftDay } from '../../screenplay/shift-scheduling/correct-shift-day';
import { DefineShiftProgram } from '../../screenplay/shift-scheduling/define-shift-program';
import { EditShiftProgram } from '../../screenplay/shift-scheduling/edit-shift-program';
import {
  EnsureNoProgramIsNamed,
  EnsureShiftsOfDayAre,
} from '../../screenplay/shift-scheduling/shift-calendar';
import {
  cycleFrom,
  cycleOpenOnItsFirstDay,
  ROUTINE_SHIFTS,
  Shift,
  ShiftProgramSpec,
  shiftsFrom,
} from '../../screenplay/shift-scheduling/shift-program-details';
import {
  aProgramHasRunSince,
  aProgramIsDefined,
  programWasDefinedBy,
  shiftDayWasCorrectedBy,
  unstartedProgramWasCancelledBy,
  unstartedProgramWasEditedBy,
} from '../../screenplay/shift-scheduling/shift-program-preconditions';
import {
  EnsureTheChangeWasAccepted,
  LocateShiftDay,
} from '../../screenplay/shift-scheduling/shift-programs-form';
import {
  EnsureToldTheCurrentShiftStays,
  EnsureToldTheProgramHasStarted,
  EnsureToldTheProgramStartsTooEarly,
  EnsureToldTheShiftsOverlap,
} from '../../screenplay/shift-scheduling/shift-refusals';

// Doors: screenplay/shift-scheduling/CLAUDE.md. Shared, in step-definitions/common.steps.ts:
// «اکنون … ساعت … باشد», «… وارد سیستم شده باشد» and «پیغام خطای عدم دسترسی نشان داده شود». The audit
// log's own steps are audit-logging/viewing-audit-log.steps.ts's.

const oneTimeProgram = (
  name: string,
  cycleDays: number,
  shift: string,
  day: string,
  days: Shift[][] = cycleOpenOnItsFirstDay(ROUTINE_SHIFTS, cycleDays),
): ShiftProgramSpec => ({
  name,
  kind: 'one_time',
  cycleDays,
  start: { shift, day },
  days,
});

Given(
  'اینکه برنامه شیفت تکرارشونده {int} روزه {string} از {string} ساعت {string} با شیفت های زیر اجرا شده باشد',
  (
    cycleDays: number,
    name: string,
    date: string,
    time: string,
    table: DataTable,
  ) => {
    const start = tehranWallClockInstant(date, time);
    return aProgramHasRunSince(start, {
      name,
      kind: 'repeating',
      cycleDays,
      start,
      days: cycleFrom(table.hashes(), cycleDays),
    });
  },
);

Given(
  'برنامه شیفت یک باره {int} روزه {string} از پایان شیفت {word} {string} با شیفت {word} {string} تا {string} در روز اول تعریف شده باشد',
  (
    cycleDays: number,
    name: string,
    startShift: string,
    startDay: string,
    shift: string,
    from: string,
    to: string,
  ) =>
    aProgramIsDefined(
      oneTimeProgram(
        name,
        cycleDays,
        startShift,
        startDay,
        cycleOpenOnItsFirstDay([{ name: shift, from, to }], cycleDays),
      ),
    ),
);

Given(
  '{actorName} برنامه شیفت یک باره {int} روزه {string} را از پایان شیفت {word} {string} تعریف کرده باشد',
  (
    personaName: string,
    cycleDays: number,
    name: string,
    shift: string,
    day: string,
  ) =>
    programWasDefinedBy(
      personaName,
      oneTimeProgram(name, cycleDays, shift, day),
    ),
);

Given(
  '{actorName} برنامه شیفت یک باره {string} را که شروع نشده بود ویرایش کرده باشد',
  (personaName: string, name: string) =>
    unstartedProgramWasEditedBy(personaName, name),
);

Given(
  '{actorName} برنامه شیفت یک باره {string} را که شروع نشده بود لغو کرده باشد',
  (personaName: string, name: string) =>
    unstartedProgramWasCancelledBy(personaName, name),
);

Given(
  '{actorName} شیفت های روز {string} را اصلاح کرده باشد',
  (personaName: string, date: string) =>
    shiftDayWasCorrectedBy(personaName, date),
);

When(
  '{actor} شیفت های روز {string} را در برنامه شیفت مشاهده می کند',
  (actor: Actor, date: string) => actor.attemptsTo(LocateShiftDay(date)),
);

When(
  '{actor} برنامه شیفت یک باره {int} روزه {string} را از پایان شیفت {word} {string} با شیفت های زیر تعریف می کند',
  (
    actor: Actor,
    cycleDays: number,
    name: string,
    shift: string,
    day: string,
    table: DataTable,
  ) =>
    actor.attemptsTo(
      DefineShiftProgram.using(
        oneTimeProgram(
          name,
          cycleDays,
          shift,
          day,
          cycleFrom(table.hashes(), cycleDays),
        ),
      ),
      EnsureTheChangeWasAccepted(),
    ),
);

When(
  '{actor} تلاش می کند برنامه شیفت یک باره {int} روزه {string} را از پایان شیفت {word} {string} با شیفت های زیر تعریف کند',
  (
    actor: Actor,
    cycleDays: number,
    name: string,
    shift: string,
    day: string,
    table: DataTable,
  ) => {
    triedThrough('browser');
    return actor.attemptsTo(
      DefineShiftProgram.using(
        oneTimeProgram(
          name,
          cycleDays,
          shift,
          day,
          cycleFrom(table.hashes(), cycleDays),
        ),
      ),
    );
  },
);

// Over the API for everyone: some have no access, and the page offers nobody a shift that has ended.
When(
  '{actor} تلاش می کند برنامه شیفت یک باره {int} روزه {string} را از پایان شیفت {word} {string} تعریف کند',
  (
    actor: Actor,
    cycleDays: number,
    name: string,
    shift: string,
    day: string,
  ) => {
    triedThrough('api');
    return actor.attemptsTo(
      DefineShiftProgram.viaApiUsing(
        oneTimeProgram(name, cycleDays, shift, day),
      ),
    );
  },
);

When(
  '{actor} برنامه شیفت {string} را لغو می کند',
  (actor: Actor, name: string) =>
    actor.attemptsTo(
      CancelShiftProgram.named(name),
      EnsureTheChangeWasAccepted(),
    ),
);

When(
  '{actor} شیفت روز اول برنامه شیفت {string} را به {word} {string} تا {string} تغییر می دهد',
  (actor: Actor, name: string, shift: string, from: string, to: string) =>
    actor.attemptsTo(
      EditShiftProgram.changingItsFirstDayTo(name, [{ name: shift, from, to }]),
      EnsureTheChangeWasAccepted(),
    ),
);

// Over the API: the page offers no edit of a program that has started.
When(
  '{actor} تلاش می کند برنامه شیفت {string} را ویرایش کند',
  (actor: Actor, name: string) => {
    triedThrough('api');
    return actor.attemptsTo(EditShiftProgram.changingNothingViaApi(name));
  },
);

When(
  '{actor} شیفت های روز {string} را به صورت زیر اصلاح می کند',
  (actor: Actor, date: string, table: DataTable) =>
    actor.attemptsTo(
      CorrectShiftDay.using(date, shiftsFrom(table.hashes())),
      EnsureTheChangeWasAccepted(),
    ),
);

When(
  '{actor} تلاش می کند شیفت های روز {string} را به صورت زیر اصلاح کند',
  (actor: Actor, date: string, table: DataTable) => {
    triedThrough('browser');
    return actor.attemptsTo(
      CorrectShiftDay.using(date, shiftsFrom(table.hashes())),
    );
  },
);

When(
  '{actor} تلاش می کند شیفت های روز {string} را اصلاح کند',
  (actor: Actor, date: string) => {
    triedThrough('api');
    return actor.attemptsTo(CorrectShiftDay.viaApiUsing(date, ROUTINE_SHIFTS));
  },
);

Then('شیفت های روز {string} {string} باشد', (date: string, expected: string) =>
  performAsAnObserverOtherThanTheActor(EnsureShiftsOfDayAre(date, expected)),
);

Then('برنامه شیفت {string} تعریف نشده باشد', (name: string) =>
  performAsAnObserverOtherThanTheActor(EnsureNoProgramIsNamed(name)),
);

Then(
  'به او گفته شود که برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود',
  () => actorInTheSpotlight().attemptsTo(EnsureToldTheProgramStartsTooEarly()),
);

Then(
  'به او گفته شود که شیفت های {string} و {string} روز {int} روی هم افتاده اند',
  (first: string, second: string, day: number) =>
    actorInTheSpotlight().attemptsTo(
      EnsureToldTheShiftsOverlap(first, second, day),
    ),
);

Then('به او گفته شود که برنامه ای که شروع شده قابل ویرایش یا لغو نیست', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheProgramHasStarted()),
);

Then('به او گفته شود که شیفت در جریان تا پایان آن قابل اصلاح نیست', () =>
  actorInTheSpotlight().attemptsTo(EnsureToldTheCurrentShiftStays()),
);
