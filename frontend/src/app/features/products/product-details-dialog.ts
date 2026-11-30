import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';

import { AppProduct, AppProductComponent } from '../../core/products/products-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { Icon } from '../../ui/icon/icon';

export interface ProductDetailsDialogData {
  readonly product: AppProduct;
  /** The full name of the folder it is filed in — `null` at the root. */
  readonly folderName: string | null;
  /** Whether «ویرایش» and «تعریف محصول مشابه» are offered (`canManageProducts`). */
  readonly canManage: boolean;
}

/** What closing says: the action chosen, which the page then opens; nothing when just closed. */
export type ProductDetailsOutcome = 'edit' | 'duplicate' | undefined;

/** What a code reads before the carry-over has given the product one. */
const NO_CODE = '-';

/**
 * One product in full (issue #139), opened by clicking its row in the product tree and read
 * straight off the tree's data (no request): its full name, its own name and code, its full code,
 * the folder it is filed in, and its components in order, each with its materials.
 *
 * It only shows; a writer chooses «ویرایش» or «تعریف محصول مشابه», which close it with
 * `'edit'` / `'duplicate'`, and the page opens the same form its row menu does — so every rule of
 * editing and of defining a similar product holds unchanged. The head has no close button: the
 * footer's «بستن» is the one control of that name.
 */
@Component({
  selector: 'app-product-details-dialog',
  imports: [DialogHead, Icon, MatButton, MatDialogActions, MatDialogContent, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="جزئیات محصول" [showClose]="false" />

    <!-- Focusable: a long composition makes it scroll, and nothing in it takes focus. -->
    <mat-dialog-content class="stack" tabindex="0">
      <dl class="detail-fields">
        <div class="detail-fields__tile detail-fields__tile--wide stack stack--hair">
          <dt>نام کامل</dt>
          <dd class="detail-fields__value">{{ product.fullName }}</dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>نام</dt>
          <dd class="detail-fields__value">{{ product.name || noCode }}</dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>کد</dt>
          <dd class="detail-fields__value">
            <bdi class="cell-id">{{ product.code ?? noCode }}</bdi>
          </dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>کد کامل</dt>
          <dd class="detail-fields__value">
            <bdi class="cell-id" dir="ltr">{{ product.fullCode ?? noCode }}</bdi>
          </dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>پوشه</dt>
          <dd class="detail-fields__value">{{ data.folderName ?? 'ریشه' }}</dd>
        </div>
      </dl>

      <section class="stack stack--tight" aria-labelledby="product-details-components">
        <h3 id="product-details-components" class="components__heading">اجزا</h3>
        <ol class="components" aria-label="اجزای محصول">
          @for (component of product.components; track component.id) {
            <li class="components__item">
              <span class="components__name">{{ component.name }}</span
              >&ngsp;<span class="components__materials"
                >مواد اولیه: {{ materialsOf(component) }}</span
              >
            </li>
          }
        </ol>
      </section>
    </mat-dialog-content>

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" (click)="close(undefined)">
        <mat-icon appIcon="close" />بستن
      </button>
      @if (data.canManage) {
        <button matButton="outlined" type="button" (click)="close('duplicate')">
          <mat-icon appIcon="duplicate" />تعریف محصول مشابه
        </button>
      }
      @if (data.canManage) {
        <button matButton="filled" type="button" (click)="close('edit')">
          <mat-icon appIcon="edit" />ویرایش
        </button>
      }
    </mat-dialog-actions>
  `,
  styleUrl: './product-details-dialog.scss',
})
export class ProductDetailsDialog {
  private readonly dialogRef = inject(MatDialogRef<ProductDetailsDialog, ProductDetailsOutcome>);
  protected readonly data = inject<ProductDetailsDialogData>(MAT_DIALOG_DATA);

  protected readonly product = this.data.product;
  protected readonly noCode = NO_CODE;

  protected materialsOf(component: AppProductComponent): string {
    return component.materials.length === 0
      ? NO_CODE
      : component.materials.map((material) => material.name).join('، ');
  }

  protected close(outcome: ProductDetailsOutcome): void {
    this.dialogRef.close(outcome);
  }
}
