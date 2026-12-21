import { describe, expect, it } from 'vitest';

import { NO_TIME, NO_VISIT, qcLastExecution, qcLastVisit, qcTime, qcTimeAgo } from './qc-time';

describe('qcTime', () => {
  it('shows an instant on Tehran’s clock, in Jalali with Persian digits', () => {
    expect(qcTime('2026-09-23T06:30:00.000Z')).toBe('۱۴۰۵/۰۷/۰۱ ۱۰:۰۰');
  });

  it('shows a missing or unreadable instant as a dash', () => {
    expect(qcTime(null)).toBe(NO_TIME);
    expect(qcTime('')).toBe(NO_TIME);
  });
});

describe('qcLastExecution', () => {
  it('shows the last execution on Tehran’s clock', () => {
    expect(qcLastExecution('2026-09-23T06:30:00.000Z')).toBe('۱۴۰۵/۰۷/۰۱ ۱۰:۰۰');
  });

  it('says «بدون سابقه» for an activity never recorded', () => {
    expect(qcLastExecution(null)).toBe('بدون سابقه');
  });
});

/** 1405/07/01 08:00 on Tehran's clock. */
const AT = Date.parse('2026-09-23T04:30:00Z');
const MIN = 60_000;
const H = 60 * MIN;
const DAY = 24 * H;
const later = (ms: number) => AT + ms;
const iso = (ms: number) => new Date(ms).toISOString();

describe('qcTimeAgo', () => {
  it('says «همین الان» under a minute', () => {
    expect(qcTimeAgo(iso(AT), later(59_000))).toBe('همین الان');
  });

  it('says «همین الان» for a time ahead of the clock', () => {
    expect(qcTimeAgo(iso(AT), later(-5_000))).toBe('همین الان');
  });

  it('counts whole minutes under an hour', () => {
    expect(qcTimeAgo(iso(AT), later(25 * MIN + 59_000))).toBe('۲۵ دقیقه پیش');
  });

  it('starts minutes at one minute', () => {
    expect(qcTimeAgo(iso(AT), later(60_000))).toBe('۱ دقیقه پیش');
  });

  it('counts whole hours under a day', () => {
    expect(qcTimeAgo(iso(AT), later(2 * H + 50 * MIN))).toBe('۲ ساعت پیش');
  });

  it('starts hours at one hour', () => {
    expect(qcTimeAgo(iso(AT), later(60 * MIN))).toBe('۱ ساعت پیش');
  });

  it('counts whole days from a day on', () => {
    expect(qcTimeAgo(iso(AT), later(3 * DAY + 4 * H + 30 * MIN))).toBe('۳ روز پیش');
  });

  it('starts days at 24 hours', () => {
    expect(qcTimeAgo(iso(AT), later(24 * H))).toBe('۱ روز پیش');
  });

  it('says «بدون سابقه» for no record', () => {
    expect(qcTimeAgo(null, AT)).toBe('بدون سابقه');
  });

  it('says «—» for unreadable text', () => {
    expect(qcTimeAgo('nope', AT)).toBe(NO_TIME);
  });
});

describe('qcLastVisit', () => {
  it('takes the latest record as the last visit', () => {
    expect(qcLastVisit([iso(AT), null, iso(later(2 * H))], later(4 * H + 30 * MIN))).toBe(
      '۲ ساعت پیش',
    );
  });

  it('says «بدون بازدید» when nothing was recorded', () => {
    expect(qcLastVisit([null, null], AT)).toBe('بدون بازدید');
    expect(qcLastVisit([], AT)).toBe(NO_VISIT);
  });
});
