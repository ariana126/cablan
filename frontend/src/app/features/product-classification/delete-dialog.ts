import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom, Observable } from 'rxjs';

import { ConfirmHead } from '../../ui/confirm-head/confirm-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { classificationErrorMessage } from './server-errors';

export interface DeleteDialogData {
  /** What is removed — «حذف ویژگی» — the dialog's name and its confirm button's. */
  readonly action: string;
  readonly message: string;
  readonly remove: () => Observable<void>;
}

/**
 * Confirms removing a part of the product classification: a family, an attribute, a value, or an
 * attribute from a family. The API refuses whatever is in use, and that shows here. Closes with
 * `true` once removed.
 */
@Component({
  selector: 'app-classification-delete-dialog',
  imports: [ConfirmHead, ErrorBanner, Icon, MatButton, MatDialogActions, MatDialogContent, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-confirm-head [heading]="data.action">{{ data.message }}</app-confirm-head>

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
        [disabled]="removing()"
        (click)="onConfirm()"
      >
        <mat-icon appIcon="delete" />{{ data.action }}
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './delete-dialog.scss',
})
export class DeleteDialog {
  protected readonly dialogRef = inject(MatDialogRef<DeleteDialog, boolean>);
  protected readonly data = inject<DeleteDialogData>(MAT_DIALOG_DATA);

  protected readonly removing = signal(false);
  protected readonly error = signal('');

  protected async onConfirm(): Promise<void> {
    this.removing.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.data.remove());
      this.dialogRef.close(true);
    } catch (error) {
      this.error.set(classificationErrorMessage(error, 'delete'));
    } finally {
      this.removing.set(false);
    }
  }
}
