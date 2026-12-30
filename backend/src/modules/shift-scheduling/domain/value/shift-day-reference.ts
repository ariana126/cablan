/**
 * The day a refusal names: a program's cycle day, counted from 1, or the
 * Jalali date (`1405/10/16`) of a corrected day.
 */
export type ShiftDayReference =
  | { readonly dayIndex: number }
  | { readonly date: string };

export function describeDay(where: ShiftDayReference): string {
  return 'date' in where ? where.date : `cycle day ${where.dayIndex}`;
}
