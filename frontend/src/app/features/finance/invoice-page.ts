import { NgTemplateOutlet } from '@angular/common';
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
  AppInvoiceDetail,
  AppInvoiceHistoryEntry,
  AppInvoiceObligation,
  AppInvoiceTerm,
  AppSalesInvoiceFlag,
  InvoicesGateway,
} from '../../core/finance/invoices-gateway';
import { AppPaymentMethod } from '../../core/finance/proformas-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { NotFoundPage } from '../not-found/not-found-page';
import { NOTHING } from './account-labels';
import { InvoiceFlagTag } from './invoice-flag-tag';
import { InvoiceReturn, InvoiceReturns } from './invoice-returns';
import { InvoiceRemoveTermsDialog } from './invoice-remove-terms-dialog';
import { InvoiceTermsDialog, InvoiceTermsDialogData } from './invoice-terms-dialog';
import { readFailure } from './read-failure';
import {
  INVOICE_DIALOG_TITLES,
  INVOICE_HISTORY_LABELS,
  INVOICE_OBLIGATION_STATE_LABELS,
  invoiceFlagFix,
  invoiceTermAmountText,
  invoiceTermDueText,
  openProformasWarning,
  otherPayingAccounts,
  salesInvoiceTitle,
  termsLockedText,
} from './sales-invoice-labels';
import { methodsText } from './settlement-labels';

const TERM_COLUMNS = ['title', 'amount', 'methods', 'due'];
const OBLIGATION_COLUMNS = [
  'title',
  'amount',
  'dueDate',
  'methods',
  'settled',
  'stillOwed',
  'state',
];
const HISTORY_COLUMNS = ['by', 'at', 'action', 'reason'];

const OF_PROFORMAS =
  'همه این فاکتور از پیش‌فاکتور صادر شده است؛ شرایط تسویه و تعهدات آن در صفحه پیش‌فاکتور است.';
const LOST_OF_PROFORMAS =
  'این فاکتور در نوسا یافت نشد. مرجوعی‌های آن از پیش‌فاکتور است؛ شرایط تسویه و تعهدات را در صفحه پیش‌فاکتور ببینید.';

/**
 * `/finance/invoices/:reference` — one sales invoice without a pro-forma (finance area 3b): what Nosa
 * holds of it, its warnings, the settlement terms agreed for it, the firm obligations they made and
 * its history. The obligations are paid on the customer's account, where «مشتری» leads; one paid from
 * another account (the customer changed, or Nosa dropped the invoice) has «حساب مشتری <code>» links to
 * those beside the locked note and the customer mismatch.
 *
 * **The markup is a contract**: the `h1` «فاکتور <number>», by reference once Nosa dropped it; the
 * page's only `<dl>`, there once the invoice is read; the buttons «ثبت شرایط تسویه» / «ویرایش شرایط
 * تسویه» and «حذف شرایط تسویه», each only while the API allows it; the region «هشدارها», absent
 * without one; and the tables «شرایط تسویه»، «تعهدات»، «سابقه».
 *
 * A return of it (area 7) is said in the section «مرجوعی‌ها», absent without one, and leads to the
 * customer's account, where it is decided. An invoice wholly of pro-formas has a page only for its
 * returns: a sentence stands in for the terms and the obligations it doesn't take.
 *
 * A save or a removal closes its dialog, the invoice is read again and focus goes to the `<h1>`: the
 * button that opened the dialog may be gone. One refused as stale, or
 * because something was paid meanwhile, has the page read it again too.
 */
@Component({
  selector: 'app-invoice-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    InvoiceFlagTag,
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
    NgTemplateOutlet,
    NotFoundPage,
    PersianNumberPipe,
    RouterLink,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (failure() === 'not-found') {
      <app-not-found-page />
    } @else {
      <div class="page stack">
        <header class="proforma-head stack stack--tight">
          <a matButton class="proforma-head__back" routerLink="/finance/invoices">
            <mat-icon appIcon="back" />
            بازگشت به فاکتورهای بدون پیش‌فاکتور
          </a>
          <h1 #headingRef class="proforma-head__title" tabindex="-1">{{ heading() }}</h1>
        </header>

        @if (invoiceResource.isLoading() && !invoice()) {
          <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری فاکتور" />
        } @else if (failure(); as failed) {
          @switch (failed) {
            @case ('sales-data-unavailable') {
              <app-error-banner
                message="اطلاعات نوسا در دسترس نیست."
                detail="فاکتورها مستقیم از نوسا خوانده می‌شوند؛ کمی بعد دوباره تلاش کنید."
                retryLabel="تلاش دوباره"
                (retry)="invoiceResource.reload()"
              />
            }
            @case ('forbidden') {
              <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
            }
            @default {
              <app-error-banner
                message="فاکتور بارگذاری نشد."
                retryLabel="تلاش دوباره"
                (retry)="invoiceResource.reload()"
              />
            }
          }
        } @else if (invoice(); as current) {
          <section class="facts-panel" aria-labelledby="invoice-facts-heading">
            <h2 id="invoice-facts-heading" class="panel-title">مشخصات</h2>
            <dl class="facts">
              <div class="fact">
                <dt>مشتری</dt>
                <dd>
                  @if (current.customer; as customer) {
                    <a
                      class="customer-link"
                      [routerLink]="['/finance/customer-accounts', customer.detailCode]"
                    >
                      @if (customer.name) {
                        {{ customer.name }}
                        (<bdi class="cell-id">{{ customer.detailCode }}</bdi
                        >)
                      } @else {
                        <bdi class="cell-id">{{ customer.detailCode }}</bdi>
                      }
                    </a>
                  } @else {
                    {{ nothing }}
                  }
                </dd>
              </div>
              <div class="fact">
                <dt>تاریخ</dt>
                <dd class="fact__number">{{ jalali(current.date) }}</dd>
              </div>
              <div class="fact">
                <dt>مبلغ کل (ریال)</dt>
                <dd class="fact__number">{{ amount(current.totalAmount) }}</dd>
              </div>
              <div class="fact">
                <dt>مبلغ بدون پیش‌فاکتور (ریال)</dt>
                <dd class="fact__number">{{ amount(current.amount) }}</dd>
              </div>
            </dl>
          </section>

          @if (current.flags.length || current.openProformas.length) {
            <section class="warnings" aria-labelledby="invoice-warnings-heading">
              <h2 id="invoice-warnings-heading" class="panel-title">هشدارها</h2>
              <ul class="warnings__list">
                @for (flag of current.flags; track flag) {
                  <li class="warning">
                    <app-invoice-flag-tag [flag]="flag" />
                    <span class="visually-hidden">: </span>
                    <span class="warning__fix"
                      >{{ flagFix(flag, current) }}
                      @if (flag === 'customer-mismatch') {
                        <ng-container [ngTemplateOutlet]="payingAccounts" />
                      }
                    </span>
                  </li>
                }
                @if (current.openProformas.length) {
                  <li class="warning">
                    <span class="warning__fix">{{ openProformas(current) }}</span>
                  </li>
                }
              </ul>
            </section>
          }

          @if (returns().length) {
            <app-data-sheet heading="مرجوعی‌ها">
              <app-invoice-returns [returns]="returns()" />
            </app-data-sheet>
          }

          @if (ofProformas()) {
            <p class="of-proformas">{{ ofProformas() }}</p>
          } @else {
            <app-data-sheet heading="شرایط تسویه">
              @if (current.canSaveTerms) {
                <button
                  sheetActions
                  [matButton]="current.terms ? 'outlined' : 'filled'"
                  type="button"
                  (click)="editTerms(current)"
                >
                  <mat-icon [appIcon]="current.terms ? 'edit' : 'add'" />
                  {{ current.terms ? titles.edit : titles.register }}
                </button>
              }
              @if (current.canRemoveTerms) {
                <button
                  sheetActions
                  matButton="outlined"
                  type="button"
                  (click)="removeTerms(current)"
                >
                  <mat-icon appIcon="delete" />
                  {{ titles.remove }}
                </button>
              }
              @if (locked()) {
                <p sheetChips class="terms-locked">
                  {{ lockedText(current) }}
                  <ng-container [ngTemplateOutlet]="payingAccounts" />
                </p>
              }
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
                  <tr mat-header-row *matHeaderRowDef="termColumns"></tr>
                  <tr mat-row *matRowDef="let term; columns: termColumns"></tr>
                </table>
              }
            </app-data-sheet>

            <app-data-sheet heading="تعهدات">
              @if (obligations().length === 0) {
                <p class="section-empty">تعهدی ثبت نشده است.</p>
              } @else {
                <table
                  mat-table
                  class="table--labelled-title"
                  [dataSource]="obligations()"
                  aria-label="تعهدات"
                >
                  <ng-container matColumnDef="title">
                    <th mat-header-cell *matHeaderCellDef>تعهد</th>
                    <td mat-cell *matCellDef="let obligation">{{ obligation.title }}</td>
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
                      <span class="cell-end">{{ jalali(obligation.dueDate) }}</span>
                    </td>
                  </ng-container>
                  <ng-container matColumnDef="methods">
                    <th mat-header-cell *matHeaderCellDef>روش پرداخت</th>
                    <td mat-cell *matCellDef="let obligation">{{ methods(obligation.methods) }}</td>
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
              }
            </app-data-sheet>
          }

          @if (!ofProformas() || history().length) {
            <app-data-sheet heading="سابقه تغییرات">
              @if (history().length === 0) {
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
                  <ng-container matColumnDef="action">
                    <th mat-header-cell *matHeaderCellDef>تغییر</th>
                    <td mat-cell *matCellDef="let entry">{{ historyLabel(entry) }}</td>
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
            </app-data-sheet>
          }
        }
      </div>
    }

    <ng-template #payingAccounts>
      @if (otherAccounts().length) {
        <span>
          تسویه‌شده از:
          @for (code of otherAccounts(); track code; let last = $last) {
            <a class="customer-link" [routerLink]="['/finance/customer-accounts', code]"
              >حساب مشتری <bdi class="cell-id">{{ code }}</bdi></a
            >{{ last ? '' : '، ' }}
          }
        </span>
      }
    </ng-template>
  `,
  styleUrls: ['./proforma-page.scss', './invoice-page.scss'],
})
export class InvoicePage {
  private readonly gateway = inject(InvoicesGateway);
  private readonly dialog = inject(MatDialog);

  /** The route's `:reference`, bound by `withComponentInputBinding()`. */
  readonly reference = input.required<string>();

  protected readonly termColumns = TERM_COLUMNS;
  protected readonly obligationColumns = OBLIGATION_COLUMNS;
  protected readonly historyColumns = HISTORY_COLUMNS;
  protected readonly titles = INVOICE_DIALOG_TITLES;
  protected readonly nothing = NOTHING;

  /** Re-read after a write (`reloading` keeps the page on screen); reset for another reference. */
  protected readonly invoiceResource = rxResource({
    params: () => this.reference(),
    stream: ({ params: reference }) => this.gateway.get(reference),
  });

  protected readonly invoice = computed<AppInvoiceDetail | undefined>(() =>
    this.invoiceResource.hasValue() ? this.invoiceResource.value() : undefined,
  );

  /** Typed explicitly: a table's row context otherwise infers `any`. */
  protected readonly terms = computed<readonly AppInvoiceTerm[]>(() => this.invoice()?.terms ?? []);
  protected readonly obligations = computed<readonly AppInvoiceObligation[]>(
    () => this.invoice()?.obligations ?? [],
  );
  protected readonly history = computed<readonly AppInvoiceHistoryEntry[]>(
    () => this.invoice()?.history ?? [],
  );

  protected readonly returns = computed<readonly InvoiceReturn[]>(() =>
    (this.invoice()?.returns ?? []).map((part) => ({ part, invoice: null })),
  );

  /**
   * What stands in for the terms of an invoice that takes none, read here only for its returns (area
   * 7); `null` for every other. One Nosa lost has no amount to tell it by, so its returns do: each of
   * a pro-forma, and the sentence says no more than that.
   */
  protected readonly ofProformas = computed<string | null>(() => {
    const invoice = this.invoice();
    if (!invoice || invoice.terms !== null || invoice.obligations.length > 0) {
      return null;
    }
    if (invoice.inNosa) {
      return invoice.amount === 0 ? OF_PROFORMAS : null;
    }
    return invoice.returns.length > 0 && invoice.returns.every((part) => part.proforma !== null)
      ? LOST_OF_PROFORMAS
      : null;
  });

  /** Terms in force that a payment, or a return's decision, holds in place. */
  protected readonly locked = computed(() => {
    const invoice = this.invoice();
    return !!invoice?.terms && !invoice.canRemoveTerms;
  });

  /** Accounts that paid it and «مشتری» doesn't lead to. */
  protected readonly otherAccounts = computed(() => {
    const invoice = this.invoice();
    return invoice ? otherPayingAccounts(invoice) : [];
  });

  protected readonly heading = computed(() => {
    const invoice = this.invoice();
    return invoice ? salesInvoiceTitle(invoice) : 'فاکتور';
  });

  protected readonly failure = computed(() => readFailure(this.invoiceResource.error()));

  private readonly headingElement = viewChild<ElementRef<HTMLElement>>('headingRef');

  /** A write was taken: once the invoice is read again, focus goes to the heading. */
  private readonly focusHeadingOnceRead = signal(false);

  constructor() {
    effect(() => {
      if (this.focusHeadingOnceRead() && !this.invoiceResource.isLoading()) {
        this.headingElement()?.nativeElement.focus();
        this.focusHeadingOnceRead.set(false);
      }
    });
  }

  protected editTerms(invoice: AppInvoiceDetail): void {
    this.open(InvoiceTermsDialog, invoice, 'dialog--wide');
  }

  protected removeTerms(invoice: AppInvoiceDetail): void {
    this.open(InvoiceRemoveTermsDialog, invoice);
  }

  private open(
    component: typeof InvoiceTermsDialog | typeof InvoiceRemoveTermsDialog,
    invoice: AppInvoiceDetail,
    panelClass?: string,
  ): void {
    const data: InvoiceTermsDialogData = {
      invoice,
      changed: () => this.invoiceResource.reload(),
    };
    this.dialog
      .open<unknown, InvoiceTermsDialogData, boolean>(component, { data, panelClass })
      .afterClosed()
      .subscribe((done) => {
        if (done === true) {
          this.focusHeadingOnceRead.set(true);
          this.invoiceResource.reload();
        }
      });
  }

  protected lockedText(invoice: AppInvoiceDetail): string {
    return termsLockedText(invoice);
  }

  protected flagFix(flag: AppSalesInvoiceFlag, invoice: AppInvoiceDetail): string {
    return invoiceFlagFix(flag, invoice);
  }

  protected openProformas(invoice: AppInvoiceDetail): string {
    return openProformasWarning(invoice.openProformas);
  }

  protected termAmount(term: AppInvoiceTerm): string {
    return invoiceTermAmountText(term);
  }

  protected termDue(term: AppInvoiceTerm): string {
    return invoiceTermDueText(term);
  }

  protected methods(methods: readonly AppPaymentMethod[]): string {
    return methodsText(methods);
  }

  protected obligationState(obligation: AppInvoiceObligation): string {
    return INVOICE_OBLIGATION_STATE_LABELS[obligation.state];
  }

  protected historyLabel(entry: AppInvoiceHistoryEntry): string {
    return INVOICE_HISTORY_LABELS[entry.action];
  }

  /** What Nosa no longer gives reads «-». */
  protected amount(value: number | null): string {
    return value === null ? NOTHING : formatPersianNumber(value);
  }

  protected jalali(isoDate: string | null): string {
    return isoDate === null ? NOTHING : formatJalaliCalendarDate(isoDate);
  }

  /** An instant on Tehran's wall clock, as the business states it: `۱۴۰۵/۱۰/۱۰ ۱۰:۰۰`. */
  protected instant(iso: string): string {
    return formatTehranJalaliDateTime(iso);
  }
}
