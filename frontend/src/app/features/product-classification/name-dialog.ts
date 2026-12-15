import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { form, FormField, validate } from '@angular/forms/signals';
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
import { MatInput } from '@angular/material/input';
import { Observable } from 'rxjs';

import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { ClassificationConfirmation } from './classification-confirmation';
import { mapNamedFormError, NAME_REQUIRED } from './server-errors';

export interface NameDialogData {
  readonly heading: string;
  /** The field's label — «نام مقدار». */
  readonly label: string;
  /** The name to change; empty for a new record. */
  readonly name: string;
  readonly hint?: string;
  /** Saves the name; a new record's save answers its id. */
  readonly save: (name: string, confirmed: boolean) => Observable<string | void>;
}

/** `saved` with what the save answered; nothing when cancelled or left as it was. */
export type NameDialogResult = { readonly answer: string | void } | undefined;

/**
 * The one field an attribute, a value of one, or a family's new name is (issue #149). Renaming a
 * value or a family renames products, which `ClassificationConfirmation` has confirmed first.
 */
@Component({
  selector: 'app-name-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHint,
    MatIcon,
    MatInput,
    MatLabel,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="data.heading" />

    <form
      [appRevealFormErrors]="nameForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (nameForm().errors().length) {
          <app-error-banner [message]="nameForm().errors()[0].message ?? ''" />
        }
        <mat-form-field appearance="outline">
          <mat-label>{{ data.label }}</mat-label>
          <input matInput [formField]="nameForm.name" autocomplete="off" />
          @if (data.hint; as hint) {
            <mat-hint>{{ hint }}</mat-hint>
          }
          @if (nameForm.name().touched() && nameForm.name().errors().length) {
            <mat-error>{{ nameForm.name().errors()[0].message }}</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="nameForm().submitting()">
          <mat-icon appIcon="save" />ذخیره
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './form-dialog.scss',
})
export class NameDialog {
  private readonly dialogRef = inject(MatDialogRef<NameDialog, NameDialogResult>);
  protected readonly data = inject<NameDialogData>(MAT_DIALOG_DATA);
  private readonly confirmation = inject(ClassificationConfirmation);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  private readonly model = signal({ name: this.data.name });

  protected readonly nameForm = form(this.model, (path) => {
    validate(path.name, ({ value }) =>
      value().trim() === '' ? { kind: 'required', message: NAME_REQUIRED } : undefined,
    );
  });

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.nameForm, async () => {
      const name = this.model().name.trim();
      if (name === this.data.name) {
        this.dialogRef.close(undefined);
        return undefined;
      }
      try {
        const result = await this.confirmation.save(
          (confirmed) => this.data.save(name, confirmed),
          this.host.nativeElement.querySelector('input'),
        );
        if (result.saved) {
          this.dialogRef.close({ answer: result.answer });
        }
        return undefined;
      } catch (error) {
        return mapNamedFormError(error, this.nameForm.name);
      }
    });
  }
}
