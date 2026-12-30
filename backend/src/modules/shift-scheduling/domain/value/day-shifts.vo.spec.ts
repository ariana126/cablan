import {
  correctedShifts,
  cycleDays,
  ShiftRow,
} from '../../application/support/shift-program.fixtures';
import { ShiftOutsideDay } from '../exceptions/shift-outside-day.exception';
import { ShiftsOverlap } from '../exceptions/shifts-overlap.exception';
import { DayShifts } from './day-shifts.vo';
import { WallClockTime } from './wall-clock-time.vo';

const firstDay = (dayStart: string, rows: readonly ShiftRow[]): DayShifts =>
  cycleDays(dayStart, [rows])[0];

const refusalOf = (act: () => unknown): unknown => {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
};

describe('DayShifts', () => {
  it('a shift that crosses midnight belongs to the day it starts in', () => {
    const sut = firstDay('06:00', [['شب', '18:00', '06:00']]);

    expect(sut.toSnapshot()).toEqual([
      { name: 'شب', from: '18:00', to: '06:00' },
    ]);
  });

  it('shifts are ordered from the start of the day, not from midnight', () => {
    const sut = firstDay('18:00', [
      ['صبح', '06:00', '18:00'],
      ['شب', '18:00', '06:00'],
    ]);

    expect(sut.toSnapshot().map(({ name }) => name)).toEqual(['شب', 'صبح']);
  });

  it('a shift may fill the whole day', () => {
    const sut = firstDay('06:00', [['صبح', '06:00', '06:00']]);

    expect(sut.readUntil(WallClockTime.fromString('06:00'))).toEqual([
      { name: 'صبح', from: '06:00', to: '06:00' },
    ]);
  });

  it.each<ShiftRow>([
    ['شب', '02:00', '08:00'],
    ['شب', '18:00', '06:01'],
    ['شب', '14:00', '14:00'],
  ])('%s %s–%s does not fit in a day from 06:00', (...row) => {
    const refusal = refusalOf(() => firstDay('06:00', [row]));

    expect(refusal).toBeInstanceOf(ShiftOutsideDay);
    expect(refusal).toMatchObject({ where: { dayIndex: 1 }, shift: 'شب' });
  });

  it('overlapping shifts are refused, naming the day and both shifts', () => {
    const refusal = refusalOf(() =>
      firstDay('06:00', [
        ['عصر', '12:00', '22:00'],
        ['صبح', '06:00', '14:00'],
      ]),
    );

    expect(refusal).toBeInstanceOf(ShiftsOverlap);
    expect(refusal).toMatchObject({
      where: { dayIndex: 1 },
      first: 'صبح',
      second: 'عصر',
    });
  });

  it('an overlap in a correction names its date', () => {
    const refusal = refusalOf(() =>
      correctedShifts('1405/10/16', '06:00', [
        ['صبح', '06:00', '14:00'],
        ['شب', '13:59', '06:00'],
      ]),
    );

    expect(refusal).toBeInstanceOf(ShiftsOverlap);
    expect(refusal).toMatchObject({ where: { date: '1405/10/16' } });
  });

  it('gaps read as closed, up to the end of the day', () => {
    const sut = firstDay('06:00', [
      ['صبح', '07:00', '12:00'],
      ['عصر', '14:00', '20:00'],
    ]);

    expect(sut.readUntil(WallClockTime.fromString('18:00'))).toEqual([
      { name: 'تعطیل', from: '06:00', to: '07:00' },
      { name: 'صبح', from: '07:00', to: '12:00' },
      { name: 'تعطیل', from: '12:00', to: '14:00' },
      { name: 'عصر', from: '14:00', to: '18:00' },
    ]);
  });
});
