import { d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import { contain, Ensure, equals, not } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { jalaliDateToIsoDate } from '../common/jalali-datetime';
import { readAsTheSystemAdmin } from '../common/observer';
import { EndOfShift, ProgramKind, Shift } from './shift-program-details';

/**
 * The read side of the shift API: the programs, and the calendar they produce. The system works out
 * every day and every shift's end, so nothing here does date arithmetic of its own.
 */

interface ShiftProgramReadModel {
  id: string;
  name: string;
  kind: ProgramKind;
  startsAt: string;
  cycleDays: number;
  status: 'not_started' | 'running' | 'ended';
  days: { shifts: Shift[] }[];
}

interface ShiftDayReadModel {
  /** Jalali, `1405/10/16`. */
  date: string;
  endsAt: string;
  /** In order, with no hole: what no shift covers is a «تعطیل» of its own. */
  segments: (Shift & { endsAt: string })[];
}

const daysOn = (date: string): string => {
  const isoDate = jalaliDateToIsoDate(date);
  return `shift-calendar/days?from=${isoDate}&to=${isoDate}`;
};

/** The program named `name`, read behind the scenes: the actor may not be allowed to. */
export const theProgramNamed = async (
  name: string,
): Promise<ShiftProgramReadModel> => {
  const programs =
    await readAsTheSystemAdmin<ShiftProgramReadModel[]>('shift-programs');
  const program = programs.find((candidate) => candidate.name === name);
  if (!program) {
    throw new Error(`No shift program named "${name}" is defined.`);
  }
  return program;
};

/**
 * The instant «پایان شیفت شب "1405/10/13"» names, read behind the scenes. A day with no shift of
 * that name gives its own end: the audit rule names the night of a Friday, which is closed.
 */
export const endOfShift = async ({
  shift,
  day,
}: EndOfShift): Promise<string> => {
  const days = await readAsTheSystemAdmin<ShiftDayReadModel[]>(daysOn(day));
  const lastDay = days[days.length - 1];
  if (!lastDay) {
    throw new Error(`No shift program covers ${day}.`);
  }
  const segment = days
    .flatMap(({ segments }) => segments)
    .find(({ name }) => name === shift);
  return (segment ?? lastDay).endsAt;
};

/** The shifts in the calendar's last answer, as the Gherkin writes a day:
 * «صبح 06:00 تا 14:00، تعطیل 14:00 تا 06:00». */
const TheShiftsRead = (): QuestionAdapter<string> =>
  Question.about('the shifts of the day', async (actor) =>
    (await actor.answer(LastResponse.body<ShiftDayReadModel[]>()))
      .flatMap(({ segments }) => segments)
      .map(({ name, from, to }) => `${name} ${from} تا ${to}`)
      .join('، '),
  );

/** «شیفت های روز "…" "…" باشد» — by an observer, so that the actor's own answer stays theirs. */
export const EnsureShiftsOfDayAre = (date: string, expected: string): Task =>
  Task.where(
    d`#actor ensures the shifts of ${date} are ${expected}`,
    Send.a(GetRequest.to(daysOn(date))),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(TheShiftsRead(), equals(expected)),
  );

/** «برنامه شیفت "…" تعریف نشده باشد» — by an observer too. */
export const EnsureNoProgramIsNamed = (name: string): Task =>
  Task.where(
    d`#actor ensures no shift program is named ${name}`,
    Send.a(GetRequest.to('shift-programs')),
    Ensure.that(LastResponse.status(), equals(200)),
    Ensure.that(
      Question.about('the names of the shift programs', async (actor) =>
        (await actor.answer(LastResponse.body<ShiftProgramReadModel[]>())).map(
          (program) => program.name,
        ),
      ),
      not(contain(name)),
    ),
  );
