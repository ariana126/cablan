import { HttpErrorResponse } from '@angular/common/http';
import { describe, expect, it } from 'vitest';

import {
  mapCancelShiftProgramError,
  mapCorrectShiftDayError,
  mapShiftProgramError,
} from './server-errors';

const refusal = (status: number, type?: string, members: object = {}): HttpErrorResponse =>
  new HttpErrorResponse({
    status,
    error: type ? { type: `https://my-api-doc.dev/problems/${type}`, ...members } : null,
  });

const DENIED = 'شما اجازهٔ انجام این عملیات را ندارید.';
const UNEXPECTED = 'خطایی غیرمنتظره رخ داد. دوباره تلاش کنید.';
const UNREACHABLE = 'خطایی در برقراری ارتباط با سرور رخ داد. دوباره تلاش کنید.';

describe('mapShiftProgramError', () => {
  it.each([
    [
      409,
      'shift-program-starts-too-early',
      {},
      'برنامه جدید نمی تواند پیش از پایان شیفت در جریان شروع شود.',
    ],
    [
      400,
      'shifts-overlap',
      { dayIndex: 1, first: 'صبح', second: 'عصر' },
      'شیفت های «صبح» و «عصر» روز ۱ روی هم افتاده اند.',
    ],
    [400, 'shift-outside-day', { dayIndex: 1, shift: 'شب' }, 'شیفت «شب» از پایان روز می گذرد.'],
    [
      409,
      'shift-program-already-started',
      { programId: 'p1' },
      'برنامه ای که شروع شده قابل ویرایش یا لغو نیست.',
    ],
    [404, 'entity-not-found', {}, 'این برنامه شیفت دیگر وجود ندارد. صفحه را تازه‌سازی کنید.'],
    [400, 'validation-error', { errors: [{ field: 'days' }] }, UNEXPECTED],
    [409, 'something-new', {}, UNEXPECTED],
  ])('answers a %i %s in the page’s own words', (status, type, members, message) => {
    expect(mapShiftProgramError(refusal(status, type, members))).toBe(message);
  });

  it('knows a 403 by its status, and a dropped connection', () => {
    expect(mapShiftProgramError(refusal(403))).toBe(DENIED);
    expect(mapShiftProgramError(refusal(0))).toBe(UNREACHABLE);
  });
});

describe('mapCorrectShiftDayError', () => {
  it.each([
    [
      400,
      'shifts-overlap',
      { date: '1405/10/16', first: 'صبح', second: 'عصر' },
      'شیفت های «صبح» و «عصر» روز ۱۴۰۵/۱۰/۱۶ روی هم افتاده اند.',
    ],
    [
      400,
      'shift-outside-day',
      { date: '1405/10/16', shift: 'شب' },
      'شیفت «شب» از پایان روز می گذرد.',
    ],
    [409, 'current-shift-cannot-be-corrected', {}, 'شیفت در جریان تا پایان آن قابل اصلاح نیست.'],
    [
      404,
      'shift-day-not-found',
      { date: '1405/10/16' },
      'این روز دیگر در برنامه شیفت نیست. صفحه را تازه‌سازی کنید.',
    ],
  ])('answers a %i %s in the page’s own words', (status, type, members, message) => {
    expect(mapCorrectShiftDayError(refusal(status, type, members))).toBe(message);
  });

  it('knows a 403 by its status', () => {
    expect(mapCorrectShiftDayError(refusal(403))).toBe(DENIED);
  });
});

describe('mapCancelShiftProgramError', () => {
  it.each([
    [409, 'shift-program-already-started', 'برنامه ای که شروع شده قابل ویرایش یا لغو نیست.'],
    [404, 'entity-not-found', 'این برنامه شیفت پیش‌تر لغو شده است. صفحه را تازه‌سازی کنید.'],
    [500, 'internal', 'لغو برنامه شیفت ممکن نشد. دوباره تلاش کنید.'],
  ])('answers a %i %s in the page’s own words', (status, type, message) => {
    expect(mapCancelShiftProgramError(refusal(status, type))).toBe(message);
  });

  it('knows a 403 by its status', () => {
    expect(mapCancelShiftProgramError(refusal(403))).toBe(DENIED);
  });
});
