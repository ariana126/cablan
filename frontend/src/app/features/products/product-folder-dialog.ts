import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { form, FormField, submit, validate } from '@angular/forms/signals';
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

import {
  AppProductFolder,
  ProductFoldersGateway,
} from '../../core/products/product-folders-gateway';
import { changedTreeNodeCode, isTreeNodeCode } from '../../core/products/tree-node-code';
import {
  CorrectionConfirmation,
  withCorrection,
} from '../../ui/correction-confirmation/correction-confirmation';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { CODE_REFUSED, FolderCodeFormModel, mapFolderCodeError } from './server-errors';

export interface ProductFolderDialogData {
  readonly folder: AppProductFolder;
}

/**
 * «ویرایش کد»: the one thing about a product tree folder a person sets, the System Admin alone. The
 * folders themselves — which there are, their names and where they sit — come from the product
 * families and their values (issue #149). The server owns every rule, and its refusal shows in this
 * dialog. A folder in use (a product below it has an MI) is corrected after the stacked
 * confirmation (issue #110's flow): «تایید» re-sends with `applyToRelatedRecords`, the new full
 * codes reaching every record below. Closes with `true` once saved, `false` when nothing changed.
 */
@Component({
  selector: 'app-product-folder-dialog',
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
    <app-dialog-head heading="ویرایش کد پوشه" [subtitle]="placement" />

    <form
      [appRevealFormErrors]="folderForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (folderForm().errors().length) {
          <app-error-banner [message]="folderForm().errors()[0].message ?? ''" />
        }

        <mat-form-field appearance="outline">
          <mat-label>کد</mat-label>
          <input matInput [formField]="folderForm.code" autocomplete="off" />
          <mat-hint
            >دو رقم، از ۰۱ تا ۹۹. کد کامل همه محصولات زیر این پوشه هم تغییر می‌کند.</mat-hint
          >
          @if (folderForm.code().touched() && folderForm.code().errors().length) {
            <mat-error>{{ folderForm.code().errors()[0].message }}</mat-error>
          }
        </mat-form-field>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="folderForm().submitting()">
          <mat-icon appIcon="save" />ذخیره
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './product-folder-dialog.scss',
})
export class ProductFolderDialog {
  private readonly dialogRef = inject(MatDialogRef<ProductFolderDialog, boolean>);
  protected readonly data = inject<ProductFolderDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProductFoldersGateway);
  private readonly correction = inject(CorrectionConfirmation);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly placement = `«${this.data.folder.fullName}» — ${this.data.folder.fullCode}`;

  private readonly model = signal<FolderCodeFormModel>({ code: this.data.folder.code });

  protected readonly folderForm = form(this.model, (path) => {
    validate(path.code, ({ value }) => {
      const code = changedTreeNodeCode(value(), this.data.folder.code);
      return code === undefined || isTreeNodeCode(code)
        ? undefined
        : { kind: 'treeNodeCode', message: CODE_REFUSED };
    });
  });

  protected onSubmit(): Promise<boolean> {
    return submit(this.folderForm, async () => {
      const { folder } = this.data;
      const code = changedTreeNodeCode(this.model().code, folder.code);
      if (code === undefined) {
        this.dialogRef.close(false);
        return undefined;
      }
      try {
        const outcome = await this.correction.save(
          (applyToRelatedRecords) =>
            this.gateway.update(folder.id, withCorrection({ code }, applyToRelatedRecords)),
          true,
          this.host.nativeElement.querySelector('input'),
        );
        if (outcome === 'saved') {
          this.dialogRef.close(true);
        }
        return undefined;
      } catch (error) {
        return mapFolderCodeError(error, this.folderForm);
      }
    });
  }
}
