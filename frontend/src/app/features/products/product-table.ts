import { ChangeDetectionStrategy, Component, inject, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatSort, MatSortHeader, Sort } from '@angular/material/sort';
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
import { RouterLink } from '@angular/router';

import {
  isUnclassified,
  ProductRow,
  ProductSort,
  ProductSortColumn,
} from '../../core/products/product-list';
import { PATH_SEPARATOR } from '../../core/products/product-tree';
import { AppProduct } from '../../core/products/products-gateway';
import { CopyId } from '../../ui/copy-id-button/copy-id';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { TypeTag } from '../../ui/type-tag/type-tag';
import { ProductCode } from './product-code';
import { ProductMark } from './product-list-store';

/** What a row's menu asks for, and the element a dialog opened for it returns focus to. */
export interface ProductRowAction {
  readonly kind: 'edit' | 'duplicate' | 'delete';
  readonly product: AppProduct;
  readonly trigger: HTMLElement;
}

/**
 * One page of the product list (issue #151). A row's name links to the product's page and its hit
 * area is the whole row; the row's menu stands above it.
 */
@Component({
  selector: 'app-product-table',
  imports: [
    Icon,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDivider,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatIconButton,
    MatMenu,
    MatMenuContent,
    MatMenuItem,
    MatMenuTrigger,
    MatRow,
    MatRowDef,
    MatSort,
    MatSortHeader,
    MatTable,
    PersianNumberPipe,
    ProductCode,
    RouterLink,
    TypeTag,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <table
      mat-table
      matSort
      matSortDisableClear
      aria-label="فهرست محصولات"
      [dataSource]="rows()"
      [trackBy]="trackById"
      [matSortActive]="sort().active"
      [matSortDirection]="sort().direction"
      (matSortChange)="onSort($event)"
    >
      <ng-container matColumnDef="fullName">
        <th mat-header-cell *matHeaderCellDef mat-sort-header>نام محصول</th>
        <td mat-cell *matCellDef="let row">
          <div class="product-row__name">
            <a class="product-row__link" [routerLink]="['/products', row.product.id]">{{
              row.product.fullName
            }}</a>
            @if (isUnclassified(row.product)) {
              <app-type-tag label="طبقه‌بندی‌نشده" />
            } @else {
              <span class="product-row__path">{{ row.path.join(separator) }}</span>
            }
            @if (mark()?.productId === row.product.id) {
              <span class="product-row__mark">
                <mat-icon class="icon--small" appIcon="check-circle" />
                {{ mark()?.change === 'registered' ? 'تازه ثبت شد' : 'ویرایش شد' }}
              </span>
            }
          </div>
        </td>
      </ng-container>

      <ng-container matColumnDef="fullCode">
        <th mat-header-cell *matHeaderCellDef mat-sort-header>کد کامل</th>
        <td mat-cell *matCellDef="let row">
          <app-product-code [code]="row.product.fullCode" />
        </td>
      </ng-container>

      <ng-container matColumnDef="miCount">
        <th mat-header-cell *matHeaderCellDef mat-sort-header>تعداد روش تولید (MI)</th>
        <td mat-cell *matCellDef="let row">
          <!-- MIs that could not be read are not "none". -->
          @if (row.miCodes; as miCodes) {
            {{ miCodes.length | persianNumber }}
          } @else {
            <span class="product-row__unknown">نامشخص</span>
          }
        </td>
      </ng-container>

      <ng-container matColumnDef="actions">
        <th mat-header-cell *matHeaderCellDef>
          <span class="visually-hidden">عملیات</span>
        </th>
        <td mat-cell *matCellDef="let row" class="product-row__actions">
          <div class="cell-actions">
            <button
              matIconButton
              class="icon-button--small"
              type="button"
              [attr.aria-label]="'گزینه‌های ' + row.product.fullName"
              [matMenuTriggerFor]="rowMenu"
              [matMenuTriggerData]="{ product: row.product }"
              (click)="menuTrigger = $any($event.currentTarget)"
            >
              <mat-icon appIcon="more" />
            </button>
          </div>
        </td>
      </ng-container>

      <tr mat-header-row *matHeaderRowDef="columns"></tr>
      <tr
        mat-row
        *matRowDef="let row; columns: columns"
        [class.product-row--marked]="mark()?.productId === row.product.id"
      ></tr>
    </table>

    <mat-menu #rowMenu="matMenu">
      <ng-template matMenuContent let-product="product">
        <a mat-menu-item [routerLink]="['/products', product.id]">
          <mat-icon appIcon="details" /><span>مشاهده جزئیات</span>
        </a>
        @if (canManage()) {
          <button mat-menu-item type="button" (click)="act('edit', product)">
            <mat-icon appIcon="edit" /><span>ویرایش</span>
          </button>
          <button mat-menu-item type="button" (click)="act('duplicate', product)">
            <mat-icon appIcon="duplicate" /><span>تعریف محصول مشابه</span>
          </button>
        }
        <button mat-menu-item type="button" (click)="copyId.copy(product.id)">
          <mat-icon appIcon="document" /><span>کپی شناسه</span>
        </button>
        @if (canManage()) {
          <mat-divider />
          <button
            mat-menu-item
            class="menu-item--danger"
            type="button"
            (click)="act('delete', product)"
          >
            <mat-icon appIcon="delete" /><span>حذف</span>
          </button>
        }
      </ng-template>
    </mat-menu>
  `,
  styleUrl: './product-table.scss',
})
export class ProductTable {
  protected readonly copyId = inject(CopyId);

  readonly rows = input.required<readonly ProductRow[]>();
  readonly sort = input.required<ProductSort>();
  readonly mark = input<ProductMark>();
  readonly canManage = input.required<boolean>();

  readonly sorted = output<ProductSort>();
  readonly action = output<ProductRowAction>();

  protected readonly columns = ['fullName', 'fullCode', 'miCount', 'actions'];
  protected readonly separator = PATH_SEPARATOR;
  protected readonly isUnclassified = isUnclassified;
  protected readonly trackById = (_index: number, { product }: ProductRow): string => product.id;

  /** Kept from the click: the menu item is gone by the time a dialog it opened closes. */
  protected menuTrigger: HTMLElement | undefined;

  protected onSort({ active, direction }: Sort): void {
    this.sorted.emit({
      active: active as ProductSortColumn,
      direction: direction === 'desc' ? 'desc' : 'asc',
    });
  }

  protected act(kind: ProductRowAction['kind'], product: AppProduct): void {
    this.action.emit({ kind, product, trigger: this.menuTrigger! });
  }
}
