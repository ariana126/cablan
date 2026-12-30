import { Identity } from '@framework/domain';

import {
  correctedShifts,
  dey,
  ShiftRow,
} from '../application/support/shift-program.fixtures';
import { ShiftDayCorrected } from './events/shift-day-corrected.event';
import { ShiftOutsideDay } from './exceptions/shift-outside-day.exception';
import { ShiftDayCorrection } from './shift-day-correction.aggregate';
import { ShiftName } from './value/shift-name.vo';
import { ShiftReading } from './value/shift-reading';

const DATE = '1405/10/16';
const BEFORE: readonly ShiftReading[] = [
  { name: ShiftName.of('صبح'), from: '06:00', to: '18:00' },
  { name: ShiftName.of('شب'), from: '18:00', to: '06:00' },
];
const BEFORE_SNAPSHOT = [
  { name: 'صبح', from: '06:00', to: '18:00' },
  { name: 'شب', from: '18:00', to: '06:00' },
];

const correct = (
  rows: readonly ShiftRow[],
  dayEndsAt = dey(17, '06:00'),
): ShiftDayCorrection =>
  ShiftDayCorrection.correct({
    id: Identity.new(),
    dayStartsAt: dey(16, '06:00'),
    dayEndsAt,
    date: DATE,
    shifts: correctedShifts(DATE, '06:00', rows),
    before: BEFORE,
  });

describe('ShiftDayCorrection', () => {
  it('correcting records how the day read before and reads now', () => {
    const sut = correct([['صبح', '06:00', '12:00']]);

    expect(sut.releaseEvents()).toEqual([
      new ShiftDayCorrected(sut.id.asString(), DATE, BEFORE_SNAPSHOT, [
        { name: 'صبح', from: '06:00', to: '12:00' },
        { name: 'تعطیل', from: '12:00', to: '06:00' },
      ]),
    ]);
  });

  it('a second correction replaces the shifts and the end of the day', () => {
    const sut = correct([['صبح', '06:00', '12:00']]);
    sut.releaseEvents();

    sut.replace({
      dayEndsAt: dey(16, '18:00'),
      shifts: correctedShifts(DATE, '06:00', [['عصر', '06:00', '18:00']]),
      before: BEFORE,
    });

    expect(sut.dayEndsAt()).toEqual(dey(16, '18:00'));
    expect(sut.releaseEvents()).toEqual([
      new ShiftDayCorrected(sut.id.asString(), DATE, BEFORE_SNAPSHOT, [
        { name: 'عصر', from: '06:00', to: '18:00' },
      ]),
    ]);
  });

  it('replacing the shifts with the same ones records nothing', () => {
    const sut = correct([['صبح', '06:00', '12:00']]);
    sut.releaseEvents();

    sut.replace({
      dayEndsAt: dey(17, '06:00'),
      shifts: correctedShifts(DATE, '06:00', [['صبح', '06:00', '12:00']]),
      before: BEFORE,
    });

    expect(sut.releaseEvents()).toEqual([]);
  });

  it('a shift past the end of a cut day is refused', () => {
    let refusal: unknown;
    try {
      correct(
        [
          ['صبح', '06:00', '12:00'],
          ['عصر', '12:00', '18:01'],
        ],
        dey(16, '18:00'),
      );
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toBeInstanceOf(ShiftOutsideDay);
    expect(refusal).toMatchObject({ where: { date: DATE }, shift: 'عصر' });
  });

  it('a replacement past the end of a cut day is refused, changing nothing', () => {
    const sut = correct([['صبح', '06:00', '12:00']], dey(16, '18:00'));
    sut.releaseEvents();

    expect(() =>
      sut.replace({
        dayEndsAt: dey(16, '18:00'),
        shifts: correctedShifts(DATE, '06:00', [['شب', '18:00', '06:00']]),
        before: BEFORE,
      }),
    ).toThrow(ShiftOutsideDay);

    expect(sut.shifts().toSnapshot()).toEqual([
      { name: 'صبح', from: '06:00', to: '12:00' },
    ]);
    expect(sut.releaseEvents()).toEqual([]);
  });

  it.each([
    ['empty', dey(16, '06:00')],
    ['longer than one day', dey(17, '06:01')],
  ])('a corrected day is never %s', (_, dayEndsAt) => {
    expect(() => correct([], dayEndsAt)).toThrow('one day');
  });

  it('a stored correction comes back as it was, recording nothing', () => {
    const stored = correct([['صبح', '06:00', '12:00']]);

    const sut = ShiftDayCorrection.fromPersistence({
      id: stored.id,
      dayStartsAt: stored.dayStartsAt(),
      dayEndsAt: stored.dayEndsAt(),
      date: stored.date(),
      shifts: stored.shifts(),
    });

    expect(sut.shifts().toSnapshot()).toEqual(stored.shifts().toSnapshot());
    expect(sut.releaseEvents()).toEqual([]);
  });
});
