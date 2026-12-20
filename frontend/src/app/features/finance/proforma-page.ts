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
import { MatDialog } from '@angular/material/dialog';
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
  AppProformaDetail,
  AppProformaFlag,
  AppProformaMove,
  AppProformaMoveKind,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon, IconName } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { NotFoundPage } from '../not-found/not-found-page';
import { ProformaApprovalDialog, ProformaApprovalDialogData } from './proforma-approval-dialog';
import { ProformaFlagTag } from './proforma-flag-tag';
import { FLAG_FIXES, MOVE_LABELS } from './proforma-labels';
import { ProformaReasonDialog, ProformaReasonDialogData } from './proforma-reason-dialog';
import { ProformaStatusBadge } from './proforma-status-badge';

/** What the page writes for a history cell with nothing in it — the Gherkin's «-». */
const NOTHING = '-';

const HISTORY_COLUMNS = ['by', 'at', 'move', 'reason', 'approvalDate'];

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

            @if (current.allowedMoves.length) {
              <div class="moves" role="group" aria-label="تغییر وضعیت">
                @for (move of current.allowedMoves; track move) {
                  <button
                    [matButton]="move === 'approve' ? 'filled' : 'outlined'"
                    type="button"
                    (click)="open(move, current)"
                  >
                    <mat-icon [appIcon]="moveIcon(move)" />
                    {{ moveLabel(move) }}
                  </button>
                }
              </div>
            }
          </section>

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

          <app-data-sheet heading="سابقه تغییر وضعیت">
            @if (current.history.length === 0) {
              <app-empty-state message="هنوز تغییر وضعیتی ثبت نشده است." />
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
                  <td mat-cell *matCellDef="let entry">{{ moveLabel(entry.move) }}</td>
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
  protected readonly nothing = NOTHING;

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
    ref.afterClosed().subscribe((moved) => {
      if (moved === true) {
        this.focusHeadingOnceRead.set(true);
        this.proformaResource.reload();
      }
    });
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
