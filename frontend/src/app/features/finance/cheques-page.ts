import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  input,
  linkedSignal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { apply, form, FormField } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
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
import { RouterLink } from '@angular/router';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { dateRangeSchema, EMPTY_DATE_RANGE } from '../../core/date/date-range-form';
import { AppCheque, ChequesGateway } from '../../core/finance/cheques-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PageHeader } from '../../ui/page-header/page-header';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { SearchableSelect } from '../../ui/searchable-select/searchable-select';
import { CHEQUE_STATES, chequeStateLabel, chequeStateText } from './account-labels';
import { keepInAddress } from './address-filters';
import {
  admitsCheque,
  ChequeFilter,
  chequeAddressOf,
  chequeFilterFrom,
  chequeTotals,
  chequeWarningsText,
} from './cheque-labels';
import { customerFilterOptions, customerText, EVERY_CUSTOMER } from './finance-customers';
import { readFailure } from './read-failure';

const EVERYTHING: ChequeFilter = { customer: '', range: EMPTY_DATE_RANGE, state: '' };

const sameFilter = (one: ChequeFilter, other: ChequeFilter): boolean =>
  one.customer === other.customer &&
  one.state === other.state &&
  one.range.from?.getTime() === other.range.from?.getTime() &&
  one.range.to?.getTime() === other.range.to?.getTime();

/**
 * `/finance/cheques` — «مالی › چک‌های دریافتی» (finance area 8, design
 * `2026-12-22-finance-follow-up-design.md`): the cheques received since the finance start date, by due
 * date, whoever they came from. Read-only: a cheque is acted on in its customer's account.
 *
 * One read answers all of it. It opens on what is due today or later, by the API's own «today»; the
 * filters narrow it here and live in the address, where a missing `from` is today and an empty one no
 * start. A range the wrong way round lists nothing.
 *
 * The markup is a contract: the table «چک‌های دریافتی», the totals each in an element of its own, and
 * the sentences on what is not listed.
 */
@Component({
  selector: 'app-cheques-page',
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
    RouterLink,
    RowsPaginator,
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './cheques-page.html',
  styleUrl: './cheques-page.scss',
})
export class ChequesPage {
  private readonly gateway = inject(ChequesGateway);

  /** The address's filters, bound from its query. */
  readonly customer = input<string>();
  readonly from = input<string>();
  readonly to = input<string>();
  readonly state = input<string>();

  /** Not the customer's box, which opens its list on focus. */
  private readonly stateSelect = viewChild(MatSelect);

  protected readonly everyCustomer = EVERY_CUSTOMER;
  protected readonly states = CHEQUE_STATES;
  protected readonly stateLabel = chequeStateLabel;
  protected readonly columns = [
    'dueDate',
    'number',
    'customer',
    'receivedOn',
    'amount',
    'unallocated',
    'state',
    'warnings',
  ];

  protected readonly chequesResource = rxResource({ stream: () => this.gateway.list() });

  protected readonly failure = computed(() =>
    this.chequesResource.isLoading() ? undefined : readFailure(this.chequesResource.error()),
  );

  protected readonly list = computed(() =>
    this.chequesResource.hasValue() ? this.chequesResource.value() : null,
  );

  private readonly addressed = computed<ChequeFilter>(
    () => {
      const list = this.list();
      return list === null
        ? EVERYTHING
        : chequeFilterFrom(
            {
              customer: this.customer(),
              from: this.from(),
              to: this.to(),
              state: this.state(),
            },
            list,
          );
    },
    { equal: sameFilter },
  );

  private readonly filter = linkedSignal(() => this.addressed());
  protected readonly filterForm = form(this.filter, (path) => {
    apply(path.range, dateRangeSchema);
  });

  protected readonly rangeRefused = computed(() => !this.filterForm.range().valid());

  private readonly shown = computed<readonly AppCheque[]>(() =>
    this.rangeRefused() ? [] : this.admitted(this.filter()),
  );

  protected readonly paged = new PagedRows(this.shown, this.filter);
  protected readonly totals = computed(() => chequeTotals(this.shown()));
  protected readonly customerOptions = computed(() =>
    customerFilterOptions(this.list()?.items ?? []),
  );

  /** Why a state may look empty: its cheques fall outside the range. Said only when none is listed. */
  protected readonly outsideRange = computed(() => {
    const filter = this.filter();
    if (filter.state === '' || this.rangeRefused() || this.shown().length > 0) {
      return undefined;
    }
    const outside = this.admitted({ ...filter, range: EMPTY_DATE_RANGE }).length;
    return outside === 0
      ? undefined
      : `${formatPersianNumber(outside)} چک با این وضعیت بیرون بازه است.`;
  });

  protected readonly mismatched = computed(() => {
    const { count = 0, amount = 0 } = this.list()?.mismatchedLines ?? {};
    return count === 0
      ? null
      : `${formatPersianNumber(count)} سطر چک به مبلغ ${formatPersianNumber(amount)} ریال`;
  });

  protected readonly receivedFrom = computed(() =>
    formatJalaliCalendarDate(this.list()?.receivedFrom ?? ''),
  );

  protected readonly calendarDay = formatJalaliCalendarDate;
  protected readonly customerText = customerText;
  protected readonly warningsText = chequeWarningsText;

  constructor() {
    keepInAddress(
      computed(() => this.addressOf(this.filter())),
      computed(() => this.addressOf(this.addressed())),
    );

    // A bound is picked in a popup, so its field is not "touched" until focus leaves it, and a range
    // the wrong way round would sit there unexplained. Any change to the range shows its error.
    effect(() => {
      this.filter();
      untracked(() => {
        this.filterForm.range.from().markAsTouched();
        this.filterForm.range.to().markAsTouched();
      });
    });
  }

  protected clearRange(): void {
    this.filter.update((filter) => ({ ...filter, range: EMPTY_DATE_RANGE }));
  }

  /** From the empty state, whose button goes with it: the focus moves to a filter first. */
  protected clearRangeFromEmpty(): void {
    this.stateSelect()?.focus();
    this.clearRange();
  }

  protected stateText(cheque: AppCheque): string {
    return chequeStateText({ cheque });
  }

  private admitted(filter: ChequeFilter): readonly AppCheque[] {
    return (this.list()?.items ?? []).filter((cheque) => admitsCheque(filter, cheque));
  }

  private addressOf(filter: ChequeFilter) {
    const list = this.list();
    return list === null ? null : chequeAddressOf(filter, list.today);
  }
}
