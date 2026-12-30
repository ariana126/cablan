import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { disabled, form, FormField, required, submit } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';

import { AppShiftRef } from '../../core/audit-log/audit-log-gateway';
import { fromJalaliDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import { toPersianDigits } from '../../core/i18n/persian-numerals';
import { ShiftSchedulingGateway } from '../../core/shift-scheduling/shift-scheduling-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';

export interface ShiftFilterDialogData {
  /** The filter in use, which the dialog starts from. */
  readonly shift: AppShiftRef | undefined;
}

interface ShiftFilterModel {
  /** The picked day at local midnight. */
  readonly day: Date | null;
  readonly name: string;
}

/**
 * Picks one shift of one day to filter the audit log by: the day, then one of the names its shifts
 * have. A name stands for all of the day's time under it, so it is offered once however many
 * segments, or shift days starting on that date, carry it. Closes with the shift, or with nothing.
 */
@Component({
  selector: 'app-shift-filter-dialog',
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
    MatHint,
    MatIcon,
    MatLabel,
    MatOption,
    MatProgressBar,
    MatSelect,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="فیلتر شیفت" />

    <form
      [appRevealFormErrors]="shiftForm"
      novalidate
      (submit)="onApply(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <app-jalali-datetime-field
          [field]="shiftForm.day"
          dateLabel="روز"
          boundName="فیلتر"
          [withTime]="false"
        />

        @if (daysResource.isLoading()) {
          <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری فهرست" />
        } @else if (daysResource.error()) {
          <app-error-banner
            message="شیفت‌ها بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="readAgain()"
          />
        }

        <!-- Always there, so that a screen reader hears what arrives in it. -->
        <div role="status">
          @if (shiftNames()?.length === 0) {
            <p class="dialog-notice">
              <mat-icon appIcon="info" />
              <span>برای این روز شیفتی تعریف نشده است. روز دیگری را انتخاب کنید.</span>
            </p>
          }
        </div>

        <mat-form-field appearance="outline">
          <mat-label>شیفت</mat-label>
          <mat-select [formField]="shiftForm.name">
            @for (name of shiftNames(); track name) {
              <mat-option [value]="name">{{ persian(name) }}</mat-option>
            }
          </mat-select>
          @if (model().day === null) {
            <mat-hint>ابتدا روز را انتخاب کنید.</mat-hint>
          }
          @if (shiftForm.name().touched() && shiftForm.name().errors().length) {
            <mat-error>{{ shiftForm.name().errors()[0].message }}</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="nothingToChoose()">
          <mat-icon appIcon="filter" />اعمال
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './shift-filter-dialog.scss',
})
export class ShiftFilterDialog {
  private readonly dialogRef = inject(MatDialogRef<ShiftFilterDialog, AppShiftRef>);
  private readonly current = inject<ShiftFilterDialogData>(MAT_DIALOG_DATA).shift;
  private readonly gateway = inject(ShiftSchedulingGateway);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;

  protected readonly persian = toPersianDigits;

  protected readonly model = signal<ShiftFilterModel>({
    day: this.current ? fromJalaliDate(this.current.date) : null,
    name: this.current?.name ?? '',
  });

  /** A new day cancels the request for the one before, so a late answer never wins. */
  protected readonly daysResource = rxResource({
    params: () => {
      const { day } = this.model();
      return day === null ? undefined : toIsoCalendarDate(day);
    },
    stream: ({ params: date }) => this.gateway.days({ from: date, to: date }),
  });

  private readonly days = computed(() =>
    !this.daysResource.isLoading() && this.daysResource.hasValue()
      ? this.daysResource.value()
      : undefined,
  );

  /** `undefined` until the picked day is read. */
  protected readonly shiftNames = computed(() => {
    const days = this.days();
    return days && [...new Set(days.flatMap(({ segments }) => segments.map(({ name }) => name)))];
  });

  /** A day is picked, but its shifts aren't read or there are none. */
  protected readonly nothingToChoose = computed(
    () => this.model().day !== null && !this.shiftNames()?.length,
  );

  protected readonly shiftForm = form(this.model, (path) => {
    required(path.day, { message: 'روز را انتخاب کنید.' });
    disabled(path.name, () => !this.shiftNames()?.length);
    required(path.name, { message: 'شیفت را انتخاب کنید.' });
  });

  constructor() {
    // Dropped from the model, not just hidden, or it would come back with a later day that has it.
    effect(() => {
      const names = this.shiftNames();
      untracked(() => {
        const { name } = this.model();
        if (names !== undefined && name !== '' && !names.includes(name)) {
          this.shiftForm.name().reset('');
        }
      });
    });
  }

  /** The banner takes its button with it, so focus goes to the day rather than out of the dialog. */
  protected readAgain(): void {
    this.daysResource.reload();
    this.host.querySelector('input')?.focus();
  }

  protected async onApply(): Promise<void> {
    // The form is valid while its select is disabled.
    if (this.nothingToChoose()) {
      return;
    }
    await submit(this.shiftForm, async () => {
      const date = this.days()?.[0]?.date;
      if (date !== undefined) {
        this.dialogRef.close({ date, name: this.model().name });
      }
      return undefined;
    });
  }
}
