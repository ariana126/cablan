import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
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
  AppComponent as AppComponentRecord,
  ComponentsGateway,
} from '../../core/components/components-gateway';
import { matchesSearch } from '../../core/i18n/search-normalizer';
import {
  canManageManufacturingInstructions,
  canManageStandardBoms,
} from '../../core/identity/permissions';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import {
  AppManufacturingInstruction,
  ManufacturingInstructionsGateway,
} from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppMaterial, MaterialsGateway } from '../../core/materials/materials-gateway';
import { AppProduct, ProductsGateway } from '../../core/products/products-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { TableSearch } from '../../ui/table-search/table-search';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { StandardBomFormDialog } from '../standard-boms/standard-bom-form-dialog';
import { ConfirmDeleteMiDialog } from './confirm-delete-mi-dialog';
import { MiFormDialog, MiFormDialogData } from './mi-form-dialog';
import { registerMi } from './mi-offers';

const COLUMNS = ['miCode', 'productName', 'productCode', 'standardLength', 'actions'];

/**
 * `/manufacturing-instructions` — «مدیریت روش‌های تولید (MI)» (MI design): every MI by MI code, its
 * product (full name and code) and standard length, searched by MI code or product. Writers register
 * one («افزودن روش تولید (MI)»), and each row's «عملیات بیشتر برای <MI code>» menu edits it, deletes it,
 * starts a similar one, and defines a standard BOM for it. A registration offers the MI's standard
 * BOM straight away.
 */
@Component({
  selector: 'app-manufacturing-instructions-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    MatButton,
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
    MatTable,
    PageHeader,
    PersianNumberPipe,
    RowsPaginator,
    TableSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="مدیریت روش‌های تولید (MI)"
        description="برای هر گونه از محصول: کد MI، متراژ استاندارد و اجزا و مواد اولیه"
      >
        @if (canManage()) {
          <button
            pageHeaderActions
            matButton="filled"
            type="button"
            [disabled]="catalogLoading()"
            (click)="openCreateDialog()"
            #addButton
          >
            <mat-icon appIcon="add" />افزودن روش تولید (MI)
          </button>
        }
      </app-page-header>

      <app-data-sheet
        heading="فهرست روش‌های تولید (MI)"
        [count]="misResource.isLoading() || misResource.error() ? null : rows().length"
        [loading]="misResource.isLoading()"
        loadingLabel="در حال بارگذاری فهرست روش‌های تولید"
      >
        @if (all().length > 0) {
          <app-table-search sheetSearch label="جستجوی کد MI یا محصول" [(value)]="query" />
        }

        @if (misResource.status() === 'loading') {
          <!-- The sheet's progress bar says it. -->
        } @else if (forbidden()) {
          <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
        } @else if (misResource.error()) {
          <app-error-banner
            message="فهرست روش‌های تولید بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="misResource.reload()"
          />
        } @else if (all().length === 0) {
          <app-empty-state message="هیچ روش تولیدی ثبت نشده است." />
        } @else if (rows().length === 0) {
          <app-empty-state
            message="روش تولیدی با این جستجو یافت نشد."
            actionLabel="پاک کردن جستجو"
            (action)="query.set('')"
          />
        } @else {
          <table mat-table class="table--labelled-title" [dataSource]="paged.pageRows()">
            <ng-container matColumnDef="miCode">
              <th mat-header-cell *matHeaderCellDef>کد MI</th>
              <td mat-cell *matCellDef="let mi" class="cell-id">{{ mi.miCode }}</td>
            </ng-container>

            <ng-container matColumnDef="productName">
              <th mat-header-cell *matHeaderCellDef>محصول</th>
              <td mat-cell *matCellDef="let mi">{{ mi.productName }}</td>
            </ng-container>

            <ng-container matColumnDef="productCode">
              <th mat-header-cell *matHeaderCellDef>کد محصول</th>
              <td mat-cell *matCellDef="let mi" class="cell-id">{{ mi.productCode ?? '-' }}</td>
            </ng-container>

            <ng-container matColumnDef="standardLength">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">متراژ استاندارد</span>
              </th>
              <td mat-cell *matCellDef="let mi">
                <span class="cell-end">{{ mi.standardLength | persianNumber }}</span>
              </td>
            </ng-container>

            <ng-container matColumnDef="actions" stickyEnd>
              <th mat-header-cell *matHeaderCellDef>
                <span class="visually-hidden">عملیات</span>
              </th>
              <td mat-cell *matCellDef="let mi">
                @if (canManage()) {
                  <div class="cell-actions">
                    <button
                      matIconButton
                      class="icon-button--small"
                      type="button"
                      [attr.aria-label]="'عملیات بیشتر برای ' + mi.miCode"
                      [disabled]="catalogLoading()"
                      [matMenuTriggerFor]="rowMenu"
                      [matMenuTriggerData]="{ mi }"
                      (click)="rememberMenuTrigger($event)"
                    >
                      <mat-icon appIcon="more" />
                    </button>
                  </div>
                }
              </td>
            </ng-container>

            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let row; columns: columns"></tr>
          </table>
        }

        <app-rows-paginator sheetFooter [rows]="paged" />
      </app-data-sheet>

      <mat-menu #rowMenu="matMenu">
        <ng-template matMenuContent let-mi="mi">
          <button mat-menu-item type="button" (click)="openEditDialog(mi)">
            <mat-icon appIcon="edit" /><span>ویرایش</span>
          </button>
          <button mat-menu-item type="button" (click)="openCreateDialog(mi)">
            <mat-icon appIcon="duplicate" /><span>تعریف روش تولید (MI) مشابه</span>
          </button>
          @if (canManageStandardBoms()) {
            <button mat-menu-item type="button" (click)="openStandardBomDialog(mi)">
              <mat-icon appIcon="verified" /><span>تعریف آنالیز استاندارد</span>
            </button>
          }
          <mat-divider />
          <button
            mat-menu-item
            class="menu-item--danger"
            type="button"
            (click)="openDeleteDialog(mi)"
          >
            <mat-icon appIcon="delete" /><span>حذف</span>
          </button>
        </ng-template>
      </mat-menu>
    </div>
  `,
  styleUrl: './manufacturing-instructions-page.scss',
})
export class ManufacturingInstructionsPage {
  private readonly gateway = inject(ManufacturingInstructionsGateway);
  private readonly productsGateway = inject(ProductsGateway);
  private readonly componentsGateway = inject(ComponentsGateway);
  private readonly materialsGateway = inject(MaterialsGateway);
  private readonly dialog = inject(MatDialog);
  private readonly currentUser = inject(CurrentUserStore);

  protected readonly columns = COLUMNS;

  /** Where focus goes once a deleted MI's row, and its menu button, are gone. */
  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });

  protected readonly canManage = computed(() =>
    canManageManufacturingInstructions(this.currentUser.role()),
  );
  protected readonly canManageStandardBoms = computed(() =>
    canManageStandardBoms(this.currentUser.role()),
  );

  protected readonly misResource = rxResource({
    stream: () => this.gateway.list(),
    defaultValue: [] as AppManufacturingInstruction[],
  });

  /** What the form picks from — read only for a writer, who is the one to open it. */
  private readonly productsResource = rxResource({
    params: () => (this.canManage() ? true : undefined),
    stream: () => this.productsGateway.list(),
    defaultValue: [] as AppProduct[],
  });
  private readonly componentsResource = rxResource({
    params: () => (this.canManage() ? true : undefined),
    stream: () => this.componentsGateway.list(),
    defaultValue: [] as AppComponentRecord[],
  });
  private readonly materialsResource = rxResource({
    params: () => (this.canManage() ? true : undefined),
    stream: () => this.materialsGateway.list(),
    defaultValue: [] as AppMaterial[],
  });

  /** The form opens only once its pickers have something to offer. */
  protected readonly catalogLoading = computed(
    () =>
      this.productsResource.isLoading() ||
      this.componentsResource.isLoading() ||
      this.materialsResource.isLoading(),
  );

  protected readonly query = signal('');

  protected readonly all = computed<AppManufacturingInstruction[]>(() =>
    this.misResource.hasValue() ? this.misResource.value() : [],
  );

  /** Every MI whose code or product's full name or code holds the search. */
  protected readonly rows = computed<AppManufacturingInstruction[]>(() => {
    const query = this.query();
    return this.all().filter(
      (mi) =>
        matchesSearch(mi.miCode, query) ||
        matchesSearch(mi.productName, query) ||
        matchesSearch(mi.productCode ?? '', query),
    );
  });

  /** The page of those rows the table shows; a new search starts again from the first. */
  protected readonly paged = new PagedRows(this.rows, this.query);

  protected readonly forbidden = computed(() => {
    const error = this.misResource.error();
    return error instanceof HttpErrorResponse && error.status === 403;
  });

  /** The row's «عملیات بیشتر» button, kept from its click — the menu item is gone by the time a
   * dialog it opened closes, so focus returns here. */
  private menuTrigger: HTMLElement | undefined;

  protected rememberMenuTrigger(event: Event): void {
    this.menuTrigger = event.currentTarget as HTMLElement;
  }

  private catalog(): Pick<MiFormDialogData, 'products' | 'components' | 'materials'> {
    return {
      products: this.productsResource.value(),
      components: this.componentsResource.value(),
      materials: this.materialsResource.value(),
    };
  }

  /** «افزودن روش تولید (MI)», or «تعریف روش تولید (MI) مشابه» (`source`): a registration, then the offer of
   * its standard BOM. */
  protected openCreateDialog(source?: AppManufacturingInstruction): void {
    registerMi(
      this.dialog,
      { mode: 'create', ...(source ? { source } : {}), ...this.catalog() },
      this.canManageStandardBoms(),
      source ? this.menuTrigger : undefined,
    ).subscribe((registered) => {
      if (registered !== undefined) {
        this.misResource.reload();
      }
    });
  }

  protected openEditDialog(mi: AppManufacturingInstruction): void {
    this.dialog
      .open(MiFormDialog, {
        data: { mode: 'edit', mi, ...this.catalog() },
        restoreFocus: this.menuTrigger,
      })
      .afterClosed()
      .subscribe((saved) => {
        if (saved === true) {
          this.misResource.reload();
        }
      });
  }

  protected openDeleteDialog(mi: AppManufacturingInstruction): void {
    this.dialog
      .open(ConfirmDeleteMiDialog, { data: { mi }, restoreFocus: this.menuTrigger })
      .afterClosed()
      .subscribe((deleted) => {
        if (deleted === true) {
          this.misResource.reload();
          this.addButton()?.nativeElement.focus();
        }
      });
  }

  /** «تعریف آنالیز استاندارد»: a standard BOM for this MI, the MI fixed in the form. */
  protected openStandardBomDialog(mi: AppManufacturingInstruction): void {
    this.dialog
      .open(StandardBomFormDialog, {
        data: { mode: 'create', mis: [mi], lockedMiId: mi.id },
        restoreFocus: this.menuTrigger,
      })
      .afterClosed()
      .subscribe((saved) => {
        if (saved === true) {
          this.misResource.reload();
        }
      });
  }
}
