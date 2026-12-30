import {
  AppCurrentShift,
  AppShiftDay,
  AppShiftProgram,
  AppShiftSegment,
} from '../../../core/shift-scheduling/shift-scheduling-gateway';

/** A Tehran clock time on a January 2027 date (1405/10/12 is 2027-01-02) as an ISO instant. */
export const tehran = (date: number, time: string): string =>
  new Date(`2027-01-${String(date).padStart(2, '0')}T${time}:00.000+03:30`).toISOString();

export const segment = (
  name: string,
  [fromDate, from]: readonly [number, string],
  [toDate, to]: readonly [number, string],
  closedGap = false,
): AppShiftSegment => ({
  name,
  from,
  to,
  startsAt: tehran(fromDate, from),
  endsAt: tehran(toDate, to),
  closedGap,
});

export const dayOf = (
  date: string,
  segments: readonly AppShiftSegment[],
  corrected = false,
): AppShiftDay => ({
  date,
  startsAt: segments[0].startsAt,
  endsAt: segments[segments.length - 1].endsAt,
  programName: 'برنامه هفتگی',
  corrected,
  segments,
});

/** Morning and night: the weekly program's first five days. `date` is the January date. */
export const workday = (jalali: string, date: number): AppShiftDay =>
  dayOf(jalali, [
    segment('صبح', [date, '06:00'], [date, '18:00']),
    segment('شب', [date, '18:00'], [date + 1, '06:00']),
  ]);

const FULL_DAY = {
  shifts: [
    { name: 'صبح', from: '06:00', to: '18:00' },
    { name: 'شب', from: '18:00', to: '06:00' },
  ],
};

export const WEEKLY: AppShiftProgram = {
  id: 'weekly',
  name: 'برنامه هفتگی',
  kind: 'repeating',
  startsAt: tehran(2, '06:00'),
  cycleDays: 7,
  status: 'running',
  days: [...Array.from({ length: 6 }, () => FULL_DAY), { shifts: [] }],
};

/** One-time, two days from 1405/10/18 06:00, not started. */
export const REPAIRS: AppShiftProgram = {
  id: 'repairs',
  name: 'برنامه تعمیرات سالانه',
  kind: 'one_time',
  startsAt: tehran(8, '06:00'),
  cycleDays: 2,
  status: 'not_started',
  days: [
    {
      shifts: [
        { name: 'صبح', from: '06:00', to: '14:00' },
        { name: 'شیفت اضافه کاری', from: '14:00', to: '20:00' },
      ],
    },
    { shifts: [] },
  ],
};

/** 1405/10/16's night shift, running. */
export const CURRENT: AppCurrentShift = {
  date: '1405/10/16',
  name: 'شب',
  from: '18:00',
  to: '06:00',
  startsAt: tehran(6, '18:00'),
  endsAt: tehran(7, '06:00'),
};
