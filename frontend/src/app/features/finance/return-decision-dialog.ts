import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { applyEach, form, FormField, required, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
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
import { firstValueFrom, Observable } from 'rxjs';

import {
  formatJalaliCalendarDate,
  fromIsoCalendarDate,
  toIsoCalendarDate,
} from '../../core/date/calendar-date';
import { AppReturnDecisionInput } from '../../core/finance/customer-accounts-gateway';
import { AppReturnPart, AppReturnProposalRow } from '../../core/finance/return-part';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import { parseRialAmount, rialAmountError } from './account-labels';
import { RETURN_FORECAST_AMOUNT_RANGE, returnReductionTotal } from './return-labels';
import { accountRefusal, isReturnStale } from './server-errors';

const COLUMNS = ['title', 'dueDate', 'stillOwed', 'reduction'];

const FORECAST_DATE = 'تاریخ پیش‌بینی';

export interface ReturnDecisionDialogData {
  /** Exactly its button's name: «تعیین تکلیف مرجوعی <n> فاکتور <m>». */
  readonly title: string;
  readonly subtitle: string;
  /** An undecided return that can be decided: the dialog opens with its proposal. */
  readonly part: AppReturnPart;
  readonly send: (decision: AppReturnDecisionInput) => Observable<void>;
  /** What the proposal rests on changed meanwhile (`isReturnStale`): the page reads again. */
  readonly changed: () => void;
}

/**
 * Finance area 7's decision on a sales return (design §5.3): how the part its invoice still owes is
 * spread over that invoice's obligations, and whether the goods go back into the pro-forma's
 * forecast. A `<dl>` states the return's amount, the live «جمع کسر» beside what it must come to, and
 * what goes «به اعتبار مشتری» — fixed, since the total is; the dialog's one table lists every
 * obligation still owing with an amount field «کسر از <title>», opened as the server proposes. With
 * none owing there is no table: all of it is credit. «ثبت» sends nothing while the reductions don't
 * add up. A refusal is the dialog's alert; one that means the page is stale also has it read again and
 * disables «ثبت». Closes with `true`.
 */
@Component({
  selector: 'app-return-decision-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatCell,
    MatCellDef,
    MatCheckbox,
    MatColumnDef,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHeaderCell,
    MatHeaderCellDef,
    MatHeaderRow,
    MatHeaderRowDef,
    MatIcon,
    MatInput,
    MatLabel,
    MatRow,
    MatRowDef,
    MatTable,
    PersianNumberPipe,
    RevealFormErrors,
    RialAmountInput,
    StackedTable,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="data.title" [subtitle]="data.subtitle" />

    <form
      [appRevealFormErrors]="decisionForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Inside, not on it: Material sets the content's own display. -->
        <div class="stack stack--tight">
          @if (attempted() && decisionForm().errors().length) {
            <app-error-banner [message]="decisionForm().errors()[0].message ?? ''" />
          }

          <dl class="settle-facts">
            <div class="settle-fact">
              <dt>مبلغ مرجوعی (ریال)</dt>
              <dd>{{ amount | persianNumber }}</dd>
            </div>
            @if (rows.length) {
              <div class="settle-fact">
                <dt>جمع کسر (ریال)</dt>
                <dd aria-live="polite">{{ total() | persianNumber }} از {{ reductionText }}</dd>
              </div>
            }
            <div class="settle-fact">
              <dt>به اعتبار مشتری (ریال)</dt>
              <dd>{{ proposal?.credit ?? 0 | persianNumber }}</dd>
            </div>
          </dl>

          @if (rows.length === 0) {
            <p class="settle-empty">
              از تعهدات این فاکتور چیزی باقی نمانده است؛ همه مبلغ مرجوعی اعتبار مشتری می‌شود.
            </p>
          } @else {
            <div appStackedTable>
              <table mat-table [dataSource]="rows" aria-label="کسر از تعهدات این فاکتور">
                <ng-container matColumnDef="title">
                  <th mat-header-cell *matHeaderCellDef>تعهد</th>
                  <td mat-cell *matCellDef="let row">{{ row.title }}</td>
                </ng-container>
                <ng-container matColumnDef="dueDate">
                  <th mat-header-cell *matHeaderCellDef><span class="cell-end">سررسید</span></th>
                  <td mat-cell *matCellDef="let row">
                    <span class="cell-end">{{ jalali(row.dueDate) }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="stillOwed">
                  <th mat-header-cell *matHeaderCellDef>
                    <span class="cell-end">باقی‌مانده</span>
                  </th>
                  <td mat-cell *matCellDef="let row">
                    <span class="cell-end">{{ row.stillOwed | persianNumber }}</span>
                  </td>
                </ng-container>
                <ng-container matColumnDef="reduction">
                  <th mat-header-cell *matHeaderCellDef>کسر</th>
                  <td mat-cell *matCellDef="let row; let index = index">
                    <mat-form-field
                      class="settle-amount"
                      appearance="outline"
                      subscriptSizing="dynamic"
                    >
                      <input
                        matInput
                        type="text"
                        inputmode="numeric"
                        appRialAmount
                        [attr.aria-label]="'کسر از ' + row.title"
                        [formField]="decisionForm.rows[index].amount"
                      />
                      @if (
                        decisionForm.rows[index].amount().touched() &&
                        decisionForm.rows[index].amount().errors().length
                      ) {
                        <mat-error>{{
                          decisionForm.rows[index].amount().errors()[0].message
                        }}</mat-error>
                      }
                    </mat-form-field>
                  </td>
                </ng-container>
                <tr mat-header-row *matHeaderRowDef="columns"></tr>
                <tr mat-row *matRowDef="let row; columns: columns"></tr>
              </table>
            </div>
          }

          @if (proposal?.mayForecast) {
            <div class="return-forecast">
              <mat-checkbox [formField]="decisionForm.toForecast"
                >کالا دوباره فروخته می‌شود؛ به پیش‌بینی برگردد</mat-checkbox
              >
              @if (model().toForecast) {
                <div class="return-forecast__fields">
                  <mat-form-field appearance="outline">
                    <mat-label>مبلغ پیش‌بینی (ریال)</mat-label>
                    <input
                      matInput
                      type="text"
                      inputmode="numeric"
                      autocomplete="off"
                      appRialAmount
                      [formField]="decisionForm.forecastAmount"
                    />
                    @if (
                      decisionForm.forecastAmount().touched() &&
                      decisionForm.forecastAmount().errors().length
                    ) {
                      <mat-error>{{ decisionForm.forecastAmount().errors()[0].message }}</mat-error>
                    }
                  </mat-form-field>
                  <app-jalali-datetime-field
                    [field]="decisionForm.forecastDate"
                    [dateLabel]="forecastDateLabel"
                    [boundName]="forecastDateLabel"
                    [withTime]="false"
                    [notBefore]="returnDate"
                  />
                </div>
              }
            </div>
          }
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="decisionForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./account-settle-dialog.scss', './return-decision-dialog.scss'],
})
export class ReturnDecisionDialog {
  private readonly dialogRef = inject(MatDialogRef<ReturnDecisionDialog, boolean>);
  protected readonly data = inject<ReturnDecisionDialogData>(MAT_DIALOG_DATA);

  protected readonly columns = COLUMNS;
  protected readonly forecastDateLabel = FORECAST_DATE;

  protected readonly proposal = this.data.part.proposal;
  protected readonly rows: readonly AppReturnProposalRow[] = this.proposal?.rows ?? [];
  protected readonly amount = this.data.part.amount ?? 0;
  protected readonly returnDate =
    this.data.part.date === null ? null : fromIsoCalendarDate(this.data.part.date);

  private readonly reduction = this.proposal?.reduction ?? 0;
  protected readonly reductionText = formatPersianNumber(this.reduction);

  /** The reductions' sum is judged once «ثبت» is pressed, not between two amounts being typed. */
  protected readonly attempted = signal(false);
  /** The page is stale: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  protected readonly model = signal({
    rows: this.rows.map((row) => ({ amount: formatPersianNumber(row.amount) })),
    toForecast: false,
    forecastAmount: formatPersianNumber(this.amount),
    forecastDate: null as Date | null,
  });

  /** What is typed so far; a field not yet an amount counts as nothing. */
  protected readonly total = computed(() => totalOf(this.model().rows));

  protected readonly decisionForm = form(this.model, (path) => {
    applyEach(path.rows, (row) => {
      validate(row.amount, ({ value, pathKeys }) => {
        const message = rialAmountError(value(), { optional: true, allowZero: true });
        if (message) {
          return { kind: 'amount', message };
        }
        const { stillOwed } = this.rows[Number(pathKeys()[1])];
        return (parseRialAmount(value()) ?? 0) > stillOwed
          ? { kind: 'max', message: 'مبلغ بیش از باقی‌مانده این تعهد است.' }
          : undefined;
      });
    });
    validate(path, ({ value }) =>
      totalOf(value().rows) === this.reduction
        ? undefined
        : {
            kind: 'total',
            message: returnReductionTotal(this.reductionText),
          },
    );
    validate(path.forecastAmount, ({ value, valueOf }) => {
      if (!valueOf(path.toForecast)) {
        return undefined;
      }
      const message = rialAmountError(value(), { allowZero: true });
      if (message) {
        return { kind: 'amount', message };
      }
      const amount = parseRialAmount(value()) ?? 0;
      return amount < 1 || amount > this.amount
        ? { kind: 'range', message: RETURN_FORECAST_AMOUNT_RANGE }
        : undefined;
    });
    required(path.forecastDate, {
      message: `${FORECAST_DATE} را انتخاب کنید.`,
      when: ({ valueOf }) => valueOf(path.toForecast),
    });
    validate(path.forecastDate, ({ value, valueOf }) => {
      const day = value();
      return valueOf(path.toForecast) &&
        day !== null &&
        this.returnDate !== null &&
        day.getTime() < this.returnDate.getTime()
        ? { kind: 'min', message: 'تاریخ پیش‌بینی نمی تواند قبل از تاریخ مرجوعی باشد.' }
        : undefined;
    });
  });

  protected onSubmit(): Promise<boolean> {
    this.attempted.set(true);
    return submitOrRetry(this.decisionForm, async () => {
      try {
        await firstValueFrom(this.data.send(this.decision()), { defaultValue: undefined });
      } catch (error) {
        if (isReturnStale(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        return [{ kind: 'server', message: accountRefusal(error).message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }

  private decision(): AppReturnDecisionInput {
    const { rows, toForecast, forecastAmount, forecastDate } = this.model();
    const proformaVersion = this.proposal?.proformaVersion ?? null;
    return {
      partReference: this.data.part.reference,
      expectedAmount: this.amount,
      rows: rows.flatMap((row, index) => {
        const amount = parseRialAmount(row.amount) ?? 0;
        return amount === 0 ? [] : [{ obligationId: this.rows[index].obligationId, amount }];
      }),
      ...(toForecast && forecastDate !== null && proformaVersion !== null
        ? {
            forecast: {
              amount: parseRialAmount(forecastAmount) ?? 0,
              date: toIsoCalendarDate(forecastDate),
              expectedProformaVersion: proformaVersion,
            },
          }
        : {}),
    };
  }

  protected jalali(isoDate: string): string {
    return formatJalaliCalendarDate(isoDate);
  }
}

function totalOf(rows: readonly { readonly amount: string }[]): number {
  return rows.reduce((sum, row) => {
    const amount = parseRialAmount(row.amount);
    return amount === null || Number.isNaN(amount) ? sum : sum + amount;
  }, 0);
}
