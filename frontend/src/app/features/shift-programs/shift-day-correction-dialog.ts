import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { form } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { tehranWallClock } from '../../core/date/tehran-wall-clock';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import {
  AppShiftDay,
  ShiftSchedulingGateway,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { mapCorrectShiftDayError } from './server-errors';
import { hours, shiftDayName } from './shift-dates';
import { ShiftRowModel, toShift, toShiftRow, validateShiftRows } from './shift-row';
import { ShiftRows } from './shift-rows';

export interface ShiftDayCorrectionDialogData {
  readonly day: AppShiftDay;
}

/**
 * Replaces the shifts of one real day. It opens on the day as it is: an explicit «تعطیل» has a row,
 * a gap has none, so a save with nothing changed changes nothing. Closes with `true` once saved.
 */
@Component({
  selector: 'app-shift-day-correction-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatIcon,
    RevealFormErrors,
    ShiftRows,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="اصلاح شیفت‌های روز" [subtitle]="subtitle" />

    <form [appRevealFormErrors]="dayForm" novalidate (submit)="onSubmit(); $event.preventDefault()">
      <mat-dialog-content>
        <div class="shift-dialog__body stack stack--tight">
          @if (dayForm().errors().length) {
            <app-error-banner [message]="dayForm().errors()[0].message ?? ''" />
          }
          <p class="dialog-notice">
            <mat-icon appIcon="info" />
            <span>فقط همین روز تغییر می‌کند. ساعتی که شیفتی ندارد تعطیل است.</span>
          </p>
          <app-shift-rows [rows]="dayForm.shifts" />
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="dayForm().submitting()">
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './shift-dialog.scss',
})
export class ShiftDayCorrectionDialog {
  private readonly dialogRef = inject(MatDialogRef<ShiftDayCorrectionDialog, boolean>);
  private readonly day = inject<ShiftDayCorrectionDialogData>(MAT_DIALOG_DATA).day;
  private readonly gateway = inject(ShiftSchedulingGateway);

  protected readonly subtitle = `${shiftDayName(this.day)}، ${hours({
    from: this.day.segments[0]?.from ?? '',
    to: this.day.segments.at(-1)?.to ?? '',
  })}`;

  private readonly model = signal<{ shifts: ShiftRowModel[] }>({
    shifts: this.day.segments.filter(({ closedGap }) => !closedGap).map(toShiftRow),
  });

  protected readonly dayForm = form(this.model, (path) =>
    validateShiftRows(path.shifts, () => tehranWallClock(this.day.startsAt)),
  );

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.dayForm, async () => {
      try {
        await firstValueFrom(
          this.gateway.correctDay(this.day.startsAt, this.model().shifts.map(toShift)),
        );
      } catch (error) {
        return [{ kind: 'server', message: mapCorrectShiftDayError(error) }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
