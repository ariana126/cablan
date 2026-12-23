import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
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

import { AppEnding, AppEndingRow } from '../../core/finance/proformas-gateway';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';

const COLUMNS = ['title', 'released', 'toCredit'];

/**
 * What ending a pro-forma does to its prepayment (finance area 7b, design §5.6), shared by the void,
 * close and replacement dialogs: the table «اثر بر پیش‌پرداخت» — «تعهد», «آزادشده», «به اعتبار مشتری», a
 * row per prepayment touched — and «به اعتبار مشتری: <n> ریال». The server's figures as they came;
 * nothing at all when neither amount moves.
 */
@Component({
  selector: 'app-proforma-ending-summary',
  imports: [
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
    PersianNumberPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (moving(); as current) {
      <table mat-table [dataSource]="rows()" aria-label="اثر بر پیش‌پرداخت">
        <ng-container matColumnDef="title">
          <th mat-header-cell *matHeaderCellDef>تعهد</th>
          <td mat-cell *matCellDef="let row">{{ row.title }}</td>
        </ng-container>
        <ng-container matColumnDef="released">
          <th mat-header-cell *matHeaderCellDef><span class="cell-end">آزادشده</span></th>
          <td mat-cell *matCellDef="let row">
            <span class="cell-end">{{ row.released | persianNumber }}</span>
          </td>
        </ng-container>
        <ng-container matColumnDef="toCredit">
          <th mat-header-cell *matHeaderCellDef><span class="cell-end">به اعتبار مشتری</span></th>
          <td mat-cell *matCellDef="let row">
            <span class="cell-end">{{ row.toCredit | persianNumber }}</span>
          </td>
        </ng-container>
        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let row; columns: columns"></tr>
      </table>
      <p class="ending-total">به اعتبار مشتری: {{ current.toCredit | persianNumber }} ریال</p>
    }
  `,
  styleUrl: './proforma-ending-summary.scss',
})
export class ProformaEndingSummary {
  readonly ending = input.required<AppEnding | null>();

  protected readonly columns = COLUMNS;

  protected readonly moving = computed(() => {
    const ending = this.ending();
    return ending !== null && (ending.released !== 0 || ending.toCredit !== 0) ? ending : null;
  });

  /** Typed explicitly: the table's row context otherwise infers `any`. */
  protected readonly rows = computed<readonly AppEndingRow[]>(() => this.moving()?.rows ?? []);
}
