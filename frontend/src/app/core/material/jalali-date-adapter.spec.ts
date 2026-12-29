import { TestBed } from '@angular/core/testing';
import { DateAdapter, MAT_DATE_FORMATS, MatDateFormats } from '@angular/material/core';
import { describe, expect, it } from 'vitest';
import { provideJalaliDateAdapter } from './jalali-date-adapter';

const morning = new Date(2026, 11, 29, 8, 30); // 29 December 2026, 08:30 local
const evening = new Date(2026, 11, 29, 20, 5);

// The formats come from the injector, as the pickers get them: a literal here would stay green if
// the app stopped registering its own.
function createSut(): { sut: DateAdapter<Date>; formats: MatDateFormats } {
  TestBed.configureTestingModule({ providers: provideJalaliDateAdapter() });
  return { sut: TestBed.inject(DateAdapter<Date>), formats: TestBed.inject(MAT_DATE_FORMATS) };
}

describe('the Jalali date adapter', () => {
  it('writes a date in the Jalali calendar', () => {
    const { sut, formats } = createSut();

    expect(sut.format(morning, formats.display.dateInput)).toBe('1405/10/08');
  });

  it('writes a time on a 24-hour clock, in the field and in the list of times', () => {
    const { sut, formats } = createSut();

    expect(sut.format(evening, formats.display.timeInput)).toBe('20:05');
    expect(sut.format(morning, formats.display.timeInput)).toBe('08:30');
    expect(sut.format(evening, formats.display.timeOptionLabel)).toBe('20:05');
    expect(sut.format(morning, formats.display.timeOptionLabel)).toBe('08:30');
  });

  it('reads a Jalali date back', () => {
    const { sut, formats } = createSut();

    const read = sut.parse('1405/10/08', formats.parse.dateInput) as Date;

    expect([read.getFullYear(), read.getMonth(), read.getDate()]).toEqual([2026, 11, 29]);
  });

  it('reads a 24-hour time back', () => {
    const { sut, formats } = createSut();

    const read = sut.parseTime('20:05', formats.parse.timeInput) as Date;

    expect([read.getHours(), read.getMinutes()]).toEqual([20, 5]);
  });

  it('names the Jalali months in Persian', () => {
    const { sut } = createSut();

    expect(sut.getMonthNames('long')[9]).toBe('دی');
  });
});
