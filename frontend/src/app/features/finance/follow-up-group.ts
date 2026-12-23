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
import { RouterLink } from '@angular/router';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { AppFollowUp } from '../../core/finance/follow-ups-gateway';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { NOTHING } from './account-labels';
import { customerText } from './finance-customers';
import { FollowUpGroup, followUpClosing, followUpKindLabel } from './follow-up-labels';
import { figureText, recordLink } from './sales-plan-labels';

/** Several groups may be open under one another, so each starts at the smallest page. */
const ROWS_A_PAGE = 10;

/**
 * An open group of `/finance/follow-ups`: how its kind is closed, and its items in a table named by
 * the kind, each leading to where that is done.
 */
@Component({
  selector: 'app-follow-up-group',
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
    RouterLink,
    RowsPaginator,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <p class="follow-up__closing">{{ closing() }}</p>
    <div class="follow-up__table" appStackedTable>
      <table
        mat-table
        class="table--labelled-title"
        [dataSource]="paged.pageRows()"
        [attr.aria-label]="label()"
      >
        <ng-container matColumnDef="date">
          <th mat-header-cell *matHeaderCellDef>تاریخ</th>
          <td mat-cell *matCellDef="let item">
            <span class="follow-up__date">{{ dateText(item) }}</span>
          </td>
        </ng-container>

        <ng-container matColumnDef="customer">
          <th mat-header-cell *matHeaderCellDef>مشتری</th>
          <td mat-cell *matCellDef="let item">{{ customerText(item.customer) }}</td>
        </ng-container>

        <ng-container matColumnDef="title">
          <th mat-header-cell *matHeaderCellDef>شرح</th>
          <td mat-cell *matCellDef="let item">
            @if (linkOf(item); as link) {
              <a class="record-link" [routerLink]="link">{{ item.title }}</a>
            } @else {
              {{ item.title }}
            }
          </td>
        </ng-container>

        <ng-container matColumnDef="amount">
          <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
          <td mat-cell *matCellDef="let item">
            <span class="cell-end">{{ figureText(item.amount) }}</span>
          </td>
        </ng-container>

        <tr mat-header-row *matHeaderRowDef="columns"></tr>
        <tr mat-row *matRowDef="let item; columns: columns"></tr>
      </table>
      <app-rows-paginator [rows]="paged" />
    </div>
  `,
  styleUrl: './follow-up-group.scss',
})
export class FollowUpGroupItems {
  readonly group = input.required<FollowUpGroup>();

  protected readonly columns = ['date', 'customer', 'title', 'amount'];
  protected readonly label = computed(() => followUpKindLabel(this.group().kind));
  protected readonly closing = computed(() => followUpClosing(this.group().kind));

  private readonly items = computed(() => this.group().items);
  protected readonly paged = new PagedRows(this.items, this.items, ROWS_A_PAGE);

  protected readonly customerText = customerText;
  protected readonly figureText = figureText;
  protected readonly linkOf = recordLink;

  protected dateText({ date }: AppFollowUp): string {
    return date === null ? NOTHING : formatJalaliCalendarDate(date);
  }
}
