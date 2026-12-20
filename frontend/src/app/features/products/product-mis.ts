import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
} from '@angular/material/expansion';
import { MatIcon } from '@angular/material/icon';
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

import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import {
  canManageManufacturingInstructions,
  canManageStandardBoms,
} from '../../core/identity/permissions';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppProduct } from '../../core/products/products-gateway';
import { AppStandardBom } from '../../core/standard-boms/standard-boms-gateway';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { ConfirmDeleteMiDialog } from '../manufacturing-instructions/confirm-delete-mi-dialog';
import { MiFormDialog } from '../manufacturing-instructions/mi-form-dialog';
import { registerMi } from '../manufacturing-instructions/mi-offers';
import { StandardBomFormDialog } from '../standard-boms/standard-bom-form-dialog';
import { ActiveFlag } from './active-flag';
import { ProductActions } from './product-actions';

/**
 * «روش‌های تولید (MI)» of one product: each MI opens in place with its composition, in its defined order,
 * and its standard BOMs. Writing goes through the same dialogs as the MI page, the product fixed.
 */
@Component({
  selector: 'app-product-mis',
  imports: [
    ActiveFlag,
    Icon,
    MatAccordion,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatExpansionPanel,
    MatExpansionPanelContent,
    MatExpansionPanelHeader,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatRow,
    MatRowDef,
    MatTable,
    PersianNumberPipe,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (canManage()) {
      <div>
        <button
          #defineButton
          matButton="filled"
          type="button"
          [disabled]="actions.catalogLoading()"
          (click)="define()"
        >
          <mat-icon appIcon="add" />افزودن روش تولید (MI)
        </button>
      </div>
    }

    @if (mis().length === 0) {
      <p class="none">برای این محصول هنوز روش تولیدی تعریف نشده است.</p>
    } @else {
      <mat-accordion class="records" multi>
        @for (mi of mis(); track mi.id) {
          <mat-expansion-panel>
            <mat-expansion-panel-header>
              <span class="record-head">
                <span class="record-head__name cell-id">{{ mi.miCode }}</span
                >&ngsp;<span>متراژ استاندارد: {{ mi.standardLength | persianNumber }} متر</span
                >&ngsp;<span>{{ mi.standardBomCount | persianNumber }} آنالیز استاندارد</span>
              </span>
            </mat-expansion-panel-header>

            <ng-template matExpansionPanelContent>
              <div class="record-body">
                <div class="record-table" appStackedTable>
                  <table
                    mat-table
                    [dataSource]="mi.components"
                    [attr.aria-label]="'اجزای روش تولید ' + mi.miCode"
                  >
                    <ng-container matColumnDef="component">
                      <th mat-header-cell *matHeaderCellDef>جز</th>
                      <td mat-cell *matCellDef="let component">{{ component.name }}</td>
                    </ng-container>
                    <ng-container matColumnDef="materials">
                      <th mat-header-cell *matHeaderCellDef>مواد اولیه</th>
                      <td mat-cell *matCellDef="let component">{{ materialNames(component) }}</td>
                    </ng-container>
                    <tr mat-header-row *matHeaderRowDef="compositionColumns"></tr>
                    <tr mat-row *matRowDef="let row; columns: compositionColumns"></tr>
                  </table>
                </div>

                @if (standardBomsOf(mi); as standardBoms) {
                  @if (standardBoms.length === 0) {
                    <p class="none">برای این روش تولید هنوز آنالیز استانداردی تعریف نشده است.</p>
                  } @else {
                    <div class="record-table" appStackedTable>
                      <table
                        mat-table
                        class="table--labelled-title"
                        [dataSource]="standardBoms"
                        [attr.aria-label]="'آنالیزهای استاندارد ' + mi.miCode"
                      >
                        <ng-container matColumnDef="registeredAt">
                          <th mat-header-cell *matHeaderCellDef>آنالیز استاندارد ثبت شده در</th>
                          <td mat-cell *matCellDef="let bom">{{ dateTime(bom.registeredAt) }}</td>
                        </ng-container>
                        <ng-container matColumnDef="isCurrent">
                          <th mat-header-cell *matHeaderCellDef>جاری</th>
                          <td mat-cell *matCellDef="let bom">{{ bom.isCurrent ? 'جاری' : '-' }}</td>
                        </ng-container>
                        <ng-container matColumnDef="active">
                          <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                          <td mat-cell *matCellDef="let bom">
                            <app-active-flag [active]="bom.active" />
                          </td>
                        </ng-container>
                        <tr mat-header-row *matHeaderRowDef="bomColumns"></tr>
                        <tr mat-row *matRowDef="let row; columns: bomColumns"></tr>
                      </table>
                    </div>
                  }
                } @else {
                  <p class="none">آنالیزهای استاندارد بارگذاری نشد.</p>
                }

                @if (canManage()) {
                  <div
                    class="record-actions"
                    role="group"
                    [attr.aria-label]="'عملیات روش تولید ' + mi.miCode"
                  >
                    <button
                      matButton="outlined"
                      type="button"
                      [disabled]="actions.catalogLoading()"
                      (click)="edit(mi)"
                    >
                      <mat-icon appIcon="edit" />ویرایش
                    </button>
                    <button
                      matButton="outlined"
                      type="button"
                      [disabled]="actions.catalogLoading()"
                      (click)="define(mi)"
                    >
                      <mat-icon appIcon="duplicate" />تعریف روش تولید (MI) مشابه
                    </button>
                    @if (canManageStandardBoms()) {
                      <button matButton="outlined" type="button" (click)="defineStandardBom(mi)">
                        <mat-icon appIcon="verified" />تعریف آنالیز استاندارد
                      </button>
                    }
                    <button matButton class="button--danger" type="button" (click)="delete(mi)">
                      <mat-icon appIcon="delete" />حذف
                    </button>
                  </div>
                }
              </div>
            </ng-template>
          </mat-expansion-panel>
        }
      </mat-accordion>
    }
  `,
  styleUrl: './product-records.scss',
})
export class ProductMis {
  private readonly dialog = inject(MatDialog);
  private readonly currentUser = inject(CurrentUserStore);
  protected readonly actions = inject(ProductActions);

  readonly product = input.required<AppProduct>();
  /** Every product, for the form's product picker — an MI's product can be corrected. */
  readonly products = input.required<readonly AppProduct[]>();
  readonly mis = input.required<readonly AppManufacturingInstruction[]>();
  /** Oldest first; `undefined` when they could not be read. */
  readonly standardBoms = input.required<readonly AppStandardBom[] | undefined>();

  /** Something was written: the page re-reads. */
  readonly changed = output<void>();

  private readonly defineButton = viewChild('defineButton', { read: ElementRef<HTMLElement> });

  protected readonly canManage = computed(() =>
    canManageManufacturingInstructions(this.currentUser.role()),
  );
  protected readonly canManageStandardBoms = computed(() =>
    canManageStandardBoms(this.currentUser.role()),
  );

  protected readonly compositionColumns = ['component', 'materials'];
  protected readonly bomColumns = ['registeredAt', 'isCurrent', 'active'];
  protected readonly dateTime = formatTehranJalaliDateTime;

  protected materialNames({
    materials,
  }: AppManufacturingInstruction['components'][number]): string {
    return materials.map(({ name }) => name).join('، ');
  }

  protected standardBomsOf(mi: AppManufacturingInstruction): AppStandardBom[] | undefined {
    return this.standardBoms()?.filter((bom) => bom.manufacturingInstructionId === mi.id);
  }

  /** «افزودن روش تولید (MI)», or a similar one to `source`; its standard BOM is offered next. */
  protected define(source?: AppManufacturingInstruction): void {
    registerMi(
      this.dialog,
      {
        mode: 'create',
        lockedProductId: this.product().id,
        ...(source ? { source } : {}),
        ...this.catalog(),
      },
      this.canManageStandardBoms(),
      undefined,
      () => this.changed.emit(),
    ).subscribe((registered) => {
      if (registered !== undefined) {
        this.changed.emit();
      }
    });
  }

  protected edit(mi: AppManufacturingInstruction): void {
    this.dialog
      .open(MiFormDialog, { data: { mode: 'edit', mi, ...this.catalog() } })
      .afterClosed()
      .subscribe((saved) => this.onClosed(saved));
  }

  protected defineStandardBom(mi: AppManufacturingInstruction): void {
    this.dialog
      .open(StandardBomFormDialog, { data: { mode: 'create', mis: [mi], lockedMiId: mi.id } })
      .afterClosed()
      .subscribe((saved) => this.onClosed(saved));
  }

  protected delete(mi: AppManufacturingInstruction): void {
    this.dialog
      .open(ConfirmDeleteMiDialog, { data: { mi } })
      .afterClosed()
      .subscribe((deleted) => {
        this.onClosed(deleted);
        if (deleted === true) {
          // Its own button goes with the panel.
          this.defineButton()?.nativeElement.focus();
        }
      });
  }

  private onClosed(saved: unknown): void {
    if (saved === true) {
      this.changed.emit();
    }
  }

  private catalog() {
    return { products: [...this.products()], ...this.actions.catalog() };
  }
}
