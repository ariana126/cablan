import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { applyEach, disabled, form, FormField, hidden, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatRadioButton, MatRadioGroup } from '@angular/material/radio';
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { addDays } from 'date-fns-jalali';
import { firstValueFrom } from 'rxjs';

import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import { tehranInstant, tehranWallClock } from '../../core/date/tehran-wall-clock';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import {
  AppShiftProgram,
  AppShiftProgramKind,
  ShiftProgramDetails,
  ShiftSchedulingGateway,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { mapShiftProgramError } from './server-errors';
import { weekdayAndDate } from './shift-dates';
import { ShiftRowModel, toShift, toShiftRow, validateShiftRows } from './shift-row';
import { ShiftRows } from './shift-rows';
import { readStartOptions, StartOption } from './start-options';

const NAME_MAX = 100;
const MAX_CYCLE_DAYS = 366;
/** What a new program opens with: a week, the factory's own cycle. */
const DEFAULT_CYCLE_DAYS = 7;

const KINDS: readonly { readonly value: AppShiftProgramKind; readonly label: string }[] = [
  { value: 'one_time', label: 'فقط همین یک بار؛ بعد برنامه تکرارشونده قبلی ادامه پیدا کند' },
  { value: 'repeating', label: 'تکرار شود تا برنامه بعدی' },
];

const START_REQUIRED = { kind: 'required', message: 'شروع برنامه را انتخاب کنید.' };

let nextId = 0;

/** With a program it edits that one; without, it defines a new one. */
export interface ShiftProgramDialogData {
  readonly program?: AppShiftProgram;
}

interface ShiftProgramModel {
  readonly name: string;
  /** The instant of the chosen shift's end, `''` until one is chosen. */
  readonly startsAt: string;
  /** The start while no shift is running: a wall-clock time in Tehran, as the pickers write it. */
  readonly pickedStart: Date | null;
  readonly cycleDays: number;
  /** At least as many as are drawn: a smaller number hides the rest without losing their rows. */
  readonly days: { readonly shifts: ShiftRowModel[] }[];
  readonly kind: AppShiftProgramKind;
}

const isCycleLength = (days: number): boolean =>
  Number.isInteger(days) && days >= 1 && days <= MAX_CYCLE_DAYS;

/**
 * Defines a shift program, or edits one that has not started.
 *
 * **The markup is a contract** with the browser tests outside this project: «نام برنامه», «شروع: از
 * پایان شیفت» (or «شروع», a date and time, while no shift is running), «تعداد روزهای دوره», a `group`
 * named exactly «روز N» for each cycle day, the two radios and «ثبت». Closes with `true` once saved.
 */
@Component({
  selector: 'app-shift-program-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatProgressBar,
    MatRadioButton,
    MatRadioGroup,
    MatSelect,
    MatSelectTrigger,
    RevealFormErrors,
    ShiftRows,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="program ? 'ویرایش برنامه شیفت' : 'تعریف برنامه جدید'" />

    <form
      [appRevealFormErrors]="programForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <div class="shift-dialog__body stack stack--tight">
          @if (programForm().errors().length) {
            <app-error-banner [message]="programForm().errors()[0].message ?? ''" />
          }

          <mat-form-field appearance="outline">
            <mat-label>نام برنامه</mat-label>
            <input matInput type="text" autocomplete="off" [formField]="programForm.name" />
            @if (programForm.name().touched() && programForm.name().errors().length) {
              <mat-error>{{ programForm.name().errors()[0].message }}</mat-error>
            }
          </mat-form-field>

          @if (startsResource.isLoading()) {
            <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری شیفت‌های آینده" />
          } @else if (startsResource.error()) {
            <app-error-banner
              message="شیفت‌های آینده بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="startsResource.reload()"
            />
          }

          @if (picksDateTime()) {
            <app-jalali-datetime-field
              [field]="programForm.pickedStart"
              dateLabel="شروع"
              timeLabel="ساعت آغاز"
              boundName="آغاز برنامه"
              [withNow]="false"
            />
          } @else {
            <mat-form-field appearance="outline">
              <mat-label>شروع: از پایان شیفت</mat-label>
              <mat-select [formField]="programForm.startsAt">
                <mat-select-trigger>
                  <span class="chosen-start">{{ chosenStart() }}</span>
                </mat-select-trigger>
                @for (option of startOptions(); track option.startsAt) {
                  <mat-option [value]="option.startsAt">{{ option.label }}</mat-option>
                }
              </mat-select>
              @if (programForm.startsAt().touched() && programForm.startsAt().errors().length) {
                <mat-error>{{ programForm.startsAt().errors()[0].message }}</mat-error>
              }
            </mat-form-field>
          }

          <div class="kind">
            <span class="kind__label" [id]="kindLabelId">پس از پایان دوره</span>
            <mat-radio-group
              class="kind__choices"
              [formField]="programForm.kind"
              [attr.aria-labelledby]="kindLabelId"
            >
              @for (kind of kinds; track kind.value) {
                <mat-radio-button [value]="kind.value">{{ kind.label }}</mat-radio-button>
              }
            </mat-radio-group>
          </div>

          <mat-form-field appearance="outline">
            <mat-label>تعداد روزهای دوره</mat-label>
            <input matInput type="number" step="1" [formField]="programForm.cycleDays" />
            @if (programForm.cycleDays().touched() && programForm.cycleDays().errors().length) {
              <mat-error>{{ programForm.cycleDays().errors()[0].message }}</mat-error>
            }
          </mat-form-field>

          @for (day of days(); track $index; let index = $index) {
            <div class="cycle-day" role="group" [attr.aria-labelledby]="dayId(index)">
              <div class="cycle-day__head">
                <h3 class="cycle-day__title" [id]="dayId(index)">روز {{ persian(index + 1) }}</h3>
                @if (start(); as first) {
                  <span class="cycle-day__date">اولین بار: {{ dateOfDay(first, index) }}</span>
                }
              </div>
              <app-shift-rows [rows]="day.shifts" />
            </div>
          }
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="programForm().submitting() || !startsRead()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./shift-dialog.scss', './shift-program-dialog.scss'],
})
export class ShiftProgramDialog {
  private readonly dialogRef = inject(MatDialogRef<ShiftProgramDialog, boolean>);
  protected readonly program = inject<ShiftProgramDialogData>(MAT_DIALOG_DATA).program;
  private readonly gateway = inject(ShiftSchedulingGateway);

  protected readonly kinds = KINDS;
  protected readonly persian = formatPersianNumber;
  private readonly id = nextId++;
  protected readonly kindLabelId = `shift-program-kind-${this.id}`;

  protected readonly startsResource = rxResource({
    stream: () => readStartOptions(this.gateway, this.program?.id),
  });

  /** Until the starts are read nothing can be saved: which start field applies isn't known. */
  protected readonly startsRead = computed(
    () => !this.startsResource.isLoading() && this.startsResource.hasValue(),
  );

  /** No shift is running, so there is no end to start from. */
  protected readonly picksDateTime = computed(
    () => this.startsRead() && this.startsResource.value() === null,
  );

  /** An edited program's own start is always among them, wherever it lies. */
  protected readonly startOptions = computed((): readonly StartOption[] => {
    const options = this.startsRead() ? (this.startsResource.value() ?? []) : [];
    const startsAt = this.program?.startsAt;
    return startsAt === undefined || options.some((option) => option.startsAt === startsAt)
      ? options
      : [{ startsAt, label: `شروع فعلی (${formatTehranJalaliDateTime(startsAt)})` }, ...options];
  });

  private readonly model = signal<ShiftProgramModel>({
    name: this.program?.name ?? '',
    startsAt: this.program?.startsAt ?? '',
    pickedStart: this.program ? tehranWallClock(this.program.startsAt) : null,
    cycleDays: this.program?.cycleDays ?? DEFAULT_CYCLE_DAYS,
    days: (this.program?.days ?? []).map(({ shifts }) => ({ shifts: shifts.map(toShiftRow) })),
    kind: this.program?.kind ?? 'one_time',
  });

  protected readonly chosenStart = computed(
    () =>
      this.startOptions().find((option) => option.startsAt === this.model().startsAt)?.label ?? '',
  );

  /** How many days are drawn: the last sensible number typed, so clearing the field to type another
   * doesn't take the days away. */
  private readonly dayCount = linkedSignal<number, number>({
    source: () => this.model().cycleDays,
    computation: (typed, previous) =>
      isCycleLength(typed) ? typed : (previous?.value ?? DEFAULT_CYCLE_DAYS),
  });

  protected readonly programForm = form(this.model, (path) => {
    validate(path.name, ({ value }) => {
      const length = value().trim().length;
      if (length === 0) {
        return { kind: 'required', message: 'نام برنامه را وارد کنید.' };
      }
      return length > NAME_MAX
        ? { kind: 'maxLength', message: 'نام برنامه حداکثر ۱۰۰ نویسه است.' }
        : undefined;
    });
    disabled(path.startsAt, () => !this.startsRead());
    validate(path.startsAt, ({ value }) =>
      !this.picksDateTime() && value() === '' ? START_REQUIRED : undefined,
    );
    validate(path.pickedStart, ({ value }) =>
      this.picksDateTime() && value() === null ? START_REQUIRED : undefined,
    );
    validate(path.cycleDays, ({ value }) =>
      isCycleLength(value())
        ? undefined
        : { kind: 'cycleDays', message: 'تعداد روزهای دوره عددی از ۱ تا ۳۶۶ است.' },
    );
    applyEach(path.days, (day) => {
      hidden(day, ({ index }) => index() >= this.dayCount());
      validateShiftRows(day.shifts, () => this.start());
    });
  });

  protected readonly days = computed(() =>
    Array.from(
      { length: Math.min(this.dayCount(), this.model().days.length) },
      (_day, index) => this.programForm.days[index],
    ),
  );

  /** The chosen start on Tehran's clock, whichever field it came from. */
  protected readonly start = computed((): Date | null => {
    const { startsAt, pickedStart } = this.model();
    if (this.picksDateTime()) {
      return pickedStart;
    }
    return startsAt === '' ? null : tehranWallClock(startsAt);
  });

  constructor() {
    effect(() => {
      const count = this.dayCount();
      untracked(() => {
        const missing = count - this.model().days.length;
        if (missing > 0) {
          this.model.update((model) => ({
            ...model,
            days: [...model.days, ...Array.from({ length: missing }, () => ({ shifts: [] }))],
          }));
        }
      });
    });
  }

  protected dayId(index: number): string {
    return `shift-program-${this.id}-day-${index + 1}`;
  }

  protected dateOfDay(first: Date, index: number): string {
    return weekdayAndDate(addDays(first, index));
  }

  protected async onSubmit(): Promise<boolean> {
    if (!this.startsRead()) {
      return false;
    }
    return submitOrRetry(this.programForm, async () => {
      const details = this.details();
      try {
        await firstValueFrom(
          this.program ? this.gateway.edit(this.program.id, details) : this.gateway.define(details),
        );
      } catch (error) {
        return [{ kind: 'server', message: mapShiftProgramError(error) }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }

  private details(): ShiftProgramDetails {
    const { name, startsAt, pickedStart, cycleDays, days, kind } = this.model();
    return {
      name: name.trim(),
      kind,
      startsAt:
        this.picksDateTime() && pickedStart !== null
          ? tehranInstant(pickedStart, 'start')
          : startsAt,
      cycleDays,
      days: days.slice(0, cycleDays).map(({ shifts }) => ({ shifts: shifts.map(toShift) })),
    };
  }
}
