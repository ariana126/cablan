import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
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
  AppProductFolder,
  ProductFoldersGateway,
} from '../../core/products/product-folders-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { ConfirmHead } from '../../ui/confirm-head/confirm-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { mapFolderDeleteError } from './server-errors';

export interface ConfirmDeleteFolderDialogData {
  readonly folder: AppProductFolder;
}

/**
 * Deleting a folder takes every folder below it too, so the confirmation first asks the API how
 * many go (`GET …/deletion`) and says it — «۴ پوشه حذف خواهند شد» — before «حذف» is offered. The
 * API refuses while any product is below the folder; the refusal shows here and the dialog stays.
 * Closes with `true` once deleted, `false` on «انصراف».
 */
@Component({
  selector: 'app-confirm-delete-folder-dialog',
  imports: [ConfirmHead, ErrorBanner, Icon, MatButton, MatDialogActions, MatDialogContent, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-confirm-head [heading]="'حذف پوشه «' + data.folder.name + '»'">
      @if (countResource.hasValue()) {
        {{ countSentence() }} این کار قابل بازگشت نیست.
      } @else if (countResource.error()) {
        تعداد پوشه‌های در حال حذف خوانده نشد.
      } @else {
        در حال شمارش پوشه‌هایی که حذف می‌شوند…
      }
    </app-confirm-head>

    @if (error()) {
      <mat-dialog-content>
        <app-error-banner [message]="error()" />
      </mat-dialog-content>
    }

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" cdkFocusInitial (click)="onCancel()">
        <mat-icon appIcon="cancel" />انصراف
      </button>
      <button
        matButton="filled"
        class="danger"
        type="button"
        [disabled]="deleting() || !countResource.hasValue()"
        (click)="onConfirm()"
      >
        <mat-icon appIcon="delete" />حذف
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './confirm-delete-folder-dialog.scss',
})
export class ConfirmDeleteFolderDialog {
  private readonly dialogRef = inject(MatDialogRef<ConfirmDeleteFolderDialog, boolean>);
  protected readonly data = inject<ConfirmDeleteFolderDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProductFoldersGateway);

  protected readonly countResource = rxResource({
    stream: () => this.gateway.deletionCount(this.data.folder.id),
  });

  /** «۴ پوشه حذف خواهند شد.» — the folder itself and every folder below it; «۱ پوشه حذف خواهد
   * شد.» for the folder alone. */
  protected readonly countSentence = computed(() => {
    const count = this.countResource.value() ?? 0;
    return `${formatPersianNumber(count)} پوشه حذف ${count === 1 ? 'خواهد' : 'خواهند'} شد.`;
  });

  protected readonly deleting = signal(false);
  protected readonly error = signal('');

  protected async onConfirm(): Promise<void> {
    this.deleting.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.gateway.delete(this.data.folder.id));
      this.dialogRef.close(true);
    } catch (deleteError) {
      this.error.set(mapFolderDeleteError(deleteError));
    } finally {
      this.deleting.set(false);
    }
  }

  protected onCancel(): void {
    this.dialogRef.close(false);
  }
}
