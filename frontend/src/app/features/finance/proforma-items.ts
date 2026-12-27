import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import {
  MatCell,
  MatCellDef,
  MatColumnDef,
  MatFooterCell,
  MatFooterCellDef,
  MatFooterRow,
  MatFooterRowDef,
  MatHeaderCell,
  MatHeaderCellDef,
  MatHeaderRow,
  MatHeaderRowDef,
  MatRow,
  MatRowDef,
  MatTable,
} from '@angular/material/table';

import { AppProformaLine, ProformasGateway } from '../../core/finance/proformas-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import {
  lineMoneyText,
  NO_VALUE,
  quantityText,
  shownAdjustmentColumns,
} from './proforma-line-labels';
import { readFailure } from './read-failure';

/**
 * «اقلام» on a pro-forma's page: its lines as Nosa holds them, read on their own so that the page
 * stays when they can't be.
 *
 * **The markup is a contract** with the acceptance suite: a region «اقلام» (the data sheet's
 * `<section>`, named by its `h2`); in it a native `<table mat-table>` named «اقلام» — «کالا», «کد
 * کالا», «مقدار», «قیمت واحد (ریال)», then «تخفیف (ریال)», «مالیات (ریال)», «کرایه (ریال)», each only
 * when a line uses it, and «مبلغ ردیف (ریال)» — with a footer row «جمع اقلام» whose amount is under
 * the line amounts; a cell with nothing in it reads «-». Without lines, a sentence and no table. A
 * failed read is a `role="alert"` inside the region, with «تلاش دوباره».
 */
@Component({
  selector: 'app-proforma-items',
  imports: [
    DataSheet,
    ErrorBanner,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatFooterCell,
    MatFooterCellDef,
    MatFooterRow,
    MatFooterRowDef,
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
    <app-data-sheet
      heading="اقلام"
      [loading]="linesResource.isLoading()"
      loadingLabel="در حال بارگذاری اقلام"
    >
      @if (failure(); as failed) {
        <app-error-banner
          [message]="
            failed === 'sales-data-unavailable'
              ? 'اقلام پیش‌فاکتور از نوسا خوانده نشد.'
              : 'اقلام پیش‌فاکتور بارگذاری نشد.'
          "
          retryLabel="تلاش دوباره"
          (retry)="linesResource.reload()"
        />
      } @else if (lines(); as read) {
        @if (read.items.length === 0) {
          <p class="items-empty">قلمی برای این پیش‌فاکتور در نوسا ثبت نشده است.</p>
        } @else {
          <table mat-table [dataSource]="items()" aria-label="اقلام">
            <ng-container matColumnDef="title">
              <th mat-header-cell *matHeaderCellDef>کالا</th>
              <td mat-cell *matCellDef="let line">{{ line.title }}</td>
              <td mat-footer-cell *matFooterCellDef>جمع اقلام</td>
            </ng-container>
            <ng-container matColumnDef="code">
              <th mat-header-cell *matHeaderCellDef>کد کالا</th>
              <td mat-cell *matCellDef="let line">
                <bdi class="cell-id">{{ line.goodsCode ?? nothing }}</bdi>
              </td>
              <td mat-footer-cell *matFooterCellDef></td>
            </ng-container>
            <ng-container matColumnDef="quantity">
              <th mat-header-cell *matHeaderCellDef><span class="cell-end">مقدار</span></th>
              <td mat-cell *matCellDef="let line">
                <span class="cell-end">{{ quantity(line) }}</span>
              </td>
              <td mat-footer-cell *matFooterCellDef></td>
            </ng-container>
            <ng-container matColumnDef="unitPrice">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">قیمت واحد (ریال)</span>
              </th>
              <td mat-cell *matCellDef="let line">
                <span class="cell-end">{{ money(line.unitPrice) }}</span>
              </td>
              <td mat-footer-cell *matFooterCellDef></td>
            </ng-container>
            <ng-container matColumnDef="discount">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">تخفیف (ریال)</span>
              </th>
              <td mat-cell *matCellDef="let line">
                <span class="cell-end">{{ money(line.discount) }}</span>
              </td>
              <td mat-footer-cell *matFooterCellDef></td>
            </ng-container>
            <ng-container matColumnDef="tax">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">مالیات (ریال)</span>
              </th>
              <td mat-cell *matCellDef="let line">
                <span class="cell-end">{{ money(line.tax) }}</span>
              </td>
              <td mat-footer-cell *matFooterCellDef></td>
            </ng-container>
            <ng-container matColumnDef="fare">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">کرایه (ریال)</span>
              </th>
              <td mat-cell *matCellDef="let line">
                <span class="cell-end">{{ money(line.fare) }}</span>
              </td>
              <td mat-footer-cell *matFooterCellDef></td>
            </ng-container>
            <ng-container matColumnDef="amount">
              <th mat-header-cell *matHeaderCellDef>
                <span class="cell-end">مبلغ ردیف (ریال)</span>
              </th>
              <td mat-cell *matCellDef="let line">
                <span class="cell-end">{{ line.amount | persianNumber }}</span>
              </td>
              <td mat-footer-cell *matFooterCellDef>
                <span class="cell-end">{{ read.total | persianNumber }}</span>
              </td>
            </ng-container>
            <tr mat-header-row *matHeaderRowDef="columns()"></tr>
            <tr mat-row *matRowDef="let line; columns: columns()"></tr>
            <tr mat-footer-row *matFooterRowDef="columns()"></tr>
          </table>
        }
      }
    </app-data-sheet>
  `,
  styleUrl: './proforma-items.scss',
})
export class ProformaItems {
  private readonly gateway = inject(ProformasGateway);

  readonly reference = input.required<string>();

  protected readonly nothing = NO_VALUE;
  protected readonly money = lineMoneyText;
  protected readonly quantity = quantityText;

  /** Its own read, so a move on the page doesn't ask Nosa for unchanged lines again. */
  protected readonly linesResource = rxResource({
    params: () => this.reference(),
    stream: ({ params: reference }) => this.gateway.lines(reference),
  });

  protected readonly lines = computed(() =>
    this.linesResource.hasValue() ? this.linesResource.value() : undefined,
  );

  /** Typed explicitly: the table's row context otherwise infers `any`. */
  protected readonly items = computed<readonly AppProformaLine[]>(() => this.lines()?.items ?? []);

  protected readonly columns = computed(() => [
    'title',
    'code',
    'quantity',
    'unitPrice',
    ...shownAdjustmentColumns(this.items()),
    'amount',
  ]);

  protected readonly failure = computed(() => readFailure(this.linesResource.error()));
}
