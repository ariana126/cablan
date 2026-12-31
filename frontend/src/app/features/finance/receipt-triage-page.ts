import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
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

import { formatJalaliCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import { AppTriageReceipt, ReceiptTriageGateway } from '../../core/finance/receipt-triage-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PageHeader } from '../../ui/page-header/page-header';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { NOTHING, receiptKindText } from './account-labels';
import { AccountReasonDialog, AccountReasonDialogData } from './account-reason-dialog';
import { keepInAddress } from './address-filters';
import { readFailure } from './read-failure';
import {
  ReceiptTriageHistoryDialog,
  ReceiptTriageHistoryDialogData,
} from './receipt-triage-history-dialog';
import {
  pendingTotalText,
  receiptActionName,
  TRIAGE_DECISION_LABELS,
  TRIAGE_HISTORY,
  TRIAGE_STATE_LABELS,
  TRIAGE_STATE_OPTIONS,
  triageAddressOf,
  TriageFilter,
  triageFilterFrom,
  triageReceiptNames,
} from './receipt-triage-labels';
import { ReceiptTriageState } from './receipt-triage-state';
import { accountRefusal, isReceiptDecisionStale } from './server-errors';

const sameFilter = (one: TriageFilter, other: TriageFilter): boolean =>
  one.state === other.state && one.date?.getTime() === other.date?.getTime();

/**
 * `/finance/receipt-triage` — «خزانه › دریافت پرداخت» (design
 * `2026-12-28-finance-receipt-triage-design.md`): where the treasurer allocates each receipt of a
 * customer to sales or sets it aside. Sales sees only what was allocated to it here.
 *
 * It opens on the pending ones. The filters are the API's to apply and live in the address; unlike the
 * cheque list's they need no answer to be understood.
 *
 * **A receipt's `version` is its customer's**: one decision makes it old on every row of that
 * customer. So no other decision is taken until the list has been read again.
 *
 * The markup is a contract: the table «دریافت‌ها», the page's only `<dl>` with the pending total, and
 * each row's buttons, named by the word they show and their receipt.
 */
@Component({
  selector: 'app-receipt-triage-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    FormField,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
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
    PageHeader,
    PersianNumberPipe,
    ReceiptTriageState,
    RowsPaginator,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './receipt-triage-page.html',
  styleUrl: './receipt-triage-page.scss',
})
export class ReceiptTriagePage {
  private readonly gateway = inject(ReceiptTriageGateway);
  private readonly dialog = inject(MatDialog);

  /** The address's filters, bound from its query. */
  readonly state = input<string>();
  readonly date = input<string>();

  private readonly header = viewChild.required(PageHeader);

  protected readonly stateOptions = TRIAGE_STATE_OPTIONS;
  protected readonly pendingLabel = TRIAGE_STATE_LABELS.pending;
  protected readonly decisionLabels = TRIAGE_DECISION_LABELS;
  protected readonly historyLabel = TRIAGE_HISTORY;
  protected readonly nothing = NOTHING;
  protected readonly columns = [
    'date',
    'voucher',
    'customer',
    'kind',
    'description',
    'chequeNumber',
    'chequeDue',
    'amount',
    'state',
    'actions',
  ];

  private readonly addressed = computed(
    () => triageFilterFrom({ state: this.state(), date: this.date() }),
    { equal: sameFilter },
  );
  private readonly filter = linkedSignal<TriageFilter>(() => this.addressed());
  protected readonly filterForm = form(this.filter);
  /** The same choice made again, or come back from the address, reads nothing. */
  private readonly asked = computed(() => this.filter(), { equal: sameFilter });

  /** Counts the reads that a write made worthless while they were in flight. */
  private readonly outdatedReads = signal(0);
  protected readonly triageResource = rxResource({
    params: () => ({ ...this.asked(), outdatedReads: this.outdatedReads() }),
    stream: ({ params: { state, date } }) =>
      this.gateway.list({ state, date: date === null ? null : toIsoCalendarDate(date) }),
  });

  protected readonly failure = computed(() =>
    this.triageResource.isLoading() ? undefined : readFailure(this.triageResource.error()),
  );

  protected readonly triage = computed(() =>
    this.triageResource.hasValue() ? this.triageResource.value() : null,
  );
  private readonly receipts = computed<readonly AppTriageReceipt[]>(
    () => this.triage()?.rows ?? [],
  );
  private readonly names = computed(() => triageReceiptNames(this.receipts()));
  protected readonly paged = new PagedRows(this.receipts, this.asked);

  /** Only where the filter lets a pending one through. */
  protected readonly pendingTotal = computed(() => {
    const triage = this.triage();
    const { state } = this.asked();
    return triage !== null && (state === 'pending' || state === 'all')
      ? pendingTotalText(triage.pendingTotal)
      : undefined;
  });

  protected readonly emptyMessage = computed(() => {
    const { state, date } = this.asked();
    return state === 'pending' && date === null
      ? 'دریافتی منتظر تصمیم نیست.'
      : 'دریافتی با این مشخصات یافت نشد.';
  });

  /** Why the last «تخصیص به فروش» sent from its row was refused; another filter clears it. */
  protected readonly refusal = linkedSignal<TriageFilter, string | null>({
    source: () => this.asked(),
    computation: () => null,
  });

  private readonly writing = signal(false);
  protected readonly busy = computed(() => this.writing() || this.triageResource.isLoading());

  /** Once the list is read again, the focus goes to the heading: the button used may be gone. */
  private readonly focusHeadingOnceRead = signal(false);

  constructor() {
    keepInAddress(
      computed(() => triageAddressOf(this.filter())),
      computed(() => triageAddressOf(this.addressed())),
    );

    effect(() => {
      if (this.focusHeadingOnceRead() && !this.triageResource.isLoading()) {
        this.header().focusHeading();
        this.focusHeadingOnceRead.set(false);
      }
    });
  }

  protected clearDate(): void {
    this.filter.update((filter) => ({ ...filter, date: null }));
  }

  protected allocateToSales(receipt: AppTriageReceipt): void {
    // A `disabledInteractive` button keeps the focus, and its clicks.
    if (this.busy()) {
      return;
    }
    this.refusal.set(null);
    if (receipt.state === 'set-aside') {
      this.askReason(receipt, {
        title: 'تخصیص دریافت به فروش',
        intro: 'این دریافت در حساب مشتری دیده می‌شود و فروش می‌تواند از آن تخصیص دهد.',
        send: (reason) => this.gateway.allocateToSales(receipt, reason),
      });
      return;
    }
    this.writing.set(true);
    this.gateway.allocateToSales(receipt).subscribe({
      next: () => {
        this.readAgain();
        this.writing.set(false);
      },
      error: (error: unknown) => {
        this.refusal.set(accountRefusal(error).message);
        if (isReceiptDecisionStale(error)) {
          this.readAgain();
        }
        this.writing.set(false);
      },
    });
  }

  protected setAside(receipt: AppTriageReceipt): void {
    if (this.busy()) {
      return;
    }
    this.refusal.set(null);
    this.askReason(receipt, {
      title: 'کنار گذاشتن دریافت',
      intro: 'این دریافت در بخش فروش دیده نمی‌شود، مگر آنکه بعداً به فروش تخصیص یابد.',
      send: (reason) => this.gateway.setAside(receipt, reason),
    });
  }

  protected showHistory(receipt: AppTriageReceipt): void {
    this.dialog.open<ReceiptTriageHistoryDialog, ReceiptTriageHistoryDialogData>(
      ReceiptTriageHistoryDialog,
      {
        panelClass: 'dialog--wide',
        data: { subtitle: this.subtitleOf(receipt), read: () => this.gateway.history(receipt) },
      },
    );
  }

  private askReason(
    receipt: AppTriageReceipt,
    data: Pick<AccountReasonDialogData, 'title' | 'intro' | 'send'>,
  ): void {
    let overtaken = false;
    this.dialog
      .open<AccountReasonDialog, AccountReasonDialogData, boolean>(AccountReasonDialog, {
        data: {
          ...data,
          subtitle: this.subtitleOf(receipt),
          isStale: isReceiptDecisionStale,
          changed: () => {
            overtaken = true;
            this.reload();
          },
        },
      })
      .afterClosed()
      .subscribe((done) => {
        if (done === true) {
          this.readAgain();
        } else if (overtaken) {
          this.focusHeadingOnceRead.set(true);
        }
      });
  }

  private readAgain(): void {
    this.focusHeadingOnceRead.set(true);
    this.reload();
  }

  /**
   * After a write. A resource does not reload while it loads, as it does when the filter was changed
   * meanwhile, and that read may be older than the write: it is replaced. Otherwise `reload()`, which
   * keeps the rows on screen.
   */
  private reload(): void {
    if (!this.triageResource.reload()) {
      this.outdatedReads.update((count) => count + 1);
    }
  }

  private subtitleOf(receipt: AppTriageReceipt): string {
    return `${this.nameOf(receipt)} — ${receipt.customerName}`;
  }

  private nameOf(receipt: AppTriageReceipt): string {
    return this.names().get(receipt) ?? '';
  }

  protected actionName(action: string, receipt: AppTriageReceipt): string {
    return receiptActionName(action, this.nameOf(receipt));
  }

  protected readonly kindText = receiptKindText;

  protected calendarDay(isoDate: string | null): string {
    return isoDate === null ? NOTHING : formatJalaliCalendarDate(isoDate);
  }
}
