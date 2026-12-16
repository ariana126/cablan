import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  output,
  signal,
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
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatOption, MatSelect } from '@angular/material/select';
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
import { canManageStandardBoms } from '../../core/identity/permissions';
import { AppManufacturingInstruction } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { AppStandardBom } from '../../core/standard-boms/standard-boms-gateway';
import { CopyId } from '../../ui/copy-id-button/copy-id';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { ConfirmDeleteStandardBomDialog } from '../standard-boms/confirm-delete-standard-bom-dialog';
import {
  StandardBomFormDialog,
  StandardBomFormDialogData,
} from '../standard-boms/standard-bom-form-dialog';
import { ActiveFlag } from './active-flag';

/** What the MI filter reads for no choice. */
const EVERY_MI = '';

interface Weight {
  readonly component: string;
  readonly material: string;
  readonly weight: number;
}

/**
 * «آنالیزهای استاندارد» of one product: those of all its MIs, or of one, each opening in place with
 * its weights. «جاری» (its MI's newest) and «فعال» (the sales unit's) are two different things, so
 * each has a mark of its own.
 */
@Component({
  selector: 'app-product-standard-boms',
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
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatLabel,
    MatOption,
    MatRow,
    MatRowDef,
    MatSelect,
    MatTable,
    PersianNumberPipe,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (mis().length === 0) {
      <p class="none">
        برای این محصول هنوز روش تولیدی تعریف نشده است؛ آنالیز استاندارد برای یک روش تولید تعریف
        می‌شود.
      </p>
    } @else {
      <div class="records-bar">
        <mat-form-field appearance="outline" subscriptSizing="dynamic">
          <mat-label>کد MI</mat-label>
          <mat-select [value]="miId()" (selectionChange)="chosenMi.set($event.value)">
            <mat-option [value]="everyMi">همه</mat-option>
            @for (mi of mis(); track mi.id) {
              <mat-option [value]="mi.id">{{ mi.miCode }}</mat-option>
            }
          </mat-select>
        </mat-form-field>
        @if (canManage()) {
          <button #defineButton matButton="filled" type="button" (click)="define()">
            <mat-icon appIcon="add" />تعریف آنالیز استاندارد
          </button>
        }
      </div>

      @if (shown().length === 0) {
        <p class="none">هنوز آنالیز استانداردی تعریف نشده است.</p>
      } @else {
        <mat-accordion class="records" multi>
          @for (bom of shown(); track bom.id) {
            <mat-expansion-panel>
              <mat-expansion-panel-header>
                <span class="record-head">
                  <span class="record-head__name standard-bom__mi-code cell-id">{{
                    bom.miCode
                  }}</span
                  >&ngsp;<span class="standard-bom__registered-at">{{
                    dateTime(bom.registeredAt)
                  }}</span
                  >&ngsp;
                  @if (bom.isCurrent) {
                    <span class="standard-bom__current">جاری</span>&ngsp;
                  }
                  <app-active-flag class="standard-bom__active" [active]="bom.active" />
                </span>
              </mat-expansion-panel-header>

              <ng-template matExpansionPanelContent>
                <div class="record-body">
                  <div class="record-table" appStackedTable>
                    <table
                      mat-table
                      [dataSource]="weightsOf(bom)"
                      [attr.aria-label]="
                        'وزن‌های آنالیز استاندارد ' + bom.miCode + ' ' + dateTime(bom.registeredAt)
                      "
                    >
                      <ng-container matColumnDef="component">
                        <th mat-header-cell *matHeaderCellDef>جز</th>
                        <td mat-cell *matCellDef="let row">{{ row.component }}</td>
                      </ng-container>
                      <ng-container matColumnDef="material">
                        <th mat-header-cell *matHeaderCellDef>مواد اولیه</th>
                        <td mat-cell *matCellDef="let row">{{ row.material }}</td>
                      </ng-container>
                      <ng-container matColumnDef="weight">
                        <th mat-header-cell *matHeaderCellDef>
                          <span class="cell-end">وزن استاندارد (گرم)</span>
                        </th>
                        <td mat-cell *matCellDef="let row">
                          <span class="cell-end">{{ row.weight | persianNumber }}</span>
                        </td>
                      </ng-container>
                      <tr mat-header-row *matHeaderRowDef="columns"></tr>
                      <tr mat-row *matRowDef="let row; columns: columns"></tr>
                    </table>
                  </div>

                  <p class="description"><strong>توضیحات:</strong> {{ bom.description || '-' }}</p>

                  <div
                    class="record-actions"
                    role="group"
                    [attr.aria-label]="
                      'عملیات آنالیز استاندارد ' + bom.miCode + ' ' + dateTime(bom.registeredAt)
                    "
                  >
                    @if (canManage()) {
                      <button
                        matButton="outlined"
                        type="button"
                        (click)="open({ mode: 'edit', standardBom: bom })"
                      >
                        <mat-icon appIcon="edit" />ویرایش
                      </button>
                      <button
                        matButton="outlined"
                        type="button"
                        (click)="open({ mode: 'create', mis: [], source: bom })"
                      >
                        <mat-icon appIcon="duplicate" />تعریف آنالیز مشابه
                      </button>
                    }
                    <button matButton="outlined" type="button" (click)="copyId.copy(bom.id)">
                      <mat-icon appIcon="document" />کپی شناسه
                    </button>
                    @if (canManage()) {
                      <button matButton class="button--danger" type="button" (click)="delete(bom)">
                        <mat-icon appIcon="delete" />حذف
                      </button>
                    }
                  </div>
                </div>
              </ng-template>
            </mat-expansion-panel>
          }
        </mat-accordion>
      }
    }
  `,
  styleUrl: './product-records.scss',
})
export class ProductStandardBoms {
  private readonly dialog = inject(MatDialog);
  private readonly currentUser = inject(CurrentUserStore);
  protected readonly copyId = inject(CopyId);

  /** The product's MIs, by code. */
  readonly mis = input.required<readonly AppManufacturingInstruction[]>();
  /** By MI code, then oldest first. */
  readonly standardBoms = input.required<readonly AppStandardBom[]>();

  /** Something was written: the page re-reads. */
  readonly changed = output<void>();

  private readonly defineButton = viewChild('defineButton', { read: ElementRef<HTMLElement> });

  protected readonly canManage = computed(() => canManageStandardBoms(this.currentUser.role()));
  protected readonly columns = ['component', 'material', 'weight'];
  protected readonly everyMi = EVERY_MI;
  protected readonly dateTime = formatTehranJalaliDateTime;

  protected readonly chosenMi = signal(EVERY_MI);
  /** Every MI again once the chosen one is gone. */
  protected readonly miId = computed(() =>
    this.mis().some(({ id }) => id === this.chosenMi()) ? this.chosenMi() : EVERY_MI,
  );
  protected readonly shown = computed(() =>
    this.standardBoms().filter(
      ({ manufacturingInstructionId }) =>
        this.miId() === EVERY_MI || manufacturingInstructionId === this.miId(),
    ),
  );

  protected weightsOf({ components }: AppStandardBom): Weight[] {
    return components.flatMap(({ name: component, materials }) =>
      materials.map(({ name: material, weight }) => ({ component, material, weight })),
    );
  }

  /** For the chosen MI, or the product's only one; otherwise the form asks among the product's. */
  protected define(): void {
    const chosen = this.mis().filter(({ id }) => this.miId() === EVERY_MI || id === this.miId());
    this.open({
      mode: 'create',
      mis: chosen,
      ...(chosen.length === 1 ? { lockedMiId: chosen[0].id } : {}),
    });
  }

  protected open(data: StandardBomFormDialogData): void {
    this.dialog
      .open(StandardBomFormDialog, { data })
      .afterClosed()
      .subscribe((saved) => this.onClosed(saved));
  }

  protected delete({ id, miCode }: AppStandardBom): void {
    this.dialog
      .open(ConfirmDeleteStandardBomDialog, { data: { standardBom: { id, miCode } } })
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
}
