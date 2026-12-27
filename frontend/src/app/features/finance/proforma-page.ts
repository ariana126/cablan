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
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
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
  AppDelivery,
  AppLinkKind,
  AppObligation,
  AppObligationSettlement,
  AppProformaDetail,
  AppProformaFlag,
  AppProformaInvoice,
  AppProformaLink,
  AppProformaMove,
  AppProformaMoveKind,
  AppSettlementTerm,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon, IconName } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { NotFoundPage } from '../not-found/not-found-page';
import { obligationSourceText } from './account-labels';
import { ProformaApprovalDialog, ProformaApprovalDialogData } from './proforma-approval-dialog';
import { ProformaFlagTag } from './proforma-flag-tag';
import { ProformaItems } from './proforma-items';
import { ProformaDeliveriesDialog } from './proforma-deliveries-dialog';
import {
  conversionTitle,
  INVOICE_STATUS_LABELS,
  invoiceName,
  invoiceNumberText,
  undoTitle,
} from './invoice-labels';
import { InvoiceReturn, InvoiceReturns } from './invoice-returns';
import { blockedEndings, releasedText } from './link-labels';
import { ProformaConversionDialog, ProformaInvoiceDialogData } from './proforma-conversion-dialog';
import { FLAG_FIXES, historyEntryLabel, MOVE_LABELS } from './proforma-labels';
import { ProformaLinkDialog, ProformaLinkDialogData } from './proforma-link-dialog';
import { ProformaLinks } from './proforma-links';
import { ProformaReasonDialog, ProformaReasonDialogData } from './proforma-reason-dialog';
import { ProformaStatusBadge } from './proforma-status-badge';
import { ProformaUndoConversionDialog } from './proforma-undo-conversion-dialog';
import { ProformaSettlementDialogData, ProformaTermsDialog } from './proforma-terms-dialog';
import { ProformaUnlinkDialog, ProformaUnlinkDialogData } from './proforma-unlink-dialog';
import {
  methodsText,
  obligationKindText,
  obligationStateText,
  obligationTitle,
  SETTLEMENT_DIALOG_TITLES,
  termAmountText,
  termDueText,
  termsStateText,
  termsSumText,
  UNKNOWN_DATE,
} from './settlement-labels';

/** What the page writes for a history cell with nothing in it — the Gherkin's «-». */
const NOTHING = '-';

const HISTORY_COLUMNS = ['by', 'at', 'move', 'reason', 'approvalDate'];
const TERM_COLUMNS = ['title', 'amount', 'methods', 'due', 'dueOn'];
const DELIVERY_COLUMNS = ['number', 'date', 'note'];
const OBLIGATION_COLUMNS = [
  'kind',
  'title',
  'amount',
  'dueDate',
  'methods',
  'invoice',
  'settled',
  'stillOwed',
  'state',
];
const OBLIGATION_SETTLEMENT_COLUMNS = ['source', 'amount'];
const INVOICE_COLUMNS = ['number', 'date', 'amountForProforma', 'totalAmount', 'status', 'actions'];

/** What Nosa leaves blank reads «ثبت نشده», as the facts say of a missing validity date. */
const NOT_RECORDED = 'ثبت نشده';

const MOVE_ICONS: Readonly<Record<AppProformaMoveKind, IconName>> = {
  approve: 'check',
  'step-back': 'undo',
  void: 'block',
  close: 'check-circle',
  reopen: 'retry',
};

type Failure = 'not-found' | 'sales-data-unavailable' | 'forbidden' | 'other';

/**
 * `/finance/proformas/:reference` — one pro-forma (finance area 1, design §5.3), opened from its
 * number on the list. Its facts are Nosa's, read live; its status, the moves it allows and its
 * history are Cablan's.
 *
 * **The markup is a contract** with the acceptance suite (the plan's pinned contract): the `<h1>`
 * «پیش‌فاکتور <number>»; the facts as one `<dl>` of `<dt>`/`<dd>` pairs — «تاریخ», «اعتبار تا»,
 * «مشتری», «کد تفصیلی», «مبلغ نهایی (ریال)», «وضعیت», «تاریخ تأیید»; a region «هشدارها» (a
 * `<section>` named by its `h2`), only when there is a flag, one `<li>` per flag reading its label
 * and then its fix in Nosa; one button per allowed move, named exactly by `MOVE_LABELS`, in a
 * `role="group"` «تغییر وضعیت» — a move not allowed has no button; and the history as a native
 * `<table mat-table>` named «سابقه» — «کاربر», «تاریخ و زمان» (Tehran's wall clock), «تغییر», «دلیل»,
 * «تاریخ تأیید» — newest first, «-» where a move has nothing. A `role="progressbar"` only while the
 * first read is on its way. A reference not in the sales data (404) is the not-found page, in place;
 * Nosa unreadable (503 `sales-data-unavailable`) is the list's alert.
 *
 * Straight after the facts, before the warnings, is «اقلام» (`ProformaItems`), with a read, an alert and
 * a contract of its own.
 *
 * Area 2 (design §5.4) adds three regions between the warnings and the history, each a data sheet
 * named by its `h2`: «برنامه تحویل» — «تحویل», «تاریخ», «توضیح», or «برنامه تحویل ثبت نشده است.»;
 * «شرایط تسویه» — a `<dl>` («روش پرداخت در نوسا», «توضیحات در نوسا», «وضعیت شرایط تسویه», and «جمع
 * شرایط تسویه (ریال)» once there are terms), then the table «شرایط تسویه» («عنوان», «مبلغ», «روش
 * پرداخت», «سررسید», «تاریخ سررسید») or «شرایط تسویه ثبت نشده است.»; and «تعهدات» —
 * «نوع», «مبلغ», «سررسید», «روش پرداخت», «وضعیت», the active ones first, or «تعهدی ثبت نشده است.».
 * While awaiting or approved the first two carry «ویرایش برنامه تحویل» / «ویرایش شرایط تسویه»,
 * which open `ProformaDeliveriesDialog` / `ProformaTermsDialog` with the `version` the page read; a
 * save, or someone else's write found by one, re-reads the page.
 *
 * Area 3 (design §5.5) adds «فاکتور» to the obligations — the invoice a firm one came from, «-» for
 * none — and a fourth data sheet before the history, «فاکتورها»: the table «فاکتورها» («شماره»,
 * «تاریخ», «مبلغ برای این پیش‌فاکتور», «مبلغ کل فاکتور», «وضعیت» «تبدیل‌شده» / «تبدیل‌نشده»,
 * «اقدامات»), an invoice Nosa no longer has written «<reference> (در نوسا یافت نشد)» with «-» for
 * what it no longer says, or «فاکتوری از این پیش‌فاکتور در نوسا صادر نشده است.». A row offers
 * «تبدیل» (named «تبدیل فاکتور <number> به تعهد قطعی») when `canConvert` and «برگشت تبدیل» (named
 * «برگشت تبدیل فاکتور <number>») when `canUndo`, opening `ProformaConversionDialog` /
 * `ProformaUndoConversionDialog`; a conversion or an undo, or a stale write found by one, re-reads
 * the page.
 *
 * Area 4 (design §5.4) adds «تسویه‌شده» and «باقی‌مانده» to the obligations after «فاکتور» («-» for a
 * forecast), then one table per firm obligation something settles, «تسویه‌های <title>» — «از» (the
 * receipt's label and description, or «اعتبار حساب مشتری») and «مبلغ»; and a link to the customer's
 * account beside the facts — outside their `<dl>`, which the suite reads pairwise.
 *
 * Area 7b (design §5.6): a void or a close that something blocks has, under the move buttons, the
 * sentence saying what must be done first; «پیوندها» (`ProformaLinks`) comes before the schedule while
 * there is a link or one can be made, its dialogs `ProformaLinkDialog` and `ProformaUnlinkDialog`; and
 * «تعهدات» lists under its table what a close released, «<title> — آزادشده با مختومه شدن: <n>».
 *
 * A move opens its dialog (`ProformaApprovalDialog`, `ProformaReasonDialog`) with the pro-forma as
 * the page shows it, so the move carries the status seen. A move taken, or overtaken by someone
 * else's, re-reads the pro-forma; the page stays on screen meanwhile. Focus then goes to the `<h1>`,
 * since the button that opened the dialog is usually gone with the move.
 */
@Component({
  selector: 'app-proforma-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    InvoiceReturns,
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
    ProformaFlagTag,
    ProformaItems,
    ProformaLinks,
    ProformaStatusBadge,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failure() === 'not-found') {
      <app-not-found-page />
    } @else {
      <div class="page stack">
        <header class="proforma-head stack stack--tight">
          <a matButton class="proforma-head__back" routerLink="/finance/proformas">
            <mat-icon appIcon="back" />
            بازگشت به پیش‌فاکتورها
          </a>
          <h1 #headingRef class="proforma-head__title" tabindex="-1">{{ heading() }}</h1>
        </header>

        @if (proformaResource.isLoading() && !proforma()) {
          <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری پیش‌فاکتور" />
        } @else if (failure(); as failed) {
          @switch (failed) {
            @case ('sales-data-unavailable') {
              <app-error-banner
                message="اطلاعات نوسا در دسترس نیست."
                detail="پیش‌فاکتورها مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
                retryLabel="تلاش دوباره"
                (retry)="proformaResource.reload()"
              />
            }
            @case ('forbidden') {
              <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
            }
            @default {
              <app-error-banner
                message="پیش‌فاکتور بارگذاری نشد."
                retryLabel="تلاش دوباره"
                (retry)="proformaResource.reload()"
              />
            }
          }
        } @else if (proforma(); as current) {
          <section class="facts-panel" aria-labelledby="proforma-facts-heading">
            <h2 id="proforma-facts-heading" class="panel-title">مشخصات و وضعیت</h2>
            <dl class="facts">
              <div class="fact">
                <dt>تاریخ</dt>
                <dd class="fact__number">{{ jalali(current.date) }}</dd>
              </div>
              <div class="fact">
                <dt>اعتبار تا</dt>
                @if (current.validUntil; as validUntil) {
                  <dd class="fact__number">{{ jalali(validUntil) }}</dd>
                } @else {
                  <dd class="fact__missing">ثبت نشده</dd>
                }
              </div>
              <div class="fact">
                <dt>مشتری</dt>
                @if (current.customer.name; as name) {
                  <dd>{{ name }}</dd>
                } @else {
                  <dd class="fact__missing">نامشخص</dd>
                }
              </div>
              <div class="fact">
                <dt>کد تفصیلی</dt>
                @if (current.customer.detailCode; as detailCode) {
                  <dd>
                    <bdi class="cell-id">{{ detailCode }}</bdi>
                  </dd>
                } @else {
                  <dd class="fact__missing">—</dd>
                }
              </div>
              <div class="fact">
                <dt>مبلغ نهایی (ریال)</dt>
                <dd class="fact__number">{{ current.finalAmount | persianNumber }}</dd>
              </div>
              <div class="fact">
                <dt>وضعیت</dt>
                <dd><app-proforma-status-badge [status]="current.status" /></dd>
              </div>
              <div class="fact">
                <dt>تاریخ تأیید</dt>
                @if (current.approvalDate; as approvalDate) {
                  <dd class="fact__number">{{ jalali(approvalDate) }}</dd>
                } @else {
                  <dd class="fact__missing">{{ nothing }}</dd>
                }
              </div>
            </dl>

            @if (current.customer.detailCode; as detailCode) {
              <a
                matButton
                class="account-link"
                [routerLink]="['/finance/customer-accounts', detailCode]"
              >
                <mat-icon appIcon="account" />
                حساب مشتری
              </a>
            }

            @if (current.allowedMoves.length) {
              <div class="moves" role="group" aria-label="تغییر وضعیت">
                @for (move of current.allowedMoves; track move) {
                  <button
                    [matButton]="move === 'approve' ? 'filled' : 'outlined'"
                    type="button"
                    [disabled]="proformaResource.isLoading()"
                    disabledInteractive
                    (click)="open(move, current)"
                  >
                    <mat-icon [appIcon]="moveIcon(move)" />
                    {{ moveLabel(move) }}
                  </button>
                }
              </div>
            }

            @if (blocked().length) {
              <ul class="blocked-moves">
                @for (ending of blocked(); track ending.moves) {
                  <li>
                    <strong>{{ ending.moves }}:</strong> {{ ending.reason }}
                  </li>
                }
              </ul>
            }
          </section>

          <app-proforma-items [reference]="reference()" />

          @if (current.flags.length) {
            <section class="warnings" aria-labelledby="proforma-warnings-heading">
              <h2 id="proforma-warnings-heading" class="panel-title">هشدارها</h2>
              <ul class="warnings__list">
                @for (flag of current.flags; track flag) {
                  <li class="warning">
                    <app-proforma-flag-tag [flag]="flag" />
                    <span class="visually-hidden">: </span>
                    <span class="warning__fix">{{ flagFix(flag) }}</span>
                  </li>
                }
              </ul>
            </section>
          }

          @if (current.canLink || current.link || current.linkedFrom.length) {
            <app-proforma-links
              [proforma]="current"
              [reading]="proformaResource.isLoading()"
              (record)="link($event, current)"
              (remove)="unlink($event, current)"
            />
          }

          <app-data-sheet heading="برنامه تحویل">
            @if (editable()) {
              <button
                sheetActions
                matButton="outlined"
                type="button"
                (click)="editDeliveries(current)"
              >
                <mat-icon appIcon="edit" />
                {{ titles.deliveries }}
              </button>
            }
            @if (deliveries().length === 0) {
              <p class="section-empty">برنامه تحویل ثبت نشده است.</p>
            } @else {
              <table
                mat-table
                class="table--labelled-title"
                [dataSource]="deliveries()"
                aria-label="برنامه تحویل"
              >
                <ng-container matColumnDef="number">
                  <th mat-header-cell *matHeaderCellDef>تحویل</th>
                  <td mat-cell *matCellDef="let delivery">
                    <bdi class="cell-id">{{ delivery.number }}</bdi>
                  </td>
                </ng-container>
                <ng-container matColumnDef="date">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">تاریخ</span></th>
                  <td mat-cell *matCellDef="let delivery">
                    <span class="cell-end">{{ calendarDay(delivery.date) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="note">
                  <th mat-header-cell *matHeaderCellDef>توضیح</th>
                  <td mat-cell *matCellDef="let delivery" class="history__reason">
                    {{ delivery.note || nothing }}
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="deliveryColumns"></tr>
                <tr mat-row *matRowDef="let delivery; columns: deliveryColumns"></tr>
              </table>
            }
          </app-data-sheet>

          <app-data-sheet class="settlement-terms" heading="شرایط تسویه">
            @if (editable()) {
              <button sheetActions matButton="outlined" type="button" (click)="editTerms(current)">
                <mat-icon appIcon="edit" />
                {{ titles.terms }}
              </button>
            }
            <dl class="settlement-summary">
              <div class="fact">
                <dt>روش پرداخت در نوسا</dt>
                <dd [class.fact__missing]="!current.nosaPaymentMethod">
                  {{ current.nosaPaymentMethod || notRecorded }}
                </dd>
              </div>
              <div class="fact">
                <dt>توضیحات در نوسا</dt>
                <dd [class.fact__missing]="!current.nosaDescription">
                  {{ current.nosaDescription || notRecorded }}
                </dd>
              </div>
              <div class="fact">
                <dt>وضعیت شرایط تسویه</dt>
                <dd>{{ termsState(current) }}</dd>
              </div>
              @if (current.settlementTerms; as settlement) {
                <div class="fact">
                  <dt>جمع شرایط تسویه (ریال)</dt>
                  <dd class="fact__number">{{ termsSum(settlement) }}</dd>
                </div>
              }
            </dl>
            @if (terms().length === 0) {
              <p class="section-empty">شرایط تسویه ثبت نشده است.</p>
            } @else {
              <table
                mat-table
                class="table--labelled-title"
                [dataSource]="terms()"
                aria-label="شرایط تسویه"
              >
                <ng-container matColumnDef="title">
                  <th mat-header-cell *matHeaderCellDef>عنوان</th>
                  <td mat-cell *matCellDef="let term">{{ term.title }}</td>
                </ng-container>
                <ng-container matColumnDef="amount">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">مبلغ</span></th>
                  <td mat-cell *matCellDef="let term">
                    <span class="cell-end">{{ termAmount(term) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="methods">
                  <th mat-header-cell *matHeaderCellDef>روش پرداخت</th>
                  <td mat-cell *matCellDef="let term">{{ methods(term.methods) }}</td>
                </ng-container>
                <ng-container matColumnDef="due">
                  <th mat-header-cell *matHeaderCellDef>سررسید</th>
                  <td mat-cell *matCellDef="let term">{{ termDue(term) }}</td>
                </ng-container>
                <ng-container matColumnDef="dueOn">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">تاریخ سررسید</span>
                  </th>
                  <td mat-cell *matCellDef="let term">
                    <span class="cell-end">{{ calendarDay(term.dueOn) }}</span>
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="termColumns"></tr>
                <tr mat-row *matRowDef="let term; columns: termColumns"></tr>
              </table>
            }
          </app-data-sheet>

          <app-data-sheet heading="تعهدات">
            @if (obligations().length === 0) {
              <p class="section-empty">تعهدی ثبت نشده است.</p>
            } @else {
              <table mat-table [dataSource]="obligations()" aria-label="تعهدات">
                <ng-container matColumnDef="kind">
                  <th mat-header-cell *matHeaderCellDef>نوع</th>
                  <td mat-cell *matCellDef="let obligation">{{ obligationKind(obligation) }}</td>
                </ng-container>
                <ng-container matColumnDef="title">
                  <th mat-header-cell *matHeaderCellDef>عنوان</th>
                  <td mat-cell *matCellDef="let obligation">{{ obligationName(obligation) }}</td>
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
                  <td mat-cell *matCellDef="let obligation">{{ methods(obligation.methods) }}</td>
                </ng-container>
                <ng-container matColumnDef="invoice">
                  <th mat-header-cell *matHeaderCellDef>فاکتور</th>
                  <td mat-cell *matCellDef="let obligation">
                    <bdi class="cell-id">{{ invoiceNumber(obligation.invoice) }}</bdi>
                  </td>
                </ng-container>
                <ng-container matColumnDef="settled">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">تسویه‌شده</span>
                  </th>
                  <td mat-cell *matCellDef="let obligation">
                    <span class="cell-end">{{ amount(obligation.settled) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="stillOwed">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">باقی‌مانده</span>
                  </th>
                  <td mat-cell *matCellDef="let obligation">
                    <span class="cell-end">{{ amount(obligation.stillOwed) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="state">
                  <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                  <td mat-cell *matCellDef="let obligation">{{ obligationState(obligation) }}</td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="obligationColumns"></tr>
                <tr
                  mat-row
                  *matRowDef="let obligation; columns: obligationColumns"
                  [class.obligation--out]="obligation.state === 'out'"
                ></tr>
              </table>

              @if (releases().length) {
                <ul class="releases">
                  @for (obligation of releases(); track obligation.id) {
                    <li>{{ releasedLine(obligation) }}</li>
                  }
                </ul>
              }

              @for (obligation of settledObligations(); track obligation.id) {
                <div class="obligation-settlements">
                  <h3 class="obligation-settlements__title">
                    {{ settlementsTitle(obligation) }}
                  </h3>
                  <table
                    mat-table
                    [dataSource]="obligation.settlements"
                    [attr.aria-label]="settlementsTitle(obligation)"
                  >
                    <ng-container matColumnDef="source">
                      <th mat-header-cell *matHeaderCellDef>از</th>
                      <td mat-cell *matCellDef="let settlement">{{ source(settlement) }}</td>
                    </ng-container>
                    <ng-container matColumnDef="amount">
                      <th mat-header-cell *matHeaderCellDef>
                        <span class="cell-end">مبلغ</span>
                      </th>
                      <td mat-cell *matCellDef="let settlement">
                        <span class="cell-end">{{ settlement.amount | persianNumber }}</span>
                      </td>
                    </ng-container>
                    <tr mat-header-row *matHeaderRowDef="obligationSettlementColumns"></tr>
                    <tr
                      mat-row
                      *matRowDef="let settlement; columns: obligationSettlementColumns"
                    ></tr>
                  </table>
                </div>
              }
            }
          </app-data-sheet>

          <app-data-sheet heading="فاکتورها">
            @if (invoices().length === 0) {
              <p class="section-empty">فاکتوری از این پیش‌فاکتور در نوسا صادر نشده است.</p>
            } @else {
              <table
                mat-table
                class="table--labelled-title"
                [dataSource]="invoices()"
                aria-label="فاکتورها"
              >
                <ng-container matColumnDef="number">
                  <th mat-header-cell *matHeaderCellDef>شماره</th>
                  <td mat-cell *matCellDef="let invoice">
                    <bdi class="cell-id">{{ invoiceNumber(invoice) }}</bdi>
                  </td>
                </ng-container>
                <ng-container matColumnDef="date">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">تاریخ</span></th>
                  <td mat-cell *matCellDef="let invoice">
                    <span class="cell-end">{{
                      invoice.date ? jalali(invoice.date) : nothing
                    }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="amountForProforma">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">مبلغ برای این پیش‌فاکتور</span>
                  </th>
                  <td mat-cell *matCellDef="let invoice">
                    <span class="cell-end">{{ amount(invoice.amountForProforma) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="totalAmount">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">مبلغ کل فاکتور</span>
                  </th>
                  <td mat-cell *matCellDef="let invoice">
                    <span class="cell-end">{{ amount(invoice.totalAmount) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="status">
                  <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                  <td mat-cell *matCellDef="let invoice">{{ invoiceStatus(invoice) }}</td>
                </ng-container>
                <ng-container matColumnDef="actions">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="visually-hidden">اقدامات</span>
                  </th>
                  <td mat-cell *matCellDef="let invoice" class="cell-actions">
                    @if (invoice.canConvert) {
                      <button
                        matButton="outlined"
                        type="button"
                        class="button--small"
                        [attr.aria-label]="convertLabel(invoice)"
                        (click)="convert(current, invoice)"
                      >
                        <mat-icon appIcon="invoice" />
                        تبدیل
                      </button>
                    }
                    @if (invoice.canUndo) {
                      <button
                        matButton
                        type="button"
                        class="button--small"
                        [attr.aria-label]="undoLabel(invoice)"
                        (click)="undo(current, invoice)"
                      >
                        <mat-icon appIcon="undo" />
                        برگشت تبدیل
                      </button>
                    }
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="invoiceColumns"></tr>
                <tr mat-row *matRowDef="let invoice; columns: invoiceColumns"></tr>
              </table>
            }
            @if (returns().length) {
              <app-invoice-returns [returns]="returns()" />
            }
          </app-data-sheet>

          <app-data-sheet heading="سابقه تغییرات">
            @if (current.history.length === 0) {
              <app-empty-state message="هنوز تغییری ثبت نشده است." />
            } @else {
              <table mat-table [dataSource]="history()" aria-label="سابقه">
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

                <ng-container matColumnDef="move">
                  <th mat-header-cell *matHeaderCellDef>تغییر</th>
                  <td mat-cell *matCellDef="let entry">{{ historyLabel(entry) }}</td>
                </ng-container>

                <ng-container matColumnDef="reason">
                  <th mat-header-cell *matHeaderCellDef>دلیل</th>
                  <td mat-cell *matCellDef="let entry" class="history__reason">
                    {{ entry.reason || nothing }}
                  </td>
                </ng-container>

                <ng-container matColumnDef="approvalDate">
                  <th mat-header-cell *matHeaderCellDef>تاریخ تأیید</th>
                  <td mat-cell *matCellDef="let entry">
                    <span class="cell-end">{{
                      entry.approvalDate ? jalali(entry.approvalDate) : nothing
                    }}</span>
                  </td>
                </ng-container>

                <tr mat-header-row *matHeaderRowDef="historyColumns"></tr>
                <tr mat-row *matRowDef="let entry; columns: historyColumns"></tr>
              </table>
            }
          </app-data-sheet>
        }
      </div>
    }
  `,
  styleUrl: './proforma-page.scss',
})
export class ProformaPage {
  private readonly gateway = inject(ProformasGateway);
  private readonly dialog = inject(MatDialog);

  /** The route's `:reference`, bound by `withComponentInputBinding()`. */
  readonly reference = input.required<string>();

  protected readonly historyColumns = HISTORY_COLUMNS;
  protected readonly termColumns = TERM_COLUMNS;
  protected readonly deliveryColumns = DELIVERY_COLUMNS;
  protected readonly obligationColumns = OBLIGATION_COLUMNS;
  protected readonly obligationSettlementColumns = OBLIGATION_SETTLEMENT_COLUMNS;
  protected readonly invoiceColumns = INVOICE_COLUMNS;
  protected readonly nothing = NOTHING;
  protected readonly notRecorded = NOT_RECORDED;
  protected readonly titles = SETTLEMENT_DIALOG_TITLES;

  /** Re-read after a move (`reloading` keeps the page on screen); reset for another reference. */
  protected readonly proformaResource = rxResource({
    params: () => this.reference(),
    stream: ({ params: reference }) => this.gateway.get(reference),
  });

  protected readonly proforma = computed<AppProformaDetail | undefined>(() =>
    this.proformaResource.hasValue() ? this.proformaResource.value() : undefined,
  );

  /** Typed explicitly: the table's row context otherwise infers `any`. */
  protected readonly history = computed<readonly AppProformaMove[]>(
    () => this.proforma()?.history ?? [],
  );

  protected readonly terms = computed<readonly AppSettlementTerm[]>(
    () => this.proforma()?.settlementTerms?.terms ?? [],
  );

  protected readonly deliveries = computed<readonly AppDelivery[]>(
    () => this.proforma()?.deliveries ?? [],
  );

  /** The active obligations first, then the ones out of the reckoning — each part in the API's order. */
  protected readonly obligations = computed<readonly AppObligation[]>(() => {
    const all = this.proforma()?.obligations ?? [];
    return [
      ...all.filter((obligation) => obligation.state === 'active'),
      ...all.filter((obligation) => obligation.state !== 'active'),
    ];
  });

  /** Area 4: the firm obligations something settles, each with its own table of settlements. */
  protected readonly settledObligations = computed<readonly AppObligation[]>(() =>
    this.obligations().filter((obligation) => obligation.settlements.length > 0),
  );

  /** Area 7b: what a close released, which is why they owe less than what is unsettled. */
  protected readonly releases = computed<readonly AppObligation[]>(() =>
    this.obligations().filter(({ released }) => released !== null && released > 0),
  );

  /** Area 7b: why a void or a close has no button. */
  protected readonly blocked = computed(() => {
    const proforma = this.proforma();
    return proforma ? blockedEndings(proforma.endings) : [];
  });

  /** Area 7: what was returned of each invoice, listed under the table. */
  protected readonly returns = computed<readonly InvoiceReturn[]>(() =>
    this.invoices().flatMap((invoice) =>
      invoice.returns.map((part) => ({ part, invoice: `فاکتور ${invoiceName(invoice)}` })),
    ),
  );
  protected readonly invoices = computed<readonly AppProformaInvoice[]>(
    () => this.proforma()?.invoices ?? [],
  );

  /** Terms and deliveries are written only while awaiting or approved (design T9). */
  protected readonly editable = computed(() => {
    const status = this.proforma()?.status;
    return status === 'awaiting' || status === 'approved';
  });

  protected readonly heading = computed(() => {
    const number = this.proforma()?.number;
    return number ? `پیش‌فاکتور ${number}` : 'پیش‌فاکتور';
  });

  protected readonly failure = computed<Failure | undefined>(() => {
    const error = this.proformaResource.error();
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

  /** A move was taken: once the pro-forma is read again, focus goes to the heading. */
  private readonly focusHeadingOnceRead = signal(false);

  constructor() {
    effect(() => {
      if (this.focusHeadingOnceRead() && !this.proformaResource.isLoading()) {
        this.headingElement()?.nativeElement.focus();
        this.focusHeadingOnceRead.set(false);
      }
    });
  }

  protected open(move: AppProformaMoveKind, proforma: AppProformaDetail): void {
    // Read again, its amounts are old; the button stays focusable, so it still takes clicks.
    if (this.proformaResource.isLoading()) {
      return;
    }
    const statusChanged = () => this.proformaResource.reload();
    const ref =
      move === 'approve'
        ? this.dialog.open<ProformaApprovalDialog, ProformaApprovalDialogData, boolean>(
            ProformaApprovalDialog,
            { data: { proforma, statusChanged } },
          )
        : this.dialog.open<ProformaReasonDialog, ProformaReasonDialogData, boolean>(
            ProformaReasonDialog,
            { data: { proforma, move, statusChanged } },
          );
    this.readAgainOnceDone(ref);
  }

  protected editTerms(proforma: AppProformaDetail): void {
    this.openSettlement(ProformaTermsDialog, proforma);
  }

  protected editDeliveries(proforma: AppProformaDetail): void {
    this.openSettlement(ProformaDeliveriesDialog, proforma);
  }

  /**
   * A settlement dialog, wide for its rows. Saved, the page reads the pro-forma again; the button
   * that opened it stays, so Material's own focus return is right.
   */
  private openSettlement(
    component: typeof ProformaTermsDialog | typeof ProformaDeliveriesDialog,
    proforma: AppProformaDetail,
  ): void {
    const data: ProformaSettlementDialogData = {
      proforma,
      changed: () => this.proformaResource.reload(),
    };
    this.dialog
      .open<unknown, ProformaSettlementDialogData, boolean>(component, {
        data,
        panelClass: 'dialog--wide',
      })
      .afterClosed()
      .subscribe((saved) => {
        if (saved === true) {
          this.proformaResource.reload();
        }
      });
  }

  /**
   * An invoice's conversion or its undo, in a dialog of its own. Done, the page reads the pro-forma
   * again and focus goes to the `<h1>`, as after a move: the row's button is gone with it.
   */
  protected convert(proforma: AppProformaDetail, invoice: AppProformaInvoice): void {
    this.openInvoiceDialog(ProformaConversionDialog, proforma, invoice, 'dialog--wide');
  }

  protected undo(proforma: AppProformaDetail, invoice: AppProformaInvoice): void {
    this.openInvoiceDialog(ProformaUndoConversionDialog, proforma, invoice);
  }

  private openInvoiceDialog(
    component: typeof ProformaConversionDialog | typeof ProformaUndoConversionDialog,
    proforma: AppProformaDetail,
    invoice: AppProformaInvoice,
    panelClass?: string,
  ): void {
    const data: ProformaInvoiceDialogData = {
      proforma,
      invoice,
      changed: () => this.proformaResource.reload(),
    };
    this.readAgainOnceDone(
      this.dialog.open<unknown, ProformaInvoiceDialogData, boolean>(component, {
        data,
        panelClass,
      }),
    );
  }

  /**
   * Area 7b: a link recorded or removed. Done, the page reads the pro-forma again and focus goes to
   * the `<h1>`, as after a move: the button is gone with it.
   */
  protected link(kind: AppLinkKind, proforma: AppProformaDetail): void {
    const changed = () => this.proformaResource.reload();
    this.readAgainOnceDone(
      this.dialog.open<ProformaLinkDialog, ProformaLinkDialogData, boolean>(ProformaLinkDialog, {
        data: { proforma, kind, changed },
      }),
    );
  }

  protected unlink(link: AppProformaLink, proforma: AppProformaDetail): void {
    const changed = () => this.proformaResource.reload();
    this.readAgainOnceDone(
      this.dialog.open<ProformaUnlinkDialog, ProformaUnlinkDialogData, boolean>(
        ProformaUnlinkDialog,
        { data: { proforma, link, changed } },
      ),
    );
  }

  private readAgainOnceDone(ref: MatDialogRef<unknown, boolean>): void {
    ref.afterClosed().subscribe((done) => {
      if (done === true) {
        this.focusHeadingOnceRead.set(true);
        this.proformaResource.reload();
      }
    });
  }

  protected releasedLine(obligation: AppObligation): string {
    return `${obligationTitle(obligation)} — ${releasedText(obligation.released ?? 0)}`;
  }

  protected obligationName(obligation: AppObligation): string {
    return obligationTitle(obligation);
  }

  /** «تسویه‌های <title>» — its table's name and heading. */
  protected settlementsTitle(obligation: AppObligation): string {
    return `تسویه‌های ${obligationTitle(obligation)}`;
  }

  protected source(settlement: AppObligationSettlement): string {
    return obligationSourceText(settlement);
  }

  protected historyLabel(entry: AppProformaMove): string {
    return historyEntryLabel(entry);
  }

  protected invoiceNumber(invoice: AppProformaInvoice | AppObligation['invoice']): string {
    return invoiceNumberText(invoice);
  }

  protected invoiceStatus(invoice: AppProformaInvoice): string {
    return INVOICE_STATUS_LABELS[invoice.status];
  }

  protected convertLabel(invoice: AppProformaInvoice): string {
    return conversionTitle(invoice);
  }

  protected undoLabel(invoice: AppProformaInvoice): string {
    return undoTitle(invoice);
  }

  /** An amount Nosa no longer gives reads «-». */
  protected amount(value: number | null): string {
    return value === null ? NOTHING : formatPersianNumber(value);
  }

  protected termsState(proforma: AppProformaDetail): string {
    return termsStateText(proforma.settlementTerms);
  }

  protected termsSum(settlement: NonNullable<AppProformaDetail['settlementTerms']>): string {
    return termsSumText(settlement);
  }

  protected termAmount(term: AppSettlementTerm): string {
    return termAmountText(term);
  }

  protected termDue(term: AppSettlementTerm): string {
    return termDueText(term);
  }

  protected methods(methods: AppSettlementTerm['methods']): string {
    return methodsText(methods);
  }

  protected obligationKind(obligation: AppObligation): string {
    return obligationKindText(obligation);
  }

  protected obligationState(obligation: AppObligation): string {
    return obligationStateText(obligation);
  }

  /** A calendar day that may not be known yet: Jalali, or «نامشخص». */
  protected calendarDay(isoDate: string | null): string {
    return isoDate === null ? UNKNOWN_DATE : formatJalaliCalendarDate(isoDate);
  }

  protected moveLabel(move: AppProformaMoveKind): string {
    return MOVE_LABELS[move];
  }

  protected moveIcon(move: AppProformaMoveKind): IconName {
    return MOVE_ICONS[move];
  }

  protected flagFix(flag: AppProformaFlag): string {
    return FLAG_FIXES[flag];
  }

  /** An ISO calendar date as a visitor reads it: Jalali, Persian digits. */
  protected jalali(isoDate: string): string {
    return formatJalaliCalendarDate(isoDate);
  }

  /** An instant on Tehran's wall clock, as the business states it: `۱۴۰۵/۰۹/۱۵ ۱۱:۳۰`. */
  protected instant(iso: string): string {
    return iso === '' ? NOTHING : formatTehranJalaliDateTime(iso);
  }
}
