import { Identity } from '@framework/domain';

import {
  cycleDays,
  dey,
  weeklyProgram,
  WORKDAY,
} from '../application/support/shift-program.fixtures';
import { ShiftProgramCancelled } from './events/shift-program-cancelled.event';
import { ShiftProgramDefined } from './events/shift-program-defined.event';
import { ShiftProgramEdited } from './events/shift-program-edited.event';
import { ShiftProgramAlreadyStarted } from './exceptions/shift-program-already-started.exception';
import { ShiftProgram, ShiftProgramDetails } from './shift-program.aggregate';

const START = dey(14, '06:00');
const BEFORE_START = dey(13, '10:00');

const details = (
  overrides: Partial<ShiftProgramDetails> = {},
): ShiftProgramDetails => ({
  name: 'برنامه تعمیرات سالانه',
  kind: 'one_time',
  startsAt: START,
  cycleDays: 2,
  days: cycleDays('06:00', [[['صبح', '06:00', '14:00']], []]),
  ...overrides,
});

const define = (overrides: Partial<ShiftProgramDetails> = {}): ShiftProgram =>
  ShiftProgram.define({ id: Identity.new(), ...details(overrides) });

const defined = (): ShiftProgram => {
  const sut = define();
  sut.releaseEvents();
  return sut;
};

describe('ShiftProgram', () => {
  it('defining records the whole program', () => {
    const sut = define({ name: ' برنامه ۲ ' });

    expect(sut.releaseEvents()).toEqual([
      new ShiftProgramDefined(sut.id.asString(), {
        name: 'برنامه 2',
        kind: 'one_time',
        startsAt: START,
        cycleDays: 2,
        days: [[{ name: 'صبح', from: '06:00', to: '14:00' }], []],
      }),
    ]);
  });

  it.each<[string, Partial<ShiftProgramDetails>]>([
    ['a blank name', { name: '  ' }],
    ['a name over 100 characters', { name: 'ا'.repeat(101) }],
    ['no cycle day', { cycleDays: 0, days: [] }],
    [
      'more than 366 cycle days',
      {
        cycleDays: 367,
        days: cycleDays(
          '06:00',
          Array.from({ length: 367 }, () => []),
        ),
      },
    ],
    ['fewer days than its cycle', { cycleDays: 3 }],
    ['days that begin at another time than it', { startsAt: dey(14, '18:00') }],
    ['a start within a minute', { startsAt: new Date(START.getTime() + 1000) }],
  ])('a program with %s is invalid', (_, overrides) => {
    expect(() => define(overrides)).toThrow();
  });

  it('editing records only the fields that changed', () => {
    const sut = defined();

    sut.edit(
      details({ days: cycleDays('06:00', [[['صبح', '06:00', '10:00']], []]) }),
      BEFORE_START,
    );

    expect(sut.releaseEvents()).toEqual([
      new ShiftProgramEdited(sut.id.asString(), 'برنامه تعمیرات سالانه', [
        {
          field: 'days',
          previousValue: [[{ name: 'صبح', from: '06:00', to: '14:00' }], []],
          newValue: [[{ name: 'صبح', from: '06:00', to: '10:00' }], []],
        },
      ]),
    ]);
  });

  it('every field can change', () => {
    const sut = defined();

    sut.edit(
      {
        name: 'برنامه نوروز',
        kind: 'repeating',
        startsAt: dey(15, '18:00'),
        cycleDays: 1,
        days: cycleDays('18:00', [WORKDAY]),
      },
      BEFORE_START,
    );

    expect(sut.toSnapshot()).toEqual({
      name: 'برنامه نوروز',
      kind: 'repeating',
      startsAt: dey(15, '18:00'),
      cycleDays: 1,
      days: [
        [
          { name: 'شب', from: '18:00', to: '06:00' },
          { name: 'صبح', from: '06:00', to: '18:00' },
        ],
      ],
    });
    const [event] = sut.releaseEvents() as ShiftProgramEdited[];
    expect(event.name).toBe('برنامه نوروز');
    expect(event.changes.map(({ field }) => field)).toEqual([
      'name',
      'kind',
      'startsAt',
      'cycleDays',
      'days',
    ]);
  });

  it('an edit that changes nothing records nothing', () => {
    const sut = defined();

    sut.edit(details(), BEFORE_START);

    expect(sut.releaseEvents()).toEqual([]);
  });

  it('an invalid edit leaves the program as it was', () => {
    const sut = defined();

    expect(() =>
      sut.edit(details({ name: 'نام تازه', cycleDays: 5 }), BEFORE_START),
    ).toThrow();

    expect(sut.toSnapshot().name).toBe('برنامه تعمیرات سالانه');
  });

  it('cancelling records the program as it stood', () => {
    const sut = defined();

    sut.cancel(BEFORE_START);

    expect(sut.releaseEvents()).toEqual([
      new ShiftProgramCancelled(sut.id.asString(), sut.toSnapshot()),
    ]);
  });

  it.each([START, dey(20, '10:00')])(
    'a program that has started by %p is neither edited nor cancelled',
    (now) => {
      const sut = defined();

      expect(() => sut.edit(details({ name: 'دیگر' }), now)).toThrow(
        ShiftProgramAlreadyStarted,
      );
      expect(() => sut.cancel(now)).toThrow(ShiftProgramAlreadyStarted);
      expect(sut.releaseEvents()).toEqual([]);
    },
  );

  it('a stored program comes back as it was, recording nothing', () => {
    const stored = weeklyProgram();

    const sut = ShiftProgram.fromPersistence({
      id: stored.id,
      ...stored.details(),
    });

    expect(sut.toSnapshot()).toEqual(stored.toSnapshot());
    expect(sut.releaseEvents()).toEqual([]);
  });
});
