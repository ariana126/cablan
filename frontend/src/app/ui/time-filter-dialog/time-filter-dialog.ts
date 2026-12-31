import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, required, submit, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatChipListbox, MatChipOption } from '@angular/material/chips';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
  MatDialogState,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { differenceInCalendarDays } from 'date-fns';
import { Observable } from 'rxjs';

import { fromJalaliDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import {
  DateRangeFormModel,
  dateRangeSchema,
  EMPTY_DATE_RANGE,
  toIsoDateRange,
} from '../../core/date/date-range-form';
import { tehranToday } from '../../core/date/tehran-today';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import {
  AppShiftDay,
  AppShiftPreset,
  AppShiftRef,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { DialogHead } from '../dialog-head/dialog-head';
import { ErrorBanner } from '../error-banner/error-banner';
import { Icon, IconName } from '../icon/icon';
import { JalaliDatetimeField } from '../jalali-datetime-field/jalali-datetime-field';
import { PersianNumberPipe } from '../persian-number/persian-number-pipe';
import { RevealFormErrors } from '../reveal-form-errors/reveal-form-errors';
import { AppTimeFilter, dateSpan, SHIFT_PRESET_LABELS } from './time-filter';

/** What the host page gives: the filter in use, and how to read the shift calendar. */
export interface TimeFilterDialogData {
  readonly current: AppTimeFilter | undefined;
  /** Dates as `YYYY-MM-DD`, both included. */
  readonly loadDays: (from: string, to: string) => Observable<readonly AppShiftDay[]>;
  readonly loadPreset: (preset: AppShiftPreset) => Observable<readonly AppShiftRef[]>;
}

interface ShiftsModel {
  /** Days at local midnight, both included. */
  readonly from: Date | null;
  readonly to: Date | null;
  /** The keys of the selected chips. */
  readonly selected: readonly string[];
}

/** One date's shifts. */
interface DayRow {
  readonly date: string;
  readonly shifts: readonly AppShiftRef[];
}

const MAX_DAYS = 31;

const PRESETS: readonly { readonly value: AppShiftPreset; readonly icon: IconName }[] = [
  { value: 'current', icon: 'clock' },
  { value: 'previous', icon: 'history' },
  { value: 'today', icon: 'calendar' },
  { value: 'last-7-days', icon: 'calendar' },
  { value: 'last-30-days', icon: 'calendar' },
];

const QUICK_NAMES = ['صبح', 'عصر', 'شب'] as const;

const keyOf = ({ date, name }: AppShiftRef): string => `${date} ${name}`;

/**
 * Picks the time a page is filtered by: shifts of a range of days, a preset, or a free range. It
 * reads the calendar through the functions its host gives, so any page can open it. Closes with the
 * filter, or with nothing.
 *
 * A name stands for all of a date's time under it, so it is offered once however many segments, or
 * shift days starting on that date, carry it.
 */
@Component({
  selector: 'app-time-filter-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatChipListbox,
    MatChipOption,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatIcon,
    MatProgressBar,
    PersianNumberPipe,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="فیلتر زمان" />

    <form
      [appRevealFormErrors]="activeForm()"
      novalidate
      (submit)="onApply(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <div class="body stack stack--tight">
          <div class="stack stack--hair">
            <span id="time-filter-presets" class="presets__label">بازه‌های آماده</span>
            <div class="presets__buttons" role="group" aria-labelledby="time-filter-presets">
              @for (preset of presets; track preset.value) {
                <button
                  matButton="outlined"
                  type="button"
                  class="button--small"
                  disabledInteractive
                  [disabled]="presetResource.isLoading()"
                  (click)="onPreset(preset.value)"
                >
                  <mat-icon [appIcon]="preset.icon" />{{ presetLabels[preset.value] }}
                </button>
              }
            </div>
          </div>

          @if (presetResource.isLoading()) {
            <mat-progress-bar mode="indeterminate" aria-label="در حال خواندن بازهٔ آماده" />
          } @else if (presetResource.error()) {
            <app-error-banner message="شیفت‌های این بازه خوانده نشد. دوباره تلاش کنید." />
          }
          <!-- Always there, so that a screen reader hears what arrives in it. -->
          <div role="status">
            @if (presetShifts()?.length === 0) {
              <p class="dialog-notice">
                <mat-icon appIcon="info" />
                <span>برای این بازه شیفتی تعریف نشده است.</span>
              </p>
            }
          </div>

          <mat-button-toggle-group
            class="mode"
            aria-label="نوع فیلتر زمان"
            hideSingleSelectionIndicator
            [value]="mode()"
            (change)="mode.set($event.value)"
          >
            <mat-button-toggle class="mode__choice" value="shifts">بر اساس شیفت</mat-button-toggle>
            <mat-button-toggle class="mode__choice" value="range">بازهٔ دلخواه</mat-button-toggle>
          </mat-button-toggle-group>

          @if (activeForm()().errors()[0]?.message; as message) {
            <app-error-banner [message]="message" />
          }

          @if (mode() === 'shifts') {
            <div class="days">
              <app-jalali-datetime-field
                [field]="shiftsForm.from"
                dateLabel="از روز"
                boundName="آغاز روزها"
                [withTime]="false"
              />
              <app-jalali-datetime-field
                [field]="shiftsForm.to"
                dateLabel="تا روز"
                boundName="پایان روزها"
                [withTime]="false"
              />
            </div>

            <div class="quick" role="group" aria-label="انتخاب سریع شیفت‌ها">
              <button
                matButton
                type="button"
                class="button--small"
                [disabled]="!offered().length"
                (click)="onPicked(offered())"
              >
                <mat-icon appIcon="checklist" />همه
              </button>
              @for (quick of quickChoices(); track quick.name) {
                <button
                  matButton
                  type="button"
                  class="button--small"
                  [disabled]="!quick.shifts.length"
                  (click)="onPicked(quick.shifts)"
                >
                  <mat-icon appIcon="checklist" />فقط {{ quick.name }}
                </button>
              }
            </div>

            @if (daysResource.isLoading()) {
              <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری شیفت‌ها" />
            } @else if (daysResource.error()) {
              <app-error-banner
                message="شیفت‌ها بارگذاری نشد."
                retryLabel="تلاش دوباره"
                (retry)="readDaysAgain()"
              />
            }
            <div role="status">
              @if (rows()?.length === 0) {
                <p class="dialog-notice">
                  <mat-icon appIcon="info" />
                  <span>برای این بازه شیفتی تعریف نشده است.</span>
                </p>
              }
            </div>

            <div>
              @for (row of rows(); track row.date) {
                <div class="day">
                  <span class="day__date" [id]="'time-filter-day-' + $index">{{
                    persian(row.date)
                  }}</span>
                  <mat-chip-listbox
                    multiple
                    class="day__shifts"
                    [attr.aria-labelledby]="'time-filter-day-' + $index"
                    [value]="selectedNames().get(row.date)"
                    (change)="onRowChanged(row, $event.value)"
                  >
                    @for (shift of row.shifts; track shift.name) {
                      <mat-chip-option [value]="shift.name">{{
                        persian(shift.name)
                      }}</mat-chip-option>
                    }
                  </mat-chip-listbox>
                </div>
              }
            </div>
          } @else {
            <app-jalali-datetime-field
              [field]="rangeForm.from"
              dateLabel="از تاریخ"
              timeLabel="از ساعت"
              boundName="آغاز بازه"
            />
            <app-jalali-datetime-field
              [field]="rangeForm.to"
              dateLabel="تا تاریخ"
              timeLabel="تا ساعت"
              boundName="پایان بازه"
            />
          }
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <!-- In the footer, so that it stays in sight of a long list. -->
        <span class="footer__count" role="status">
          @if (mode() === 'shifts' && offered().length) {
            {{ chosen().length | persianNumber }} شیفت انتخاب شده
          }
        </span>
        <span class="footer__actions">
          <button matButton type="button" mat-dialog-close>
            <mat-icon appIcon="cancel" />انصراف
          </button>
          <button matButton="filled" type="submit" [disabled]="daysUnread()">
            <mat-icon appIcon="filter" />اعمال
          </button>
        </span>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './time-filter-dialog.scss',
})
export class TimeFilterDialog {
  private readonly dialogRef = inject(MatDialogRef<TimeFilterDialog, AppTimeFilter>);
  private readonly data = inject<TimeFilterDialogData>(MAT_DIALOG_DATA);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly persian = toPersianDigits;
  protected readonly presets = PRESETS;
  protected readonly presetLabels = SHIFT_PRESET_LABELS;

  protected readonly mode = signal<AppTimeFilter['kind']>(this.data.current?.kind ?? 'shifts');

  private readonly shiftsModel = signal<ShiftsModel>(shiftsModelOf(this.data.current));

  protected readonly shiftsForm = form(this.shiftsModel, (path) => {
    required(path.from, { message: 'روز آغاز را انتخاب کنید.' });
    required(path.to, { message: 'روز پایان را انتخاب کنید.' });
    validate(path.to, ({ value, valueOf }) => {
      const [from, to] = [valueOf(path.from), value()];
      if (from === null || to === null) {
        return undefined;
      }
      const daysAfter = differenceInCalendarDays(to, from);
      if (daysAfter < 0) {
        return { kind: 'unorderedDays', message: 'روز پایان نباید پیش از روز آغاز باشد.' };
      }
      return daysAfter >= MAX_DAYS
        ? { kind: 'tooManyDays', message: `بازه حداکثر ${toPersianDigits(`${MAX_DAYS}`)} روز است.` }
        : undefined;
    });
  });

  private readonly rangeModel = signal<DateRangeFormModel>(rangeModelOf(this.data.current));

  protected readonly rangeForm = form(this.rangeModel, dateRangeSchema);

  protected readonly activeForm = computed(() =>
    this.mode() === 'shifts' ? this.shiftsForm : this.rangeForm,
  );

  /** The days to show, compared by value: the model also changes with every tapped chip. */
  private readonly askedDays = computed(
    () => {
      const [from, to] = [this.shiftsForm.from(), this.shiftsForm.to()];
      const [first, last] = [from.value(), to.value()];
      return this.mode() === 'shifts' && from.valid() && to.valid() && first && last
        ? { from: toIsoCalendarDate(first), to: toIsoCalendarDate(last) }
        : undefined;
    },
    { equal: (one, other) => one?.from === other?.from && one?.to === other?.to },
  );

  /** A new range cancels the request for the one before, so a late answer never wins. */
  protected readonly daysResource = rxResource({
    params: () => this.askedDays(),
    stream: ({ params: { from, to } }) => this.data.loadDays(from, to),
  });

  /** `undefined` until the range is read. */
  protected readonly rows = computed(() =>
    !this.daysResource.isLoading() && this.daysResource.hasValue()
      ? toDayRows(this.daysResource.value())
      : undefined,
  );

  protected readonly offered = computed(() => (this.rows() ?? []).flatMap(({ shifts }) => shifts));

  protected readonly quickChoices = computed(() =>
    QUICK_NAMES.map((name) => ({
      name,
      shifts: this.offered().filter((shift) => shift.name === name),
    })),
  );

  private readonly selectedKeys = computed(() => new Set(this.shiftsModel().selected));

  protected readonly chosen = computed(() =>
    this.offered().filter((shift) => this.isSelected(shift)),
  );

  /**
   * What each date's listbox holds. Bound as its value rather than on the chips: it keeps what was last
   * tapped, and would select that again as soon as its chips change.
   */
  protected readonly selectedNames = computed(
    () =>
      new Map(
        (this.rows() ?? []).map(({ date, shifts }) => [
          date,
          shifts.filter((shift) => this.isSelected(shift)).map(({ name }) => name),
        ]),
      ),
  );

  /** The shifts can't be judged: they are being read, or couldn't be. */
  protected readonly daysUnread = computed(
    () => this.daysResource.isLoading() || this.daysResource.error() !== undefined,
  );

  /** The pressed preset. A change of the range or the mode drops it, and its request with it. */
  private readonly askedPreset = linkedSignal<unknown, { value: AppShiftPreset } | undefined>({
    source: () => [
      this.mode(),
      this.shiftsForm.from().value(),
      this.shiftsForm.to().value(),
      this.rangeModel(),
    ],
    computation: () => undefined,
  });

  protected readonly presetResource = rxResource({
    params: () => this.askedPreset(),
    stream: ({ params: { value } }) => this.data.loadPreset(value),
  });

  protected readonly presetShifts = computed(() =>
    this.presetResource.hasValue() ? this.presetResource.value() : undefined,
  );

  constructor() {
    effect(() => {
      const shifts = this.presetShifts();
      const preset = untracked(this.askedPreset)?.value;
      if (shifts?.length && preset) {
        this.close({ kind: 'shifts', shifts, preset });
      }
    });

    // Dropped from the model, not just hidden, or it would come back with a later range that has it.
    effect(() => {
      const rows = this.rows();
      untracked(() => {
        if (rows !== undefined && this.chosen().length < this.selectedKeys().size) {
          this.select(this.chosen());
        }
      });
    });

    // A day is picked in a popup, so its field isn't touched until focus leaves it, and a range that
    // is too long would sit there unexplained.
    effect(() => {
      this.shiftsForm.from().value();
      this.shiftsForm.to().value();
      untracked(() => {
        this.shiftsForm.from().markAsTouched();
        this.shiftsForm.to().markAsTouched();
      });
    });
  }

  /** The buttons stay focusable while a preset is read, so a press then has to be ignored here. */
  protected onPreset(value: AppShiftPreset): void {
    if (!this.presetResource.isLoading()) {
      this.askedPreset.set({ value });
    }
  }

  private isSelected(shift: AppShiftRef): boolean {
    return this.selectedKeys().has(keyOf(shift));
  }

  protected onRowChanged({ shifts }: DayRow, names: readonly string[]): void {
    const others = this.chosen().filter((shift) => !shifts.includes(shift));
    this.onPicked([...others, ...shifts.filter(({ name }) => names.includes(name))]);
  }

  /** A pick of the visitor's own drops a preset still being read, which would close over it. */
  protected onPicked(shifts: readonly AppShiftRef[]): void {
    this.askedPreset.set(undefined);
    this.select(shifts);
  }

  private select(shifts: readonly AppShiftRef[]): void {
    this.shiftsModel.update((model) => ({ ...model, selected: shifts.map(keyOf) }));
  }

  /** The banner takes its button with it, so focus goes to the days rather than out of the dialog. */
  protected readDaysAgain(): void {
    this.daysResource.reload();
    this.host.querySelector('input')?.focus();
  }

  protected async onApply(): Promise<void> {
    // What a preset last answered is no longer the question, and its alert would take the focus.
    this.askedPreset.set(undefined);
    await (this.mode() === 'shifts' ? this.applyShifts() : this.applyRange());
  }

  private applyShifts(): Promise<boolean> {
    return submit(this.shiftsForm, async () => {
      const shifts = this.chosen();
      if (shifts.length === 0) {
        return { kind: 'nothingSelected', message: 'دست‌کم یک شیفت را انتخاب کنید.' };
      }
      this.close({ kind: 'shifts', shifts });
      return undefined;
    });
  }

  private applyRange(): Promise<boolean> {
    return submit(this.rangeForm, async () => {
      const range = toIsoDateRange(this.rangeModel());
      if (range.from === undefined && range.to === undefined) {
        return { kind: 'noBound', message: 'آغاز یا پایان بازه را انتخاب کنید.' };
      }
      this.close({ kind: 'range', ...range });
      return undefined;
    });
  }

  /** A second close during the closing animation would replace the first one's result. */
  private close(filter: AppTimeFilter): void {
    if (this.dialogRef.getState() === MatDialogState.OPEN) {
      this.dialogRef.close(filter);
    }
  }
}

/** The days the filter's shifts span, with those shifts selected; today, with none, without them. */
function shiftsModelOf(current: AppTimeFilter | undefined): ShiftsModel {
  const shifts = current?.kind === 'shifts' ? current.shifts : [];
  const span = dateSpan(shifts);
  return {
    from: span ? fromJalaliDate(span.first) : tehranToday(),
    to: span ? fromJalaliDate(span.last) : tehranToday(),
    selected: shifts.map(keyOf),
  };
}

function rangeModelOf(current: AppTimeFilter | undefined): DateRangeFormModel {
  const instant = (iso: string | undefined) => (iso === undefined ? null : new Date(iso));
  return current?.kind === 'range'
    ? { from: instant(current.from), to: instant(current.to) }
    : EMPTY_DATE_RANGE;
}

function toDayRows(days: readonly AppShiftDay[]): DayRow[] {
  const names = new Map<string, Set<string>>();
  for (const { date, segments } of days) {
    const ofDate = names.get(date) ?? new Set();
    segments.forEach(({ name }) => ofDate.add(name));
    names.set(date, ofDate);
  }
  return [...names].map(([date, ofDate]) => ({
    date,
    shifts: [...ofDate].map((name) => ({ date, name })),
  }));
}
