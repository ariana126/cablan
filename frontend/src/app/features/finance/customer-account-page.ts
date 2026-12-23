import { ComponentType } from '@angular/cdk/portal';
import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatAnchor, MatButton } from '@angular/material/button';
import { MatDialog, MatDialogConfig } from '@angular/material/dialog';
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
import { RouterLink } from '@angular/router';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import {
  AppAccountEntry,
  AppAccountObligation,
  AppAccountSeen,
  AppCustomerAccount,
  AppCustomerAccountFlag,
  AppReceipt,
  AppSettlement,
  AppUndoableSettlement,
  AppUndoableSettlementKind,
  CustomerAccountsGateway,
  isUndoableSettlement,
} from '../../core/finance/customer-accounts-gateway';
import {
  AppReturnDecision,
  AppReturnDocument,
  AppReturnPart,
} from '../../core/finance/return-part';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canSetOpeningCredit } from '../../core/identity/permissions';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { NotFoundPage } from '../not-found/not-found-page';
import { AccountAmountDialog, AccountAmountDialogData } from './account-amount-dialog';
import { AccountFlagTag } from './account-flag-tag';
import {
  ACCOUNT_FLAG_FIXES,
  accountHeading,
  allocateTitle,
  awaitCollectionTitle,
  bringBackTitle,
  chequeStateText,
  historyEntryText,
  moveToCreditTitle,
  NOTHING,
  obligationName,
  proformaNumberText,
  receiptDescriptionText,
  receiptFlagsText,
  receiptKindText,
  receiptLabels,
  receiptStateText,
  returnToUnpaidTitle,
  SET_OPENING_CREDIT,
  setAsideTitle,
  settlementText,
  SPEND_CREDIT,
  undoSettlementTitle,
} from './account-labels';
import { releasedText } from './link-labels';
import { AccountReasonDialog, AccountReasonDialogData } from './account-reason-dialog';
import { AccountSettleDialog, AccountSettleDialogData } from './account-settle-dialog';
import { ReturnDecisionDialog, ReturnDecisionDialogData } from './return-decision-dialog';
import {
  decideReturnTitle,
  RETURN_BLOCK_REASONS,
  RETURN_STATUS_LABELS,
  returnFlagsText,
  returnNumberText,
  undoReturnTitle,
} from './return-labels';
import { methodsText } from './settlement-labels';

const RECEIPT_COLUMNS = [
  'date',
  'kind',
  'description',
  'voucher',
  'chequeNumber',
  'bank',
  'chequeDue',
  'chequeState',
  'amount',
  'allocated',
  'toCredit',
  'unallocated',
  'state',
  'flags',
  'actions',
];
const RETURN_COLUMNS = [
  'number',
  'date',
  'invoice',
  'proforma',
  'amount',
  'reduction',
  'credit',
  'status',
  'flags',
  'actions',
];
const OBLIGATION_COLUMNS = [
  'proforma',
  'title',
  'amount',
  'dueDate',
  'methods',
  'settled',
  'stillOwed',
];
const SETTLEMENT_COLUMNS = ['text', 'amount', 'actions'];
const HISTORY_COLUMNS = ['by', 'at', 'change', 'reason'];

const UNDO_INTROS: Readonly<Record<AppUndoableSettlementKind, string>> = {
  allocation: 'مبلغ این تخصیص به مانده دریافت و باقی‌مانده تعهد برمی‌گردد.',
  'credit-move': 'مبلغ این انتقال از اعتبار حساب کم و به مانده دریافت برگردانده می‌شود.',
  'credit-spend': 'مبلغ این خرج به اعتبار حساب و باقی‌مانده تعهد برمی‌گردد.',
};

type Failure = 'not-found' | 'sales-data-unavailable' | 'forbidden' | 'other';

/**
 * `/finance/customer-accounts/:detailCode` — one customer's account (finance area 4, design §5.4):
 * its receipts as Nosa holds them now, its firm obligations, what Cablan settled between them, its
 * credit and the history of every write. A split cheque says what became of it, and one that bounced
 * while something is settled from it asks for a decision (area 5): back to unpaid, or awaiting
 * collection. Its sales returns (area 7) are decided here too: what comes off the invoice's
 * obligations, what becomes credit, and whether the goods go back into forecast.
 *
 * **The markup is a contract** with the acceptance suite (the plan's pinned contract): the `<h1>`
 * «حساب مشتری <name> (<detail code>)»; the page's **only** `<dl>`, its four balances «اعتبار حساب
 * (ریال)», «اعتبار اولیه (ریال)», «دریافت تخصیص‌نیافته (ریال)», «تعهد قطعی باقی‌مانده (ریال)» — the
 * suite reads every `dl dt` / `dl dd` of the page in pairs, so nothing else here may hold one; the
 * region «هشدارها» only when flagged; then five regions each named by its `h2` and holding the table
 * of the same name, or a sentence instead while empty: «دریافت‌ها», «مرجوعی‌ها», «تعهدات قطعی»,
 * «تسویه‌های فعال», «سابقه». Every action is a button named exactly by what it does (`account-labels.ts`), offered
 * only when the API allows it, and opens a dialog of the same name; «تسویه از اعتبار» only while
 * there is credit, «ثبت اعتبار اولیه» for the System Admin alone. Every write names the account and
 * the `version` the page read; done, the page reads the account again and focuses its `<h1>`.
 */
@Component({
  selector: 'app-customer-account-page',
  imports: [
    AccountFlagTag,
    DataSheet,
    ErrorBanner,
    Icon,
    MatAnchor,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatProgressBar,
    MatRow,
    MatRowDef,
    MatTable,
    NotFoundPage,
    PersianNumberPipe,
    RouterLink,
    RowsPaginator,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failure() === 'not-found') {
      <app-not-found-page />
    } @else {
      <div class="page stack">
        <header class="account-head stack stack--tight">
          <a matButton class="account-head__back" routerLink="/finance/customer-accounts">
            <mat-icon appIcon="back" />
            بازگشت به حساب‌های مشتریان
          </a>
          <h1 #headingRef class="account-head__title" tabindex="-1">{{ heading() }}</h1>
        </header>

        @if (accountResource.isLoading() && !account()) {
          <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری حساب مشتری" />
        } @else if (failure(); as failed) {
          @switch (failed) {
            @case ('sales-data-unavailable') {
              <app-error-banner
                message="اطلاعات نوسا در دسترس نیست."
                detail="دریافت‌ها مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
                retryLabel="تلاش دوباره"
                (retry)="accountResource.reload()"
              />
            }
            @case ('forbidden') {
              <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
            }
            @default {
              <app-error-banner
                message="حساب مشتری بارگذاری نشد."
                retryLabel="تلاش دوباره"
                (retry)="accountResource.reload()"
              />
            }
          }
        } @else if (account(); as current) {
          <section class="facts-panel" aria-labelledby="account-facts-heading">
            <h2 id="account-facts-heading" class="panel-title">مانده حساب</h2>
            <dl class="facts">
              <div class="fact">
                <dt>اعتبار حساب (ریال)</dt>
                <dd class="fact__number">{{ current.creditBalance | persianNumber }}</dd>
              </div>
              <div class="fact">
                <dt>اعتبار اولیه (ریال)</dt>
                <dd class="fact__number">{{ current.openingCredit | persianNumber }}</dd>
              </div>
              <div class="fact">
                <dt>دریافت تخصیص‌نیافته (ریال)</dt>
                <dd class="fact__number">{{ current.unallocated | persianNumber }}</dd>
              </div>
              <div class="fact">
                <dt>تعهد قطعی باقی‌مانده (ریال)</dt>
                <dd class="fact__number">{{ current.firmOutstanding | persianNumber }}</dd>
              </div>
            </dl>

            @if (current.creditBalance > 0 || mayRecordOpeningCredit()) {
              <div class="account-actions">
                @if (current.creditBalance > 0) {
                  <button matButton="outlined" type="button" (click)="spendCredit(current)">
                    <mat-icon appIcon="wallet" />
                    {{ spendCreditLabel }}
                  </button>
                }
                @if (mayRecordOpeningCredit()) {
                  <button matButton="outlined" type="button" (click)="setOpeningCredit(current)">
                    <mat-icon appIcon="edit" />
                    {{ openingCreditLabel }}
                  </button>
                }
              </div>
            }
          </section>

          @if (current.flags.length) {
            <section class="warnings" aria-labelledby="account-warnings-heading">
              <h2 id="account-warnings-heading" class="panel-title">هشدارها</h2>
              <ul class="warnings__list">
                @for (flag of current.flags; track flag) {
                  <li class="warning">
                    <app-account-flag-tag [flag]="flag" />
                    <span class="visually-hidden">: </span>
                    <span class="warning__fix">{{ flagFix(flag) }}</span>
                  </li>
                }
              </ul>
            </section>
          }

          <app-data-sheet heading="دریافت‌ها">
            @if (current.receipts.length === 0) {
              <p class="section-empty">دریافتی از تاریخ شروع ثبت نشده است.</p>
            } @else {
              <table
                mat-table
                class="table--labelled-title"
                [dataSource]="pagedReceipts.pageRows()"
                aria-label="دریافت‌ها"
              >
                <ng-container matColumnDef="date">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">تاریخ</span></th>
                  <td mat-cell *matCellDef="let receipt">
                    <span class="cell-end">{{ calendarDay(receipt.date) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="kind">
                  <th mat-header-cell *matHeaderCellDef>نوع</th>
                  <td mat-cell *matCellDef="let receipt">{{ receiptKind(receipt) }}</td>
                </ng-container>
                <ng-container matColumnDef="description">
                  <th mat-header-cell *matHeaderCellDef>شرح</th>
                  <td mat-cell *matCellDef="let receipt" class="cell-text">
                    {{ receiptDescription(receipt) }}
                  </td>
                </ng-container>
                <ng-container matColumnDef="voucher">
                  <th mat-header-cell *matHeaderCellDef>سند</th>
                  <td mat-cell *matCellDef="let receipt">
                    <bdi class="cell-id">{{ receipt.voucherNumber ?? nothing }}</bdi>
                  </td>
                </ng-container>
                <ng-container matColumnDef="chequeNumber">
                  <th mat-header-cell *matHeaderCellDef>شماره چک</th>
                  <td mat-cell *matCellDef="let receipt">
                    <bdi class="cell-id">{{ receipt.cheque?.number ?? nothing }}</bdi>
                  </td>
                </ng-container>
                <ng-container matColumnDef="bank">
                  <th mat-header-cell *matHeaderCellDef>بانک</th>
                  <td mat-cell *matCellDef="let receipt">{{ receipt.cheque?.bank ?? nothing }}</td>
                </ng-container>
                <ng-container matColumnDef="chequeDue">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">سررسید چک</span>
                  </th>
                  <td mat-cell *matCellDef="let receipt">
                    <span class="cell-end">{{ calendarDay(receipt.cheque?.dueDate ?? null) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="chequeState">
                  <th mat-header-cell *matHeaderCellDef>وضعیت چک</th>
                  <td mat-cell *matCellDef="let receipt">{{ chequeState(receipt) }}</td>
                </ng-container>
                <ng-container matColumnDef="amount">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
                  <td mat-cell *matCellDef="let receipt">
                    <span class="cell-end">{{ amount(receipt.amount) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="allocated">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">تخصیص‌یافته</span>
                  </th>
                  <td mat-cell *matCellDef="let receipt">
                    <span class="cell-end">{{ receipt.allocated | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="toCredit">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">به اعتبار</span>
                  </th>
                  <td mat-cell *matCellDef="let receipt">
                    <span class="cell-end">{{ receipt.toCredit | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="unallocated">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">مانده</span></th>
                  <td mat-cell *matCellDef="let receipt">
                    <span class="cell-end">{{ receipt.unallocated | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="state">
                  <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                  <td mat-cell *matCellDef="let receipt">{{ receiptState(receipt) }}</td>
                </ng-container>
                <ng-container matColumnDef="flags">
                  <th mat-header-cell *matHeaderCellDef>هشدار</th>
                  <td mat-cell *matCellDef="let receipt" class="receipt__flags">
                    {{ receiptFlags(receipt) }}
                  </td>
                </ng-container>
                <ng-container matColumnDef="actions">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="visually-hidden">اقدامات</span>
                  </th>
                  <td mat-cell *matCellDef="let receipt">
                    <div class="cell-actions">
                      @if (receipt.canReturnToUnpaid) {
                        <button
                          matButton="outlined"
                          type="button"
                          class="button--small"
                          [attr.aria-label]="returnToUnpaidLabel(receipt)"
                          (click)="returnToUnpaid(current, receipt)"
                        >
                          <mat-icon appIcon="undo" />
                          برگشت به پرداخت‌نشده
                        </button>
                      }
                      @if (receipt.canAwaitCollection) {
                        <button
                          matButton
                          type="button"
                          class="button--small"
                          [attr.aria-label]="awaitCollectionLabel(receipt)"
                          (click)="awaitCollection(current, receipt)"
                        >
                          <mat-icon appIcon="clock" />
                          در انتظار وصول
                        </button>
                      }
                      @if (receipt.canAllocate) {
                        <button
                          matButton="outlined"
                          type="button"
                          class="button--small"
                          [attr.aria-label]="allocateLabel(receipt)"
                          (click)="allocate(current, receipt)"
                        >
                          <mat-icon appIcon="check" />
                          تخصیص
                        </button>
                      }
                      @if (receipt.canMoveToCredit) {
                        <button
                          matButton
                          type="button"
                          class="button--small"
                          [attr.aria-label]="moveToCreditLabel(receipt)"
                          (click)="moveToCredit(current, receipt)"
                        >
                          <mat-icon appIcon="wallet" />
                          انتقال به اعتبار
                        </button>
                      }
                      @if (receipt.canSetAside) {
                        <button
                          matButton
                          type="button"
                          class="button--small"
                          [attr.aria-label]="setAsideLabel(receipt)"
                          (click)="setAside(current, receipt)"
                        >
                          <mat-icon appIcon="block" />
                          خارج کردن
                        </button>
                      }
                      @if (receipt.canBringBack) {
                        <button
                          matButton
                          type="button"
                          class="button--small"
                          [attr.aria-label]="bringBackLabel(receipt)"
                          (click)="bringBack(current, receipt)"
                        >
                          <mat-icon appIcon="retry" />
                          بازگرداندن
                        </button>
                      }
                    </div>
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="receiptColumns"></tr>
                <tr
                  mat-row
                  *matRowDef="let receipt; columns: receiptColumns"
                  [class.receipt--aside]="receipt.setAside !== null"
                ></tr>
              </table>
            }
            <app-rows-paginator sheetFooter [rows]="pagedReceipts" />
          </app-data-sheet>

          <app-data-sheet heading="مرجوعی‌ها">
            @if (current.returns.length === 0) {
              <p class="section-empty">مرجوعی‌ای از تاریخ شروع ثبت نشده است.</p>
            } @else {
              <table
                mat-table
                class="table--labelled-title"
                [dataSource]="pagedReturns.pageRows()"
                aria-label="مرجوعی‌ها"
              >
                <ng-container matColumnDef="number">
                  <th mat-header-cell *matHeaderCellDef>شماره</th>
                  <td mat-cell *matCellDef="let part">
                    <bdi
                      class="cell-id"
                      [class.return__number--lost]="!part.inNosa"
                      [attr.dir]="part.inNosa ? null : 'rtl'"
                      >{{ documentNumber(part) }}</bdi
                    >
                  </td>
                </ng-container>
                <ng-container matColumnDef="date">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">تاریخ</span></th>
                  <td mat-cell *matCellDef="let part">
                    <span class="cell-end">{{ calendarDay(part.date) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="invoice">
                  <th mat-header-cell *matHeaderCellDef>فاکتور</th>
                  <td mat-cell *matCellDef="let part">
                    <!-- One from before the start date has no page of its own. -->
                    @if (part.invoice && part.status !== 'before-start') {
                      <a
                        class="cell-id account-link"
                        [routerLink]="['/finance/invoices', part.invoice.reference]"
                        ><bdi>{{ documentNumber(part.invoice) }}</bdi></a
                      >
                    } @else {
                      <bdi class="cell-id">{{ documentNumber(part.invoice) }}</bdi>
                    }
                  </td>
                </ng-container>
                <ng-container matColumnDef="proforma">
                  <th mat-header-cell *matHeaderCellDef>پیش‌فاکتور</th>
                  <td mat-cell *matCellDef="let part">
                    @if (part.proforma?.number) {
                      <a
                        class="cell-id account-link"
                        [routerLink]="['/finance/proformas', part.proforma.reference]"
                        ><bdi>{{ part.proforma.number }}</bdi></a
                      >
                    } @else {
                      <bdi class="cell-id">{{ documentNumber(part.proforma) }}</bdi>
                    }
                  </td>
                </ng-container>
                <ng-container matColumnDef="amount">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
                  <td mat-cell *matCellDef="let part">
                    <span class="cell-end">{{ amount(part.amount) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="reduction">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">کسر از تعهد</span>
                  </th>
                  <td mat-cell *matCellDef="let part">
                    <span class="cell-end">{{ amount(part.decision?.reduction ?? null) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="credit">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">به اعتبار</span>
                  </th>
                  <td mat-cell *matCellDef="let part">
                    <span class="cell-end">{{ amount(part.decision?.credit ?? null) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="status">
                  <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                  <td mat-cell *matCellDef="let part">{{ returnStatus(part) }}</td>
                </ng-container>
                <ng-container matColumnDef="flags">
                  <th mat-header-cell *matHeaderCellDef>هشدار</th>
                  <td mat-cell *matCellDef="let part" class="receipt__flags">
                    {{ returnFlags(part) }}
                  </td>
                </ng-container>
                <ng-container matColumnDef="actions" stickyEnd>
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="visually-hidden">اقدامات</span>
                  </th>
                  <td mat-cell *matCellDef="let part">
                    <div class="cell-actions">
                      @if (part.proposal) {
                        <button
                          matButton="outlined"
                          type="button"
                          class="button--small"
                          [attr.aria-label]="decideReturnLabel(part)"
                          (click)="decideReturn(current, part)"
                        >
                          <mat-icon appIcon="check" />
                          تعیین تکلیف
                        </button>
                      }
                      @if (part.decision; as decision) {
                        <button
                          matButton
                          type="button"
                          class="button--small"
                          [attr.aria-label]="undoReturnLabel(part)"
                          (click)="undoReturn(current, part, decision)"
                        >
                          <mat-icon appIcon="undo" />
                          برگشت تصمیم
                        </button>
                      }
                      @if (blockReason(part); as reason) {
                        <span class="return__block">{{ reason }}</span>
                      }
                    </div>
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="returnColumns"></tr>
                <tr mat-row *matRowDef="let part; columns: returnColumns"></tr>
              </table>
            }
            <app-rows-paginator sheetFooter [rows]="pagedReturns" />
          </app-data-sheet>

          <app-data-sheet heading="تعهدات قطعی">
            @if (current.obligations.length === 0) {
              <p class="section-empty">تعهد قطعی‌ای ندارد.</p>
            } @else {
              <table
                mat-table
                class="table--labelled-title"
                [dataSource]="obligations()"
                aria-label="تعهدات قطعی"
              >
                <ng-container matColumnDef="proforma">
                  <th mat-header-cell *matHeaderCellDef>پیش‌فاکتور</th>
                  <td mat-cell *matCellDef="let obligation">
                    @if (obligation.proformaNumber) {
                      <a
                        class="cell-id account-link"
                        [routerLink]="['/finance/proformas', obligation.proformaReference]"
                        ><bdi>{{ obligation.proformaNumber }}</bdi></a
                      >
                    } @else {
                      <bdi class="cell-id">{{ proformaNumber(obligation) }}</bdi>
                    }
                  </td>
                </ng-container>
                <ng-container matColumnDef="title">
                  <th mat-header-cell *matHeaderCellDef>تعهد</th>
                  <td mat-cell *matCellDef="let obligation">
                    <!-- An invoice's own obligation (area 3b) has no pro-forma to link to. -->
                    @if (obligation.invoiceReference; as invoiceReference) {
                      <a
                        class="account-link"
                        [routerLink]="['/finance/invoices', invoiceReference]"
                        >{{ obligation.title }}</a
                      >
                    } @else {
                      {{ obligation.title }}
                    }
                  </td>
                </ng-container>
                <ng-container matColumnDef="amount">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
                  <td mat-cell *matCellDef="let obligation">
                    <span class="cell-end">{{ obligation.amount | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="dueDate">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">سررسید</span></th>
                  <td mat-cell *matCellDef="let obligation">
                    <span class="cell-end">{{ calendarDay(obligation.dueDate) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="methods">
                  <th mat-header-cell *matHeaderCellDef>روش پرداخت</th>
                  <td mat-cell *matCellDef="let obligation">{{ methods(obligation) }}</td>
                </ng-container>
                <ng-container matColumnDef="settled">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">تسویه‌شده</span>
                  </th>
                  <td mat-cell *matCellDef="let obligation">
                    <span class="cell-end">{{ obligation.settled | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="stillOwed">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">باقی‌مانده</span>
                  </th>
                  <td mat-cell *matCellDef="let obligation">
                    <span class="cell-end">{{ obligation.stillOwed | persianNumber }}</span>
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="obligationColumns"></tr>
                <tr mat-row *matRowDef="let obligation; columns: obligationColumns"></tr>
              </table>
              @if (releases().length) {
                <ul class="releases">
                  @for (obligation of releases(); track obligation.obligationId) {
                    <li>{{ releasedLine(obligation) }}</li>
                  }
                </ul>
              }
            }
          </app-data-sheet>

          <app-data-sheet heading="تسویه‌های فعال">
            @if (current.settlements.length === 0) {
              <p class="section-empty">تسویه فعالی ندارد.</p>
            } @else {
              <table mat-table [dataSource]="settlements()" aria-label="تسویه‌های فعال">
                <ng-container matColumnDef="text">
                  <th mat-header-cell *matHeaderCellDef>تسویه</th>
                  <td mat-cell *matCellDef="let settlement" class="cell-text">
                    {{ settlementLabel(settlement) }}
                  </td>
                </ng-container>
                <ng-container matColumnDef="amount">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
                  <td mat-cell *matCellDef="let settlement">
                    <span class="cell-end">{{ settlement.amount | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="actions">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="visually-hidden">اقدامات</span>
                  </th>
                  <td mat-cell *matCellDef="let settlement">
                    <div class="cell-actions">
                      <!-- A return's are undone with its decision, in «مرجوعی‌ها» (area 7). -->
                      @if (undoable(settlement); as undone) {
                        <button
                          matButton
                          type="button"
                          class="button--small"
                          [attr.aria-label]="undoLabel(undone)"
                          (click)="undo(current, undone)"
                        >
                          <mat-icon appIcon="undo" />
                          برگشت
                        </button>
                      }
                    </div>
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="settlementColumns"></tr>
                <tr mat-row *matRowDef="let settlement; columns: settlementColumns"></tr>
              </table>
            }
          </app-data-sheet>

          <app-data-sheet heading="سابقه">
            @if (current.history.length === 0) {
              <p class="section-empty">هنوز تغییری ثبت نشده است.</p>
            } @else {
              <table mat-table [dataSource]="pagedHistory.pageRows()" aria-label="سابقه">
                <ng-container matColumnDef="by">
                  <th mat-header-cell *matHeaderCellDef>کاربر</th>
                  <td mat-cell *matCellDef="let entry">{{ entry.by }}</td>
                </ng-container>
                <ng-container matColumnDef="at">
                  <th mat-header-cell *matHeaderCellDef>تاریخ و زمان</th>
                  <td mat-cell *matCellDef="let entry">
                    <span class="cell-end">{{ instant(entry.at) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="change">
                  <th mat-header-cell *matHeaderCellDef>تغییر</th>
                  <td mat-cell *matCellDef="let entry" class="cell-text">
                    {{ entryText(entry) }}
                  </td>
                </ng-container>
                <ng-container matColumnDef="reason">
                  <th mat-header-cell *matHeaderCellDef>دلیل</th>
                  <td mat-cell *matCellDef="let entry" class="history__reason">
                    {{ entry.reason || nothing }}
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="historyColumns"></tr>
                <tr mat-row *matRowDef="let entry; columns: historyColumns"></tr>
              </table>
            }
            <app-rows-paginator sheetFooter [rows]="pagedHistory" />
          </app-data-sheet>
        }
      </div>
    }
  `,
  styleUrl: './customer-account-page.scss',
})
export class CustomerAccountPage {
  private readonly gateway = inject(CustomerAccountsGateway);
  private readonly dialog = inject(MatDialog);
  private readonly currentUser = inject(CurrentUserStore);

  /** The route's `:detailCode`, decoded (it holds «/»), bound by `withComponentInputBinding()`. */
  readonly detailCode = input.required<string>();

  protected readonly receiptColumns = RECEIPT_COLUMNS;
  protected readonly returnColumns = RETURN_COLUMNS;
  protected readonly obligationColumns = OBLIGATION_COLUMNS;
  protected readonly settlementColumns = SETTLEMENT_COLUMNS;
  protected readonly historyColumns = HISTORY_COLUMNS;
  protected readonly nothing = NOTHING;
  protected readonly spendCreditLabel = SPEND_CREDIT;
  protected readonly openingCreditLabel = SET_OPENING_CREDIT;

  protected readonly accountResource = rxResource({
    params: () => this.detailCode(),
    stream: ({ params: detailCode }) => this.gateway.get(detailCode),
  });

  protected readonly account = computed<AppCustomerAccount | undefined>(() =>
    this.accountResource.hasValue() ? this.accountResource.value() : undefined,
  );

  /** Typed explicitly: a table's row context otherwise infers `any`. */
  protected readonly receipts = computed<readonly AppReceipt[]>(
    () => this.account()?.receipts ?? [],
  );
  protected readonly returns = computed<readonly AppReturnPart[]>(
    () => this.account()?.returns ?? [],
  );
  /** Area 7b: what closing a pro-forma released, which is why they owe less than what is unsettled. */
  protected readonly releases = computed<readonly AppAccountObligation[]>(() =>
    this.obligations().filter(({ released }) => released > 0),
  );

  protected readonly obligations = computed<readonly AppAccountObligation[]>(
    () => this.account()?.obligations ?? [],
  );
  protected readonly settlements = computed<readonly AppSettlement[]>(
    () => this.account()?.settlements ?? [],
  );
  protected readonly history = computed<readonly AppAccountEntry[]>(
    () => this.account()?.history ?? [],
  );

  /** Another account starts each list from its first page; a re-read keeps the page. */
  protected readonly pagedReceipts = new PagedRows(this.receipts, this.detailCode);
  protected readonly pagedReturns = new PagedRows(this.returns, this.detailCode);
  protected readonly pagedHistory = new PagedRows(this.history, this.detailCode);

  /** Every receipt's label, as the buttons, dialogs and settlements name it. */
  private readonly labels = computed(() =>
    receiptLabels(this.account() ?? { receipts: [], settlements: [] }),
  );

  protected readonly mayRecordOpeningCredit = computed(() =>
    canSetOpeningCredit(this.currentUser.role()),
  );

  protected readonly heading = computed(() => {
    const account = this.account();
    return account ? accountHeading(account) : 'حساب مشتری';
  });

  protected readonly failure = computed<Failure | undefined>(() => {
    const error = this.accountResource.error();
    if (error === undefined) {
      return undefined;
    }
    if (error instanceof HttpErrorResponse) {
      if (error.status === 404) {
        return 'not-found';
      }
      if (error.status === 403) {
        return 'forbidden';
      }
      if (error.status === 503 && toProblemDetails(error)?.type === PROBLEM.salesDataUnavailable) {
        return 'sales-data-unavailable';
      }
    }
    return 'other';
  });

  private readonly headingElement = viewChild<ElementRef<HTMLElement>>('headingRef');

  /** A write was made: once the account is read again, focus goes to the heading. */
  private readonly focusHeadingOnceRead = signal(false);

  constructor() {
    effect(() => {
      if (this.focusHeadingOnceRead() && !this.accountResource.isLoading()) {
        this.headingElement()?.nativeElement.focus();
        this.focusHeadingOnceRead.set(false);
      }
    });
  }

  protected allocate(account: AppCustomerAccount, receipt: AppReceipt): void {
    const seen = this.seen(account);
    this.openSettle(account, {
      title: allocateTitle(this.labelOf(receipt)),
      fact: { label: 'مانده دریافت (ریال)', amount: receipt.unallocated },
      send: (rows) => this.gateway.allocate(seen, receipt.reference, rows),
    });
  }

  protected spendCredit(account: AppCustomerAccount): void {
    const seen = this.seen(account);
    this.openSettle(account, {
      title: SPEND_CREDIT,
      fact: { label: 'اعتبار حساب (ریال)', amount: account.creditBalance },
      send: (rows) => this.gateway.spendCredit(seen, rows),
    });
  }

  protected moveToCredit(account: AppCustomerAccount, receipt: AppReceipt): void {
    const seen = this.seen(account);
    this.openAmount(account, {
      title: moveToCreditTitle(this.labelOf(receipt)),
      amountLabel: 'مبلغ (ریال)',
      initialAmount: receipt.unallocated,
      allowZero: false,
      withReason: false,
      send: (amount) => this.gateway.moveToCredit(seen, receipt.reference, amount),
    });
  }

  protected setOpeningCredit(account: AppCustomerAccount): void {
    const seen = this.seen(account);
    this.openAmount(account, {
      title: SET_OPENING_CREDIT,
      amountLabel: 'اعتبار اولیه (ریال)',
      initialAmount: account.openingCredit,
      allowZero: true,
      withReason: true,
      send: (amount, reason) => this.gateway.setOpeningCredit(seen, amount, reason ?? ''),
    });
  }

  protected setAside(account: AppCustomerAccount, receipt: AppReceipt): void {
    const seen = this.seen(account);
    this.openReason(account, {
      title: setAsideTitle(this.labelOf(receipt)),
      intro: 'این دریافت در فرآیند فروش حساب نمی‌شود: نه تخصیص می‌یابد و نه به اعتبار می‌رود.',
      send: (reason) => this.gateway.setAside(seen, receipt.reference, reason),
    });
  }

  protected bringBack(account: AppCustomerAccount, receipt: AppReceipt): void {
    const seen = this.seen(account);
    this.openReason(account, {
      title: bringBackTitle(this.labelOf(receipt)),
      intro: 'این دریافت دوباره در فرآیند فروش حساب می‌شود.',
      send: (reason) => this.gateway.bringBack(seen, receipt.reference, reason),
    });
  }

  protected returnToUnpaid(account: AppCustomerAccount, receipt: AppReceipt): void {
    const seen = this.seen(account);
    this.openReason(account, {
      title: returnToUnpaidTitle(this.labelOf(receipt)),
      intro:
        'همه تخصیص‌ها و انتقال‌های فعال این چک به اعتبار، یکجا و با همین دلیل برگردانده می‌شوند و مبلغ آن‌ها دوباره بدهی مشتری است.',
      send: (reason) => this.gateway.returnChequeToUnpaid(seen, receipt.reference, reason),
    });
  }

  protected awaitCollection(account: AppCustomerAccount, receipt: AppReceipt): void {
    const seen = this.seen(account);
    this.openReason(account, {
      title: awaitCollectionTitle(this.labelOf(receipt)),
      intro:
        'تسویه‌های این چک برگشتی تا وصول آن دست‌نخورده می‌ماند. بعداً هم می‌توانید آن را به پرداخت‌نشده برگردانید.',
      send: (reason) => this.gateway.awaitCheque(seen, receipt.reference, reason),
    });
  }

  protected undo(account: AppCustomerAccount, settlement: AppUndoableSettlement): void {
    const seen = this.seen(account);
    this.openReason(account, {
      title: undoSettlementTitle(settlement),
      intro: UNDO_INTROS[settlement.kind],
      send: (reason) => this.gateway.undo(seen, settlement, reason),
    });
  }

  /** A return's decision (area 7), opened with what the server proposes. */
  protected decideReturn(account: AppCustomerAccount, part: AppReturnPart): void {
    const seen = this.seen(account);
    this.openWrite<ReturnDecisionDialog, ReturnDecisionDialogData>(
      ReturnDecisionDialog,
      {
        ...this.context(account),
        title: decideReturnTitle(part),
        part,
        send: (decision) => this.gateway.decideReturn(seen, decision),
      },
      { panelClass: 'dialog--wide' },
    );
  }

  protected undoReturn(
    account: AppCustomerAccount,
    part: AppReturnPart,
    decision: AppReturnDecision,
  ): void {
    const seen = this.seen(account);
    this.openReason(account, {
      title: undoReturnTitle(part),
      intro: decision.forecast
        ? 'همه این تصمیم یکجا برمی‌گردد: کسر از تعهدات دوباره بدهی می‌شود، اعتبار آن پس گرفته می‌شود و پیش‌بینی آن از محاسبه خارج می‌شود.'
        : 'همه این تصمیم یکجا برمی‌گردد: کسر از تعهدات دوباره بدهی می‌شود و اعتبار آن پس گرفته می‌شود.',
      send: (reason) => this.gateway.undoReturnDecision(seen, decision, reason),
    });
  }

  private openSettle(
    account: AppCustomerAccount,
    data: Pick<AccountSettleDialogData, 'title' | 'fact' | 'send'>,
  ): void {
    this.openWrite<AccountSettleDialog, AccountSettleDialogData>(
      AccountSettleDialog,
      { ...data, ...this.context(account), obligations: account.obligations },
      { panelClass: 'dialog--wide' },
    );
  }

  private openAmount(
    account: AppCustomerAccount,
    data: Omit<AccountAmountDialogData, 'subtitle' | 'changed'>,
  ): void {
    this.openWrite<AccountAmountDialog, AccountAmountDialogData>(AccountAmountDialog, {
      ...data,
      ...this.context(account),
    });
  }

  private openReason(
    account: AppCustomerAccount,
    data: Omit<AccountReasonDialogData, 'subtitle' | 'changed'>,
  ): void {
    this.openWrite<AccountReasonDialog, AccountReasonDialogData>(AccountReasonDialog, {
      ...data,
      ...this.context(account),
    });
  }

  /** A write's dialog; done, the page reads the account again and focus goes to the `<h1>`. */
  private openWrite<C, D>(
    component: ComponentType<C>,
    data: D,
    config: MatDialogConfig<D> = {},
  ): void {
    this.dialog
      .open<C, D, boolean>(component, { ...config, data })
      .afterClosed()
      .subscribe((done) => {
        if (done === true) {
          this.focusHeadingOnceRead.set(true);
          this.accountResource.reload();
        }
      });
  }

  private context(account: AppCustomerAccount): { subtitle: string; changed: () => void } {
    return {
      subtitle: accountHeading(account),
      changed: () => this.accountResource.reload(),
    };
  }

  /** The account as the page read it: what every write names. */
  private seen(account: AppCustomerAccount): AppAccountSeen {
    return { detailCode: account.detailCode, expectedVersion: account.version };
  }

  private labelOf(receipt: AppReceipt): string {
    return this.labels().get(receipt.reference) ?? `دریافت ${receipt.reference}`;
  }

  protected allocateLabel(receipt: AppReceipt): string {
    return allocateTitle(this.labelOf(receipt));
  }

  protected moveToCreditLabel(receipt: AppReceipt): string {
    return moveToCreditTitle(this.labelOf(receipt));
  }

  protected setAsideLabel(receipt: AppReceipt): string {
    return setAsideTitle(this.labelOf(receipt));
  }

  protected bringBackLabel(receipt: AppReceipt): string {
    return bringBackTitle(this.labelOf(receipt));
  }

  protected returnToUnpaidLabel(receipt: AppReceipt): string {
    return returnToUnpaidTitle(this.labelOf(receipt));
  }

  protected awaitCollectionLabel(receipt: AppReceipt): string {
    return awaitCollectionTitle(this.labelOf(receipt));
  }

  protected decideReturnLabel(part: AppReturnPart): string {
    return decideReturnTitle(part);
  }

  protected undoReturnLabel(part: AppReturnPart): string {
    return undoReturnTitle(part);
  }

  protected returnStatus(part: AppReturnPart): string {
    return RETURN_STATUS_LABELS[part.status];
  }

  protected returnFlags(part: AppReturnPart): string {
    return returnFlagsText(part);
  }

  /** Why an undecided return can't be decided now; `null` when it can, or isn't undecided. */
  protected blockReason(part: AppReturnPart): string | null {
    return part.blockedBy === null ? null : RETURN_BLOCK_REASONS[part.blockedBy];
  }

  /** A return, its invoice or its pro-forma, as a cell names it. */
  protected documentNumber(document: AppReturnDocument | null): string {
    return returnNumberText(document);
  }

  /** `null` for a return's settlement, which has no undo of its own. */
  protected undoable(settlement: AppSettlement): AppUndoableSettlement | null {
    return isUndoableSettlement(settlement) ? settlement : null;
  }

  protected undoLabel(settlement: AppSettlement): string {
    return undoSettlementTitle(settlement);
  }

  protected settlementLabel(settlement: AppSettlement): string {
    return settlementText(settlement);
  }

  protected entryText(entry: AppAccountEntry): string {
    return historyEntryText(entry);
  }

  protected receiptKind(receipt: AppReceipt): string {
    return receiptKindText(receipt);
  }

  protected chequeState(receipt: AppReceipt): string {
    return chequeStateText(receipt);
  }

  protected receiptDescription(receipt: AppReceipt): string {
    return receiptDescriptionText(receipt);
  }

  protected receiptState(receipt: AppReceipt): string {
    return receiptStateText(receipt);
  }

  protected receiptFlags(receipt: AppReceipt): string {
    return receiptFlagsText(receipt);
  }

  protected releasedLine(obligation: AppAccountObligation): string {
    return `${obligationName(obligation)} — ${releasedText(obligation.released)}`;
  }

  protected proformaNumber(obligation: AppAccountObligation): string {
    return proformaNumberText(obligation);
  }

  protected methods(obligation: AppAccountObligation): string {
    return methodsText(obligation.methods);
  }

  protected flagFix(flag: AppCustomerAccountFlag): string {
    return ACCOUNT_FLAG_FIXES[flag];
  }

  /** An amount Nosa no longer gives reads «-». */
  protected amount(value: number | null): string {
    return value === null ? NOTHING : formatPersianNumber(value);
  }

  /** A calendar day Nosa no longer gives reads «-». */
  protected calendarDay(isoDate: string | null): string {
    return isoDate === null ? NOTHING : formatJalaliCalendarDate(isoDate);
  }

  /** An instant on Tehran's wall clock, as the business states it. */
  protected instant(iso: string): string {
    return iso === '' ? NOTHING : formatTehranJalaliDateTime(iso);
  }
}
