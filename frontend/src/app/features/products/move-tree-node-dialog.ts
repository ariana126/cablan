import { ChangeDetectionStrategy, Component, ElementRef, inject, signal } from '@angular/core';
import { form, required, submit } from '@angular/forms/signals';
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

import {
  AppProductFolder,
  ProductFoldersGateway,
} from '../../core/products/product-folders-gateway';
import { descendantFolderIds } from '../../core/products/product-tree';
import { AppProduct, ProductsGateway } from '../../core/products/products-gateway';
import {
  CorrectionConfirmation,
  withCorrection,
} from '../../ui/correction-confirmation/correction-confirmation';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import {
  SearchableSelect,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select';
import { folderIdOf, folderOptions } from './folder-options';
import { mapMoveError, MoveFormModel } from './server-errors';

export type MoveTreeNodeDialogData = (
  | { readonly kind: 'folder'; readonly folder: AppProductFolder }
  | { readonly kind: 'product'; readonly product: AppProduct }
) & {
  /** Every folder of the tree, for «مقصد». */
  readonly folders: readonly AppProductFolder[];
};

/**
 * «انتقال» on a node of the product tree: the folder or product goes into the folder chosen in
 * «مقصد» (or to «ریشه»), a folder with everything below it. The folder itself and those below it
 * are not offered — it cannot go inside itself — but every other rule (a clash at the destination,
 * a folder or product in use, a full destination) is the server's, and its refusal shows here. So is
 * the code: the node takes the destination's smallest free one (issue #148).
 *
 * A product in use may be moved by the System Admin alone, through issue #110's confirmation; a
 * folder in use is moved by no one, so its refusal is shown as it is.
 */
@Component({
  selector: 'app-move-tree-node-dialog',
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
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="'انتقال ' + name" [subtitle]="'اکنون در ' + currentPlace" />

    <form
      [appRevealFormErrors]="moveForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (moveForm().errors().length) {
          <app-error-banner [message]="moveForm().errors()[0].message ?? ''" />
        }

        <app-searchable-select label="مقصد" [field]="moveForm.destination" [options]="options" />
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="moveForm().submitting()">
          <mat-icon appIcon="move-to-folder" />انتقال
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './move-tree-node-dialog.scss',
})
export class MoveTreeNodeDialog {
  private readonly dialogRef = inject(MatDialogRef<MoveTreeNodeDialog, boolean>);
  protected readonly data = inject<MoveTreeNodeDialogData>(MAT_DIALOG_DATA);
  private readonly foldersGateway = inject(ProductFoldersGateway);
  private readonly productsGateway = inject(ProductsGateway);
  private readonly correction = inject(CorrectionConfirmation);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  protected readonly name =
    this.data.kind === 'folder' ? this.data.folder.name : this.data.product.name;

  private readonly parentId =
    this.data.kind === 'folder' ? this.data.folder.parentId : this.data.product.folderId;

  protected readonly currentPlace =
    this.data.folders.find((folder) => folder.id === this.parentId)?.fullName ?? 'ریشه';

  protected readonly options: readonly SearchableSelectOption[] = folderOptions(
    this.data.folders,
    this.data.kind === 'folder'
      ? descendantFolderIds(this.data.folders, this.data.folder.id)
      : new Set(),
  );

  private readonly model = signal<MoveFormModel>({ destination: '' });

  protected readonly moveForm = form(this.model, (path) => {
    required(path.destination, { message: 'مقصد را انتخاب کنید.' });
  });

  protected onSubmit(): Promise<boolean> {
    return submit(this.moveForm, async () => {
      const destination = folderIdOf(this.model().destination);
      try {
        if (this.data.kind === 'folder') {
          await firstValueFrom(this.foldersGateway.move(this.data.folder.id, destination));
        } else {
          const { id } = this.data.product;
          const outcome = await this.correction.save(
            (applyToRelatedRecords) =>
              this.productsGateway.update(
                id,
                withCorrection({ folderId: destination }, applyToRelatedRecords),
              ),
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
        return mapMoveError(error);
      }
    });
  }
}
