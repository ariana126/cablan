import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  linkedSignal,
  signal,
  untracked,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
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
import { RouterLink } from '@angular/router';

import { formatJalaliCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import {
  DateRangeFormModel,
  dateRangeSchema,
  EMPTY_DATE_RANGE,
} from '../../core/date/date-range-form';
import {
  AppSalesPlan,
  AppSalesPlanColumn,
  AppSalesPlanDecision,
  AppSalesPlanPeriod,
  AppSalesPlanQuery,
  AppSalesPlanRow,
  SalesPlanGateway,
} from '../../core/finance/sales-plan-gateway';
import { PROBLEM, toProblemDetails } from '../../core/http/problem-details';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PageHeader } from '../../ui/page-header/page-header';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import {
  SearchableSelect,
  SearchableSelectOption,
} from '../../ui/searchable-select/searchable-select';
import { SalesPlanEntriesDialog, SalesPlanEntriesDialogData } from './sales-plan-entries-dialog';
import {
  dataUntilText,
  DECISION_KIND_LABELS,
  decisionTotals,
  figureName,
  figureText,
  figureTitle,
  GOODS_SETTLEMENT_NOTE,
  invoicesWithoutProformaText,
  NO_DECISIONS,
  NO_FIGURE,
  periodLabel,
  planCustomerText,
  rangeRefusal,
  recordLink,
  SALES_PLAN_COLUMN_LABELS,
  SALES_PLAN_COLUMNS,
  WAITING_EXPLANATION,
  waitingTexts,
} from './sales-plan-labels';

/** «همه مشتریان»: the picker's empty value, and the option that leads back to it. */
const EVERY_CUSTOMER = 'همه مشتریان';

const sameQuery = (
  one: AppSalesPlanQuery | undefined,
  other: AppSalesPlanQuery | undefined,
): boolean =>
  one?.by === other?.by &&
  one?.from === other?.from &&
  one?.to === other?.to &&
  one?.detailCode === other?.detailCode;

const isoOrNull = (date: Date | null): string | null =>
  date === null ? null : toIsoCalendarDate(date);

/**
 * `/finance/sales-plan` — «مالی › تراز فروش» (finance area 6, design
 * `2026-12-22-finance-sales-cash-plan-design.md`): what each Jalali month or day brought in, which
 * cheques fall due in it and what it is owed, for every customer or one. Read-only.
 *
 * - **One read answers everything on the page**, the records behind each figure included, so a figure
 *   opens without asking again and its details add up to it.
 * - **The figures on screen are always the current choice's, or closed.** The previous answer stays
 *   while the next one loads, its figures disabled; a choice made meanwhile cancels the read before
 *   it; a range that is refused shows no plan at all.
 * - **The range is only what was picked.** Nothing picked sends nothing: the API opens on the current
 *   Jalali month and goes on to the last one with an amount. Changing the period lets the range go.
 *
 * The markup is a contract: tables «تراز فروش» («جمع» its `tfoot`, over the whole range whatever the
 * page) and «نیازمند تعیین تکلیف», the figures' names (`figureName`) and the sentences, all worded in
 * `sales-plan-labels.ts`.
 */
@Component({
  selector: 'app-sales-plan-page',
  imports: [
    DataSheet,
    ErrorBanner,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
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
    MatIcon,
    MatRow,
    MatRowDef,
    MatTable,
    PageHeader,
    RouterLink,
    RowsPaginator,
    SearchableSelect,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './sales-plan-page.html',
  styleUrl: './sales-plan-page.scss',
})
export class SalesPlanPage {
  private readonly gateway = inject(SalesPlanGateway);
  private readonly dialog = inject(MatDialog);

  protected readonly everyCustomer = EVERY_CUSTOMER;
  protected readonly waitingExplanation = WAITING_EXPLANATION;
  protected readonly goodsSettlementNote = GOODS_SETTLEMENT_NOTE;
  protected readonly noDecisions = NO_DECISIONS;

  protected readonly figureColumns = SALES_PLAN_COLUMNS;
  protected readonly columnLabels = SALES_PLAN_COLUMN_LABELS;
  protected readonly planColumns = ['period', ...SALES_PLAN_COLUMNS, 'unallocated'];
  protected readonly decisionColumns = ['kind', 'customer', 'title', 'dueDate', 'amount'];

  protected readonly by = signal<AppSalesPlanPeriod>('month');

  private readonly customerModel = signal({ detailCode: '' });
  protected readonly customerForm = form(this.customerModel);

  private readonly rangeModel = signal<DateRangeFormModel>(EMPTY_DATE_RANGE);
  protected readonly rangeForm = form(this.rangeModel, dateRangeSchema);

  /** What is asked for; `undefined`, which asks nothing, while the range is the wrong way round. */
  private readonly query = computed<AppSalesPlanQuery | undefined>(
    () => {
      if (!this.rangeForm().valid()) {
        return undefined;
      }
      const { from, to } = this.rangeModel();
      const { detailCode } = this.customerModel();
      return {
        by: this.by(),
        from: isoOrNull(from),
        to: isoOrNull(to),
        detailCode: detailCode === '' ? null : detailCode,
      };
    },
    { equal: sameQuery },
  );

  protected readonly planResource = rxResource({
    params: () => this.query(),
    stream: ({ params }) => this.gateway.plan(params),
  });

  /** The last answer, whatever has been chosen since. */
  private readonly lastPlan = linkedSignal<AppSalesPlan | undefined, AppSalesPlan | null>({
    source: () => (this.planResource.hasValue() ? this.planResource.value() : undefined),
    computation: (value, previous) => value ?? previous?.value ?? null,
  });

  /** Why the last read failed; nothing while another one is on its way. */
  private readonly failure = computed(() =>
    this.planResource.isLoading() ? undefined : this.planResource.error(),
  );

  /** The plan on screen: the last answer, unless the choice now made has none. */
  protected readonly plan = computed(() =>
    this.query() === undefined || this.failure() !== undefined ? null : this.lastPlan(),
  );

  protected readonly rangeRefused = computed(() => this.query() === undefined);

  protected readonly salesDataUnavailable = computed(() => {
    const error = this.failure();
    return (
      error instanceof HttpErrorResponse &&
      toProblemDetails(error)?.type === PROBLEM.salesDataUnavailable
    );
  });

  /** Any other failure, in words; one another read may cure offers it. */
  protected readonly failureMessage = computed<{ text: string; retry?: string } | null>(() => {
    const error = this.failure();
    if (error === undefined) {
      return null;
    }
    const refusal = rangeRefusal(error);
    if (refusal !== null) {
      return { text: refusal };
    }
    return error instanceof HttpErrorResponse && error.status === 403
      ? { text: 'شما دسترسی لازم برای مشاهده این بخش را ندارید.' }
      : { text: 'تراز فروش بارگذاری نشد.', retry: 'تلاش دوباره' };
  });

  /** Offered from the last answer, so the list stays while another one loads. */
  protected readonly customerOptions = computed<SearchableSelectOption[]>(() => [
    { value: '', label: EVERY_CUSTOMER },
    ...(this.lastPlan()?.customers ?? []).map(({ detailCode, name }) => ({
      value: detailCode,
      label: name === null ? detailCode : `${name} — ${detailCode}`,
      chosenLabel: name ?? detailCode,
    })),
  ]);

  protected readonly pagedRows = new PagedRows(
    computed(() => this.plan()?.rows ?? []),
    this.query,
  );

  protected readonly pagedDecisions = new PagedRows(
    computed(() => this.plan()?.decisions ?? []),
    this.query,
  );

  protected readonly kindTotals = computed(() => decisionTotals(this.plan()?.decisions ?? []));

  protected readonly waiting = computed(() => {
    const waiting = this.plan()?.waiting;
    return waiting && (waiting.unallocated !== 0 || waiting.credit !== 0)
      ? waitingTexts(waiting)
      : null;
  });

  protected readonly invoicesNotice = computed(() => {
    const invoices = this.plan()?.invoicesWithoutProforma;
    return invoices && invoices.count > 0 ? invoicesWithoutProformaText(invoices) : null;
  });

  protected readonly beyondRange = computed(() => {
    const plan = this.plan();
    // ISO dates: the later one is the greater text.
    return plan !== null && plan.dataUntil !== null && plan.dataUntil > plan.to
      ? dataUntilText(plan.dataUntil)
      : null;
  });

  protected readonly figureText = figureText;
  protected readonly linkOf = recordLink;

  constructor() {
    // A bound is picked in a popup, so its field is not "touched" until focus leaves it, and a range
    // the wrong way round would sit there unexplained. Any change to the range shows its error.
    effect(() => {
      this.rangeModel();
      untracked(() => {
        this.rangeForm.from().markAsTouched();
        this.rangeForm.to().markAsTouched();
      });
    });
  }

  protected chooseBy(by: AppSalesPlanPeriod): void {
    this.by.set(by);
    this.clearRange();
  }

  protected clearRange(): void {
    this.rangeModel.set(EMPTY_DATE_RANGE);
  }

  /** A row's period as the answer on screen has it, which the toggle may already have left. */
  protected periodOf(row: AppSalesPlanRow): string {
    return periodLabel(this.plan()?.by ?? 'month', row.from);
  }

  protected nameOf(column: AppSalesPlanColumn, row: AppSalesPlanRow): string {
    return figureName(column, this.periodOf(row), row[column]);
  }

  protected openFigure(column: AppSalesPlanColumn, row: AppSalesPlanRow): void {
    const plan = this.plan();
    if (plan === null || this.planResource.isLoading()) {
      return;
    }
    this.dialog.open<SalesPlanEntriesDialog, SalesPlanEntriesDialogData>(SalesPlanEntriesDialog, {
      panelClass: 'dialog--wide',
      data: {
        title: figureTitle(column, this.periodOf(row)),
        entries: plan.entries.filter(
          (entry) => entry.column === column && entry.date >= row.from && entry.date <= row.to,
        ),
      },
    });
  }

  protected kindText(decision: AppSalesPlanDecision): string {
    return DECISION_KIND_LABELS[decision.kind];
  }

  protected customerText(decision: AppSalesPlanDecision): string {
    return planCustomerText(decision.customer);
  }

  protected dueDateText(decision: AppSalesPlanDecision): string {
    return decision.dueDate === null ? NO_FIGURE : formatJalaliCalendarDate(decision.dueDate);
  }
}
