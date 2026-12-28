import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MAT_DIALOG_DATA, MatDialogContent } from '@angular/material/dialog';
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
import { Observable } from 'rxjs';

import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import { AppTriageDecision } from '../../core/finance/receipt-triage-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { NOTHING } from './account-labels';
import { TRIAGE_DECISION_LABELS } from './receipt-triage-labels';
import { readFailure } from './read-failure';

export interface ReceiptTriageHistoryDialogData {
  /** The receipt, as its button names it, and its customer. */
  readonly subtitle: string;
  readonly read: () => Observable<AppTriageDecision[]>;
}

/**
 * «سابقه دریافت»: every decision on one receipt, newest first, in the table of the same name. It is
 * read as the dialog opens, since the list carries the latest decision's reason alone.
 */
@Component({
  selector: 'app-receipt-triage-history-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatDialogContent,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatTable,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head heading="سابقه دریافت" [subtitle]="data.subtitle" />

    <!-- Focusable, so a history taller than the dialog scrolls from the keyboard. -->
    <mat-dialog-content tabindex="0">
      @if (historyResource.isLoading()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری سابقه دریافت" />
      } @else if (failure() === 'forbidden') {
        <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
      } @else if (failure()) {
        <app-error-banner
          message="سابقه این دریافت بارگذاری نشد."
          retryLabel="تلاش دوباره"
          (retry)="historyResource.reload()"
        />
      } @else if (decisions().length === 0) {
        <p>هنوز تصمیمی درباره این دریافت ثبت نشده است.</p>
      } @else {
        <div appStackedTable>
          <table mat-table [dataSource]="decisions()" aria-label="سابقه دریافت">
            <ng-container matColumnDef="by">
              <th mat-header-cell *matHeaderCellDef>کاربر</th>
              <td mat-cell *matCellDef="let decision">{{ decision.by }}</td>
            </ng-container>
            <ng-container matColumnDef="at">
              <th mat-header-cell *matHeaderCellDef>تاریخ و زمان</th>
              <td mat-cell *matCellDef="let decision">
                <span class="history-time">{{ instant(decision.at) }}</span>
              </td>
            </ng-container>
            <ng-container matColumnDef="change">
              <th mat-header-cell *matHeaderCellDef>تغییر</th>
              <td mat-cell *matCellDef="let decision">{{ change(decision) }}</td>
            </ng-container>
            <ng-container matColumnDef="reason">
              <th mat-header-cell *matHeaderCellDef>دلیل</th>
              <td mat-cell *matCellDef="let decision">{{ decision.reason || nothing }}</td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns"></tr>
            <tr mat-row *matRowDef="let decision; columns: columns"></tr>
          </table>
        </div>
      }
    </mat-dialog-content>
  `,
  styleUrl: './receipt-triage-history-dialog.scss',
})
export class ReceiptTriageHistoryDialog {
  protected readonly data = inject<ReceiptTriageHistoryDialogData>(MAT_DIALOG_DATA);

  protected readonly columns = ['by', 'at', 'change', 'reason'];
  protected readonly nothing = NOTHING;
  protected readonly instant = formatTehranJalaliDateTime;

  protected readonly historyResource = rxResource({ stream: () => this.data.read() });
  protected readonly failure = computed(() => readFailure(this.historyResource.error()));
  protected readonly decisions = computed<readonly AppTriageDecision[]>(() =>
    this.historyResource.hasValue() ? this.historyResource.value() : [],
  );

  protected change({ kind }: AppTriageDecision): string {
    return TRIAGE_DECISION_LABELS[kind];
  }
}
