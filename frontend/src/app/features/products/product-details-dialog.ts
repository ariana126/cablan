import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';

import {
  AppManufacturingInstruction,
  ManufacturingInstructionsGateway,
} from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';

const MI_COLUMNS = ['miCode', 'standardLength'];

export interface ProductDetailsDialogData {
  readonly product: AppProduct;
  /** The full name of the folder it is filed in — `null` at the root. */
  readonly folderName: string | null;
  /** Whether «ویرایش» and «تعریف محصول مشابه» are offered (`canManageProducts`). */
  readonly canManage: boolean;
}

/** What closing says: the action chosen, which the page then opens; nothing when just closed. */
export type ProductDetailsOutcome = 'edit' | 'duplicate' | undefined;

/** What a missing code, name or family reads. */
const NOT_SET = '-';

/**
 * One product in full (issue #139), opened by clicking its row in the product tree: its full name,
 * its own name and code, its full code, the folder it is filed in, its family and its values
 * (issue #149), read off the tree's data —
 * then its MIs (MI design), each MI code with its standard length, read with
 * `GET /manufacturing-instructions?productId=`.
 *
 * It only shows; a writer chooses «ویرایش» or «تعریف محصول مشابه», which close it with
 * `'edit'` / `'duplicate'`, and the page opens the same form its row menu does — so every rule of
 * editing and of defining a similar product holds unchanged. The head has no close button: the
 * footer's «بستن» is the one control of that name.
 */
@Component({
  selector: 'app-product-details-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    Icon,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDialogActions,
    MatDialogContent,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatTable,
    PersianNumberPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="جزئیات محصول" [showClose]="false" />

    <!-- Focusable: a long list of MIs makes it scroll, and nothing in it takes focus. -->
    <mat-dialog-content class="stack" tabindex="0">
      <dl class="detail-fields">
        <div class="detail-fields__tile detail-fields__tile--wide stack stack--hair">
          <dt>نام کامل</dt>
          <dd class="detail-fields__value">{{ product.fullName }}</dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>نام</dt>
          <dd class="detail-fields__value">{{ product.name || notSet }}</dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>کد</dt>
          <dd class="detail-fields__value">
            <bdi class="cell-id">{{ product.code ?? notSet }}</bdi>
          </dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>کد کامل</dt>
          <dd class="detail-fields__value">
            <bdi class="cell-id" dir="ltr">{{ product.fullCode ?? notSet }}</bdi>
          </dd>
        </div>
        <div class="detail-fields__tile stack stack--hair">
          <dt>پوشه</dt>
          <dd class="detail-fields__value">{{ data.folderName ?? 'ریشه' }}</dd>
        </div>
        <div class="detail-fields__tile detail-fields__tile--wide stack stack--hair">
          <dt>خانواده محصول</dt>
          <dd class="detail-fields__value">{{ product.familyName ?? notSet }}</dd>
        </div>
        @for (attribute of product.attributes; track attribute.attributeId) {
          <div class="detail-fields__tile stack stack--hair">
            <dt>{{ attribute.attributeName }}</dt>
            <dd class="detail-fields__value">{{ attribute.valueName }}</dd>
          </div>
        }
      </dl>

      <section class="stack stack--tight" aria-labelledby="product-details-mis">
        <h3 id="product-details-mis" class="mis__heading">روش‌های تولید</h3>
        @if (misResource.isLoading()) {
          <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری روش‌های تولید" />
        } @else if (misResource.error()) {
          <app-error-banner
            message="روش‌های تولید این محصول بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="misResource.reload()"
          />
        } @else if (mis().length === 0) {
          <p class="mis__none">برای این محصول هنوز روش تولیدی تعریف نشده است.</p>
        } @else {
          <table mat-table class="mis" [dataSource]="mis()" aria-label="روش‌های تولید">
            <ng-container matColumnDef="miCode">
              <th mat-header-cell *matHeaderCellDef>کد MI</th>
              <td mat-cell *matCellDef="let mi" class="cell-id">{{ mi.miCode }}</td>
            </ng-container>
            <ng-container matColumnDef="standardLength">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">متراژ استاندارد</span>
              </th>
              <td mat-cell *matCellDef="let mi">
                <span class="cell-end">{{ mi.standardLength | persianNumber }}</span>
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="miColumns"></tr>
            <tr mat-row *matRowDef="let row; columns: miColumns"></tr>
          </table>
        }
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
  private readonly misGateway = inject(ManufacturingInstructionsGateway);

  protected readonly product = this.data.product;
  protected readonly notSet = NOT_SET;

  protected readonly miColumns = MI_COLUMNS;

  protected readonly misResource = rxResource({
    stream: () => this.misGateway.list(this.product.id),
    defaultValue: [] as AppManufacturingInstruction[],
  });

  protected readonly mis = computed(() =>
    this.misResource.hasValue() ? this.misResource.value() : [],
  );

  protected close(outcome: ProductDetailsOutcome): void {
    this.dialogRef.close(outcome);
  }
}
