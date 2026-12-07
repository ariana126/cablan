import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogRef,
  MatDialogTitle,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { Icon } from '../icon/icon';

export interface OfferDialogData {
  /** The whole sentence — what was saved and what to define next. It is the dialog's title, so
   * also its accessible name. */
  readonly question: string;
  /** The accepting button, «بله، تعریف …». */
  readonly acceptLabel: string;
}

/**
 * Asked right after a record is registered: define the next record built on it now? (Issue #128's
 * product → standard BOM offer, now product → MI and MI → standard BOM.) The accepting button closes
 * with `true`; «خیر» with `false`, Escape and the backdrop with nothing — the page treats all three
 * alike.
 */
@Component({
  selector: 'app-offer-dialog',
  imports: [Icon, MatButton, MatDialogActions, MatDialogTitle, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="offer">
      <span class="offer__tile">
        <mat-icon appIcon="check-circle" />
      </span>
      <h2 mat-dialog-title class="offer__question">{{ data.question }}</h2>
    </div>

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" (click)="dialogRef.close(false)">
        <mat-icon appIcon="cancel" />خیر
      </button>
      <button matButton="filled" type="button" (click)="dialogRef.close(true)">
        <mat-icon appIcon="add" />{{ data.acceptLabel }}
      </button>
    </mat-dialog-actions>
  `,
  styleUrl: './offer-dialog.scss',
})
export class OfferDialog {
  protected readonly dialogRef = inject(MatDialogRef<OfferDialog, boolean>);
  protected readonly data = inject<OfferDialogData>(MAT_DIALOG_DATA);
}
