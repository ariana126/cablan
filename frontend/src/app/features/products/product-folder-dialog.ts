import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { form, FormField, hidden, required, submit, validate } from '@angular/forms/signals';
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
import { firstValueFrom } from 'rxjs';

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
import { CODE_REFUSED, FolderFormModel, mapFolderFormError } from './server-errors';

export type ProductFolderDialogData =
  /** A new folder in `parent` — the toolbar's «پوشه جدید» at the root (`null`), a folder's «پوشه
   * جدید در اینجا» in it. */
  | { readonly mode: 'create'; readonly parent: AppProductFolder | null }
  | { readonly mode: 'edit'; readonly folder: AppProductFolder };

/**
 * Registers a folder of the product tree, or renames / re-codes one. The server gives a new folder
 * its code (issue #148), so «کد» is on the edit form alone, checked and sent only when changed — a
 * folder still coded `tmp-<n>` is renamed without it. The server owns every rule — a name or code
 * taken under the same parent, a full parent, a folder in use (a product below it has a standard
 * BOM) — and its refusal shows in this dialog. The System Admin may correct a folder in use
 * (issue #110's flow): the refusal becomes the stacked confirmation, and «تایید» re-sends with
 * `applyToRelatedRecords`, the new full names and codes reaching every record below. Closes with
 * `true` once saved.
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
    <app-dialog-head
      [heading]="data.mode === 'create' ? 'پوشه جدید' : 'ویرایش پوشه'"
      [subtitle]="placement"
    />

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
          <mat-label>نام</mat-label>
          <input matInput [formField]="folderForm.name" autocomplete="off" />
          @if (data.mode === 'create') {
            <mat-hint>کد پوشه را سیستم هنگام ثبت تعیین می‌کند.</mat-hint>
          }
          @if (folderForm.name().touched() && folderForm.name().errors().length) {
            <mat-error>{{ folderForm.name().errors()[0].message }}</mat-error>
          }
        </mat-form-field>

        @if (!folderForm.code().hidden()) {
          <mat-form-field appearance="outline">
            <mat-label>کد</mat-label>
            <input matInput [formField]="folderForm.code" autocomplete="off" />
            @if (folderForm.code().touched() && folderForm.code().errors().length) {
              <mat-error>{{ folderForm.code().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="folderForm().submitting()">
          <mat-icon appIcon="check" />ثبت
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

  /** Where the folder sits — what tells two «پوشه جدید» dialogs apart. */
  protected readonly placement =
    this.data.mode === 'create'
      ? this.data.parent === null
        ? 'در ریشهٔ درخت'
        : `در پوشهٔ «${this.data.parent.fullName}»`
      : `«${this.data.folder.fullName}» — ${this.data.folder.fullCode}`;

  private readonly currentCode = this.data.mode === 'edit' ? this.data.folder.code : '';

  private readonly model = signal<FolderFormModel>({
    name: this.data.mode === 'edit' ? this.data.folder.name : '',
    code: this.currentCode,
  });

  protected readonly folderForm = form(this.model, (path) => {
    required(path.name, { message: 'نام را وارد کنید.' });
    hidden(path.code, () => this.data.mode === 'create');
    validate(path.code, ({ value }) => {
      const code = changedTreeNodeCode(value(), this.currentCode);
      return code === undefined || isTreeNodeCode(code)
        ? undefined
        : { kind: 'treeNodeCode', message: CODE_REFUSED };
    });
  });

  protected onSubmit(): Promise<boolean> {
    return submit(this.folderForm, async () => {
      const { name, code } = this.model();
      try {
        if (this.data.mode === 'create') {
          await firstValueFrom(
            this.gateway.register({ parentId: this.data.parent?.id ?? null, name }),
          );
        } else {
          // A name and a code are all a folder has, so every edit of one in use is correctable.
          const { id } = this.data.folder;
          const changedCode = changedTreeNodeCode(code, this.currentCode);
          const changes = { name, ...(changedCode === undefined ? {} : { code: changedCode }) };
          const outcome = await this.correction.save(
            (applyToRelatedRecords) =>
              this.gateway.update(id, withCorrection(changes, applyToRelatedRecords)),
            true,
            this.host.nativeElement.querySelector('input'),
          );
          if (outcome === 'declined') {
            return undefined;
          }
        }
        this.dialogRef.close(true);
        return undefined;
      } catch (error) {
        return mapFolderFormError(error, this.folderForm);
      }
    });
  }
}
