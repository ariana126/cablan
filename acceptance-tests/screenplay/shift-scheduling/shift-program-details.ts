/** One shift as the Gherkin and the API both write it: its Persian name and Tehran clock times. */
export interface Shift {
  name: string;
  from: string;
  to: string;
}

/** The end of the shift named `shift` that belongs to the shift day `day` (Jalali). */
export interface EndOfShift {
  shift: string;
  day: string;
}

export type ProgramKind = 'one_time' | 'repeating';

export interface ShiftProgramSpec {
  name: string;
  kind: ProgramKind;
  cycleDays: number;
  /** A shift's end, or an instant where no program exists yet to have shifts. */
  start: EndOfShift | Date;
  /** The shifts of each day of the cycle, `cycleDays` long; an empty day is closed. */
  days: Shift[][];
}

type Row = Record<string, string>;

/** The «شیفت | از | تا» columns of a table. */
export const shiftsFrom = (rows: readonly Row[]): Shift[] =>
  rows.map((row) => ({ name: row['شیفت'], from: row['از'], to: row['تا'] }));

/** «1» or «1 تا 5» in a «روز دوره» cell. */
const daysNamed = (cell: string): { first: number; last: number } => {
  const match = /^(\d+)(?: تا (\d+))?$/.exec(cell.trim());
  if (!match) {
    throw new Error(
      `"${cell}" names no day of a cycle (expected «1» or «1 تا 5»).`,
    );
  }
  return { first: Number(match[1]), last: Number(match[2] ?? match[1]) };
};

/** A «روز دوره | شیفت | از | تا» table as the shifts of every day of a cycle of `cycleDays`. */
export const cycleFrom = (
  rows: readonly Row[],
  cycleDays: number,
): Shift[][] => {
  const days: Shift[][] = Array.from({ length: cycleDays }, () => []);
  const shifts = shiftsFrom(rows);
  rows.forEach((row, index) => {
    const { first, last } = daysNamed(row['روز دوره']);
    if (first < 1 || last > cycleDays) {
      throw new Error(
        `"${row['روز دوره']}" is outside a cycle of ${cycleDays} days.`,
      );
    }
    for (let day = first; day <= last; day += 1) {
      days[day - 1].push(shifts[index]);
    }
  });
  return days;
};

/** A cycle of `cycleDays` whose first day has `shifts` and whose others are closed. */
export const cycleOpenOnItsFirstDay = (
  shifts: Shift[],
  cycleDays: number,
): Shift[][] =>
  Array.from({ length: cycleDays }, (_, index) => (index === 0 ? shifts : []));

/** The shifts of a day a step changes without saying to what. */
export const ROUTINE_SHIFTS: Shift[] = [
  { name: 'صبح', from: '06:00', to: '14:00' },
];
