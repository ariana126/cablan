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
  AppManufacturingInstruction,
  ManufacturingInstructionsGateway,
} from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { ConfirmHead } from '../../ui/confirm-head/confirm-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { mapMiDeleteError } from './server-errors';

export interface ConfirmDeleteMiDialogData {
  readonly mi: AppManufacturingInstruction;
}

/**
 * Deleting an MI is destructive and acknowledged here. It never takes its product, components or
 * materials with it; an MI in use is refused for everyone, said in this dialog's banner.
 */
@Component({
  selector: 'app-confirm-delete-mi-dialog',
  imports: [ConfirmHead, ErrorBanner, Icon, MatButton, MatDialogActions, MatDialogContent, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-confirm-head heading="حذف روش تولید (MI)">
      روش تولید «{{ data.mi.miCode }}» محصول «{{ data.mi.productName }}» حذف می‌شود. محصول، اجزا و
      مواد اولیهٔ آن می‌مانند. این کار قابل بازگشت نیست.
    </app-confirm-head>

    @if (error()) {
      <mat-dialog-content>
        <app-error-banner [message]="error()" />
      </mat-dialog-content>
    }

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" cdkFocusInitial (click)="dialogRef.close(false)">
        <mat-icon appIcon="cancel" />انصراف
      </button>
      <button
        matButton="filled"
        class="danger"
        type="button"
        [disabled]="deleting()"
        (click)="onConfirm()"
      >
        <mat-icon appIcon="delete" />
        حذف روش تولید (MI)
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './confirm-delete-mi-dialog.scss',
})
export class ConfirmDeleteMiDialog {
  protected readonly dialogRef = inject(MatDialogRef<ConfirmDeleteMiDialog, boolean>);
  protected readonly data = inject<ConfirmDeleteMiDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ManufacturingInstructionsGateway);

  protected readonly deleting = signal(false);
  protected readonly error = signal('');

  protected async onConfirm(): Promise<void> {
    this.deleting.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.gateway.delete(this.data.mi.id));
      this.dialogRef.close(true);
    } catch (deleteError) {
      this.error.set(mapMiDeleteError(deleteError));
    } finally {
      this.deleting.set(false);
    }
  }
}
