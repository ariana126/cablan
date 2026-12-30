import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import {
  AppShiftProgram,
  ShiftSchedulingGateway,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ConfirmHead } from '../../ui/confirm-head/confirm-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { mapCancelShiftProgramError } from './server-errors';

export interface ConfirmCancelShiftProgramDialogData {
  readonly program: AppShiftProgram;
}

/** Cancelling removes a program that has not started for good, so it is confirmed like a delete. */
@Component({
  selector: 'app-confirm-cancel-shift-program-dialog',
  imports: [ConfirmHead, ErrorBanner, Icon, MatButton, MatDialogActions, MatDialogContent, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-confirm-head heading="لغو برنامه شیفت">
      برنامه «{{ data.program.name }}» پیش از شروع حذف می‌شود و شیفت‌های آن روزها از برنامه‌های دیگر
      خوانده می‌شود. این کار قابل بازگشت نیست.
    </app-confirm-head>

    @if (error()) {
      <mat-dialog-content>
        <app-error-banner [message]="error()" />
      </mat-dialog-content>
    }

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" cdkFocusInitial (click)="onDismiss()">
        <mat-icon appIcon="cancel" />انصراف
      </button>
      <button
        matButton="filled"
        class="danger"
        type="button"
        [disabled]="cancelling()"
        (click)="onConfirm()"
      >
        <mat-icon appIcon="delete" />
        لغو برنامه
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './confirm-cancel-shift-program-dialog.scss',
})
export class ConfirmCancelShiftProgramDialog {
  private readonly dialogRef = inject(MatDialogRef<ConfirmCancelShiftProgramDialog, boolean>);
  protected readonly data = inject<ConfirmCancelShiftProgramDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ShiftSchedulingGateway);

  protected readonly cancelling = signal(false);
  protected readonly error = signal('');

  protected async onConfirm(): Promise<void> {
    this.cancelling.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.gateway.cancel(this.data.program.id));
      this.dialogRef.close(true);
    } catch (refusal) {
      this.error.set(mapCancelShiftProgramError(refusal));
    } finally {
      this.cancelling.set(false);
    }
  }

  protected onDismiss(): void {
    this.dialogRef.close(false);
  }
}
