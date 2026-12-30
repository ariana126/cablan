import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { disabled, form, validate } from '@angular/forms/signals';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HarnessLoader } from '@angular/cdk/testing';
import { TestbedHarnessEnvironment } from '@angular/cdk/testing/testbed';
import { MatDatepickerToggleHarness } from '@angular/material/datepicker/testing';
import { MatDatepickerInput } from '@angular/material/datepicker';
import { By } from '@angular/platform-browser';
import {
  MatTimepickerHarness,
  MatTimepickerToggleHarness,
} from '@angular/material/timepicker/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { provideJalaliDateAdapter } from '../../core/material/jalali-date-adapter';
import { JalaliDatetimeField } from './jalali-datetime-field';

@Component({
  imports: [JalaliDatetimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-jalali-datetime-field
      [field]="testForm.at"
      dateLabel="از تاریخ ثبت"
      timeLabel="از ساعت"
      boundName="آغاز بازه"
    />
  `,
})
class HostComponent {
  readonly model = signal<{ at: Date | null }>({ at: null });
  readonly testForm = form(this.model);
}

/** The two inputs the component renders, in DOM order: the calendar's, then the clock's. */
const inputsOf = (fixture: ComponentFixture<HostComponent>): HTMLInputElement[] =>
  Array.from(fixture.nativeElement.querySelectorAll('input'));

const todayAt = (hours: number, minutes: number): Date => {
  const today = new Date();
  return new Date(today.getFullYear(), today.getMonth(), today.getDate(), hours, minutes, 0, 0);
};

const press = async (
  fixture: ComponentFixture<HostComponent>,
  input: HTMLInputElement,
  key: string,
): Promise<void> => {
  input.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
  await fixture.whenStable();
};

describe('JalaliDatetimeField', () => {
  let fixture: ComponentFixture<HostComponent>;
  let loader: HarnessLoader;

  // jsdom lays nothing out, so it has no `scrollIntoView` — and the clock's panel scrolls its selected
  // slot into view as it opens.
  const originalScrollIntoView = Element.prototype.scrollIntoView;

  afterEach(() => {
    Element.prototype.scrollIntoView = originalScrollIntoView;
  });

  beforeEach(async () => {
    Element.prototype.scrollIntoView = vi.fn();

    await TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [provideJalaliDateAdapter()],
    }).compileComponents();

    fixture = TestBed.createComponent(HostComponent);
    loader = TestbedHarnessEnvironment.documentRootLoader(fixture);
    await fixture.whenStable();
  });

  /** Picks today's cell in the calendar the toggle opens — today, because that is the month the
   * calendar opens on, so no navigation is needed. */
  const pickTodayFromCalendar = async (): Promise<void> => {
    const toggle = await loader.getHarness(MatDatepickerToggleHarness);
    await toggle.openCalendar();
    const calendar = await toggle.getCalendar();
    await calendar!.selectCell({ today: true });
    await fixture.whenStable();
  };

  const isCalendarOpen = async (): Promise<boolean> =>
    (await loader.getHarness(MatDatepickerToggleHarness)).isCalendarOpen();

  it('labels the calendar and the clock separately, so each is addressable by its own label', () => {
    const labels = Array.from(fixture.nativeElement.querySelectorAll('mat-label')).map((label) =>
      (label as HTMLElement).textContent?.trim(),
    );

    expect(labels).toEqual(['از تاریخ ثبت', 'از ساعت']);
  });

  it('offers a calendar toggle and a clock toggle, not a bare text box', () => {
    expect(fixture.nativeElement.querySelector('mat-datepicker-toggle')).not.toBeNull();
    expect(fixture.nativeElement.querySelector('mat-timepicker-toggle')).not.toBeNull();
  });

  it('takes no typing: the date and the time input are both read-only', () => {
    const [dateInput, timeInput] = inputsOf(fixture);

    expect(dateInput.readOnly).toBe(true);
    expect(timeInput.readOnly).toBe(true);
  });

  it('stays an enabled field — read-only, not disabled', () => {
    const [dateInput, timeInput] = inputsOf(fixture);

    expect(dateInput.disabled).toBe(false);
    expect(timeInput.disabled).toBe(false);
  });

  it('sets the date picked from the calendar, at midnight', async () => {
    await pickTodayFromCalendar();

    expect(fixture.componentInstance.model().at).toEqual(todayAt(0, 0));
  });

  it('opens the calendar when the date input itself is clicked', async () => {
    const [dateInput] = inputsOf(fixture);

    dateInput.click();
    await fixture.whenStable();

    expect(await isCalendarOpen()).toBe(true);
  });

  it('opens the calendar from the keyboard on the date input, as the clock does on its own', async () => {
    const [dateInput] = inputsOf(fixture);

    await press(fixture, dateInput, 'ArrowDown');

    expect(await isCalendarOpen()).toBe(true);
  });

  it('opens the clock when the time input itself is clicked', async () => {
    const [, timeInput] = inputsOf(fixture);

    timeInput.click();
    await fixture.whenStable();

    const toggle = await loader.getHarness(MatTimepickerToggleHarness);
    expect(await toggle.isTimepickerOpen()).toBe(true);
  });

  it('lets the clock move the time without disturbing the date the calendar set', async () => {
    await pickTodayFromCalendar();

    const toggle = await loader.getHarness(MatTimepickerToggleHarness);
    await toggle.openTimepicker();
    const timepicker = await loader.getHarness(MatTimepickerHarness);
    const options = await timepicker.getOptions();
    // The clock offers a slot every 15 minutes from midnight, so the 35th is 08:30.
    await options[34].click();
    await fixture.whenStable();

    expect(fixture.componentInstance.model().at).toEqual(todayAt(8, 30));
  });

  it('clears the bound on Delete or Backspace — with no typing, that is the way back to none', async () => {
    const [dateInput, timeInput] = inputsOf(fixture);

    await pickTodayFromCalendar();
    await press(fixture, dateInput, 'Delete');
    expect(fixture.componentInstance.model().at).toBeNull();

    await pickTodayFromCalendar();
    await press(fixture, timeInput, 'Backspace');
    expect(fixture.componentInstance.model().at).toBeNull();
  });

  it('stamps the current instant when «اکنون» is pressed', async () => {
    const before = Date.now();

    const now: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.jalali-datetime-field__now',
    );
    now.click();
    await fixture.whenStable();

    const stamped = fixture.componentInstance.model().at;
    expect(stamped).toBeInstanceOf(Date);
    expect(stamped!.getTime()).toBeGreaterThanOrEqual(before);
    expect(stamped!.getTime()).toBeLessThanOrEqual(Date.now());
  });

  it('names each control after its bound, without repeating a field label', () => {
    const now: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.jalali-datetime-field__now',
    );
    const calendarToggle: HTMLElement = fixture.nativeElement.querySelector(
      'mat-datepicker-toggle button',
    );
    const clockToggle: HTMLElement = fixture.nativeElement.querySelector(
      'mat-timepicker-toggle button',
    );

    // None of the three may contain a field's own label, or a locator asking for that label by text
    // would match the input and a button both — fields are found by label.
    for (const control of [now, calendarToggle, clockToggle]) {
      expect(control.getAttribute('aria-label')).not.toContain('از تاریخ ثبت');
      expect(control.getAttribute('aria-label')).not.toContain('از ساعت');
    }

    expect(calendarToggle.getAttribute('aria-label')).toBe('باز کردن تقویم آغاز بازه');
    expect(clockToggle.getAttribute('aria-label')).toBe('انتخاب ساعت آغاز بازه');
  });

  // The field itself provides the Persian calendar labels (`PersianDatepickerIntl`), not the root:
  // naming the datepicker's token from `app.config.ts` put the whole datepicker in the initial bundle.
  it('labels its open calendar’s controls in Persian, from its own providers', async () => {
    const toggle = await loader.getHarness(MatDatepickerToggleHarness);
    await toggle.openCalendar();
    await fixture.whenStable();

    const previous = document.querySelector('.mat-calendar-previous-button');
    const next = document.querySelector('.mat-calendar-next-button');
    expect(previous?.getAttribute('aria-label')).toBe('ماه قبل');
    expect(next?.getAttribute('aria-label')).toBe('ماه بعد');
  });

  it('names the «اکنون» shortcut after the bound it fills, so a range’s two are distinguishable', () => {
    const now: HTMLButtonElement = fixture.nativeElement.querySelector(
      '.jalali-datetime-field__now',
    );

    expect(now.getAttribute('aria-label')).toBe('اکنون برای آغاز بازه');
  });
});

@Component({
  imports: [JalaliDatetimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-jalali-datetime-field
      [field]="testForm.due"
      dateLabel="اولین موعد"
      boundName="اولین موعد"
      [withTime]="false"
    />
  `,
})
class DateOnlyHostComponent {
  readonly model = signal<{ due: Date | null }>({ due: null });
  readonly testForm = form(this.model);
}

/** A calendar day with no time of day — a PM plan's first due date. */
describe('JalaliDatetimeField without a clock', () => {
  let fixture: ComponentFixture<DateOnlyHostComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [DateOnlyHostComponent],
      providers: [provideJalaliDateAdapter()],
    }).compileComponents();

    fixture = TestBed.createComponent(DateOnlyHostComponent);
    await fixture.whenStable();
  });

  it('renders the calendar alone: no clock, no «اکنون»', () => {
    const root: HTMLElement = fixture.nativeElement;

    expect(root.querySelectorAll('input')).toHaveLength(1);
    expect(root.querySelector('mat-timepicker-toggle')).toBeNull();
    expect(root.querySelector('.jalali-datetime-field__now')).toBeNull();
    expect(root.querySelector('mat-label')?.textContent?.trim()).toBe('اولین موعد');
    expect(root.querySelector('mat-datepicker-toggle button')?.getAttribute('aria-label')).toBe(
      'باز کردن تقویم اولین موعد',
    );
  });

  it('still takes no typing', () => {
    expect(fixture.nativeElement.querySelector('input').readOnly).toBe(true);
  });
});

@Component({
  imports: [JalaliDatetimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-jalali-datetime-field
      [field]="testForm.at"
      dateLabel="از تاریخ"
      boundName="از تاریخ"
      [withTime]="false"
      subscriptSizing="dynamic"
    />
  `,
})
class FilterHostComponent {
  readonly model = signal<{ at: Date | null }>({ at: null });
  readonly testForm = form(this.model);
}

describe('JalaliDatetimeField in a filter row', () => {
  it('reserves no room under the field until there is something to say, like its neighbours', async () => {
    TestBed.configureTestingModule({ providers: [provideJalaliDateAdapter()] });
    const fixture = TestBed.createComponent(FilterHostComponent);
    await fixture.whenStable();

    const subscript = (fixture.nativeElement as HTMLElement).querySelector(
      '.mat-mdc-form-field-subscript-wrapper',
    );
    expect(subscript?.classList.contains('mat-mdc-form-field-subscript-dynamic-size')).toBe(true);
  });
});

@Component({
  imports: [JalaliDatetimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-jalali-datetime-field
      [field]="testForm.at"
      dateLabel="تاریخ تأیید"
      boundName="تاریخ تأیید"
      [withTime]="false"
      [notBefore]="earliest"
      [notAfter]="latest"
    />
  `,
})
class BoundedHostComponent {
  readonly earliest = new Date(2026, 11, 1);
  readonly latest = new Date(2026, 11, 7);
  readonly model = signal<{ at: Date | null }>({ at: null });
  readonly testForm = form(this.model);
}

describe('JalaliDatetimeField between two days', () => {
  it('opens only the days from its earliest to its latest, both included', async () => {
    await TestBed.configureTestingModule({
      imports: [BoundedHostComponent],
      providers: [provideJalaliDateAdapter()],
    }).compileComponents();
    const fixture = TestBed.createComponent(BoundedHostComponent);
    await fixture.whenStable();

    const datepickerInput = fixture.debugElement
      .query(By.directive(MatDatepickerInput))
      .injector.get(MatDatepickerInput<Date>);
    const opens = (day: Date) => datepickerInput.dateFilter?.(day) ?? true;

    expect(opens(new Date(2026, 10, 30))).toBe(false);
    expect(opens(new Date(2026, 11, 1))).toBe(true);
    expect(opens(new Date(2026, 11, 7))).toBe(true);
    expect(opens(new Date(2026, 11, 8))).toBe(false);
  });
});

@Component({
  imports: [JalaliDatetimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-jalali-datetime-field
      [field]="testForm.at"
      dateLabel="تاریخ تحویل"
      boundName="تاریخ تحویل"
      [withTime]="false"
      [notBefore]="earliest"
    />
  `,
})
class ClosedDayHostComponent {
  readonly earliest = new Date(2026, 11, 1);
  readonly unknown = signal(false);
  readonly model = signal<{ at: Date | null }>({ at: new Date(2026, 10, 30) });
  readonly testForm = form(this.model, (path) => {
    disabled(path.at, () => this.unknown());
    validate(path.at, () => ({ kind: 'min', message: 'تاریخ تحویل زود است.' }));
  });
}

describe('JalaliDatetimeField holding a day its calendar closes', () => {
  async function render() {
    TestBed.configureTestingModule({ providers: [provideJalaliDateAdapter()] });
    const fixture = TestBed.createComponent(ClosedDayHostComponent);
    await fixture.whenStable();
    return fixture;
  }

  it('says why in the schema’s words, not with the datepicker’s wordless error', async () => {
    const fixture = await render();

    fixture.componentInstance.testForm.at().markAsTouched();
    await fixture.whenStable();

    const errors: HTMLElement[] = Array.from(fixture.nativeElement.querySelectorAll('mat-error'));
    expect(errors.map((error) => error.textContent?.trim())).toEqual(['تاریخ تحویل زود است.']);
  });

  it('does not hold the form back once disabled', async () => {
    const fixture = await render();

    fixture.componentInstance.unknown.set(true);
    await fixture.whenStable();

    expect(fixture.componentInstance.testForm().invalid()).toBe(false);
  });
});

@Component({
  imports: [JalaliDatetimeField],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-jalali-datetime-field
      [field]="testForm.at"
      dateLabel="شروع"
      timeLabel="ساعت آغاز"
      boundName="آغاز برنامه"
      [withNow]="false"
    />
  `,
})
class FutureHostComponent {
  readonly testForm = form(signal<{ at: Date | null }>({ at: null }));
}

describe('JalaliDatetimeField for a time that must be ahead', () => {
  it('keeps the clock and leaves «اکنون» out', async () => {
    TestBed.configureTestingModule({ providers: [provideJalaliDateAdapter()] });
    const fixture = TestBed.createComponent(FutureHostComponent);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;

    expect(root.querySelectorAll('input')).toHaveLength(2);
    expect(root.textContent).not.toContain('اکنون');
  });
});
