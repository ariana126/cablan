import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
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
import {
  AppCustomerAccount,
  AppStatementRow,
  AppStatementTotals,
} from '../../core/finance/customer-accounts-gateway';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { Icon } from '../../ui/icon/icon';
import { PagedRows } from '../../ui/paged-rows/paged-rows';
import { RowsPaginator } from '../../ui/paged-rows/rows-paginator';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import {
  obligationMethodsText,
  obligationName,
  proformaNumberText,
  UNDO_OPENING_OBLIGATION,
} from './account-labels';
import { releasedText } from './link-labels';
import { figureText, rialsOrNone } from './sales-plan-labels';

const KIND_LABELS: Readonly<Record<AppStatementRow['kind'], string>> = {
  firm: 'قطعی',
  forecast: 'پیش‌بینی',
};

const STATE_LABELS: Readonly<Record<AppStatementRow['state'], string>> = {
  open: 'باز',
  overdue: 'سررسیدگذشته',
  settled: 'تسویه‌شده',
};

const TOTAL_LABELS: Readonly<Record<keyof AppStatementTotals, string>> = {
  amount: 'مبلغ',
  settled: 'تسویه‌شده',
  released: 'آزادشده',
  stillOwed: 'باقی‌مانده',
  overdue: 'سررسیدگذشته',
};

const COLUMNS = [
  'dueDate',
  'kind',
  'proforma',
  'title',
  'methods',
  'amount',
  'settled',
  'stillOwed',
  'state',
];

/** A row of «جمع تعهدات». */
interface KindTotals extends AppStatementTotals {
  readonly kind: AppStatementRow['kind'];
}

/**
 * «صورت‌حساب تعهدات» on a customer's account (finance area 8, design
 * `2026-12-22-finance-follow-up-design.md`): every active obligation, firm and forecast, by due date,
 * and what each kind comes to. Nothing received is subtracted until it settles an obligation, which
 * the section says while there is any. Nothing is settled here: that is done from the receipts and
 * the credit, and only of the account's firm obligations. Its one action is the undo of an opening
 * obligation nothing settles (`mayUndoOpening`), in a column that is there only while a row has it;
 * two such buttons share a name, so each is described by its row's amount and due date.
 *
 * The markup is a contract: the region «صورت‌حساب تعهدات» holding the table of the same name, over it
 * the table «جمع تعهدات» («آزادشده» only once something was released), and the sentences. A zero is «۰»
 * in a row and «—» in a total.
 */
@Component({
  selector: 'app-customer-statement',
  imports: [
    DataSheet,
    Icon,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatRow,
    MatRowDef,
    MatTable,
    PersianNumberPipe,
    RouterLink,
    RowsPaginator,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './customer-statement.html',
  styleUrl: './customer-statement.scss',
})
export class CustomerStatement {
  readonly account =
    input.required<
      Pick<AppCustomerAccount, 'detailCode' | 'creditBalance' | 'unallocated' | 'statement'>
    >();

  /** Whether this reader records opening obligations, and so may undo one. */
  readonly mayUndoOpening = input(false);
  readonly undoOpening = output<AppStatementRow>();

  protected readonly undoLabel = UNDO_OPENING_OBLIGATION;

  protected readonly rows = computed(() => this.account().statement.rows);

  /** Another account starts from its first page; the same one read again keeps the page. */
  protected readonly paged = new PagedRows(
    this.rows,
    computed(() => this.account().detailCode),
  );

  protected readonly columns = computed(() =>
    this.rows().some((row) => this.undoable(row)) ? [...COLUMNS, 'actions'] : COLUMNS,
  );

  protected readonly totals = computed<readonly KindTotals[]>(() => {
    const { firm, forecast } = this.account().statement;
    return [
      { kind: 'firm', ...firm },
      { kind: 'forecast', ...forecast },
    ];
  });

  protected readonly figures = computed(() =>
    (Object.keys(TOTAL_LABELS) as (keyof AppStatementTotals)[]).filter(
      (figure) => figure !== 'released' || this.totals().some(({ released }) => released > 0),
    ),
  );
  protected readonly totalColumns = computed(() => ['kind', ...this.figures()]);
  protected readonly totalLabels = TOTAL_LABELS;

  /** Area 7b: what closing a pro-forma released, which is why they owe less than what is unsettled. */
  protected readonly releases = computed(() => this.rows().filter(({ released }) => released > 0));

  protected readonly waiting = computed(() => {
    const { unallocated, creditBalance } = this.account();
    return unallocated > 0 || creditBalance > 0
      ? [
          `تخصیص‌نیافته: ${rialsOrNone(unallocated)}`,
          `اعتبار مصرف‌نشده: ${rialsOrNone(creditBalance)}`,
        ]
      : null;
  });

  protected readonly withoutTerms = computed(() => {
    const { count, amount } = this.account().statement.invoicesWithoutTerms;
    return count === 0
      ? null
      : `${formatPersianNumber(count)} فاکتور این مشتری به مبلغ ${formatPersianNumber(amount)} ریال شرایط تسویه ندارد و در این صورت‌حساب نیامده است.`;
  });

  protected readonly figureText = figureText;
  protected readonly calendarDay = formatJalaliCalendarDate;
  protected readonly proformaNumber = proformaNumberText;

  protected kindText({ kind }: Pick<AppStatementRow, 'kind'>): string {
    return KIND_LABELS[kind];
  }

  protected stateText({ state, counted }: AppStatementRow): string {
    return counted ? STATE_LABELS[state] : `${STATE_LABELS[state]}، در جمع نیامده`;
  }

  protected methods(row: AppStatementRow): string {
    return obligationMethodsText(row.methods);
  }

  protected undoable(row: AppStatementRow): boolean {
    return this.mayUndoOpening() && row.opening && row.settled === 0;
  }

  protected releasedLine(row: AppStatementRow): string {
    return `${obligationName(row)} — ${releasedText(row.released)}`;
  }
}
