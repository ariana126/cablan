import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { applyEach, form, FormField, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField } from '@angular/material/form-field';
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

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import {
  AppAccountObligation,
  AppSettlementRow,
} from '../../core/finance/customer-accounts-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import { StackedTable } from '../../ui/stacked-table/stacked-table';
import {
  amountFieldLabel,
  obligationMethodsText,
  parseRialAmount,
  proformaNumberText,
  rialAmountError,
} from './account-labels';
import { accountRefusal, isAccountChanged } from './server-errors';

const COLUMNS = ['proforma', 'title', 'dueDate', 'stillOwed', 'methods', 'amount'];

const NO_ROW = 'دست کم برای یک تعهد مبلغ بنویسید.';

/** What an allocation or a credit spend needs: what it settles from, and the obligations to settle. */
export interface AccountSettleDialogData {
  /** Exactly its button's name: «تخصیص <receipt>» or «تسویه از اعتبار». */
  readonly title: string;
  readonly subtitle: string;
  /** What there is to settle from: «مانده دریافت (ریال)» or «اعتبار حساب (ریال)». */
  readonly fact: { readonly label: string; readonly amount: number };
  /** The account's firm obligations; the dialog offers those still owed. */
  readonly obligations: readonly AppAccountObligation[];
  readonly send: (rows: AppSettlementRow[]) => Observable<void>;
  readonly changed: () => void;
}

/**
 * Finance area 4's two settlements of several obligations at once (design §5.4): «تخصیص <receipt>»
 * and «تسویه از اعتبار». A `<dl>` states what there is to settle from and the live «جمع (ریال)»; the
 * table «تعهدات قابل تخصیص» lists the active firm obligations still owed — by due date, then
 * document number — each with its payment methods (shown, never enforced) and an amount field named
 * «مبلغ <title> پیش‌فاکتور <n>» («مبلغ <title>» for an invoice's own, area 3b, which shows «-» under
 * «پیش‌فاکتور»; an opening one, under «حساب قبلی», names its due date). A blank field is not sent; a typed one is a whole Rial amount above zero; at least one
 * is needed. Limits are the API's: a refusal is the dialog's alert, and a stale version also has the
 * page read the account again and disables «ثبت». Closes with `true`.
 */
@Component({
  selector: 'app-account-settle-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    MatButton,
    MatCell,
    MatCellDef,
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
      [appRevealFormErrors]="settleForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack">
        @if (settleForm().errors().length) {
          <app-error-banner [message]="settleForm().errors()[0].message ?? ''" />
        }

        <dl class="settle-facts">
          <div class="settle-fact">
            <dt>{{ data.fact.label }}</dt>
            <dd>{{ data.fact.amount | persianNumber }}</dd>
          </div>
          <div class="settle-fact">
            <dt>جمع (ریال)</dt>
            <dd aria-live="polite">{{ total() }}</dd>
          </div>
        </dl>

        @if (obligations.length === 0) {
          <p class="settle-empty">تعهد قطعی‌ای که باقی‌مانده داشته باشد نیست.</p>
        } @else {
          <div appStackedTable>
            <table mat-table [dataSource]="obligations" aria-label="تعهدات قابل تخصیص">
              <ng-container matColumnDef="proforma">
                <th mat-header-cell *matHeaderCellDef>پیش‌فاکتور</th>
                <td mat-cell *matCellDef="let obligation">
                  <bdi class="cell-id">{{ proformaNumber(obligation) }}</bdi>
                </td>
              </ng-container>
              <ng-container matColumnDef="title">
                <th mat-header-cell *matHeaderCellDef>تعهد</th>
                <td mat-cell *matCellDef="let obligation">{{ obligation.title }}</td>
              </ng-container>
              <ng-container matColumnDef="dueDate">
                <th mat-header-cell *matHeaderCellDef><span class="cell-end">سررسید</span></th>
                <td mat-cell *matCellDef="let obligation">
                  <span class="cell-end">{{ jalali(obligation.dueDate) }}</span>
                </td>
              </ng-container>
              <ng-container matColumnDef="stillOwed">
                <th mat-header-cell *matHeaderCellDef>
                  <span class="cell-end">باقی‌مانده</span>
                </th>
                <td mat-cell *matCellDef="let obligation">
                  <span class="cell-end" [id]="stillOwedId(obligation)">{{
                    obligation.stillOwed | persianNumber
                  }}</span>
                </td>
              </ng-container>
              <ng-container matColumnDef="methods">
                <th mat-header-cell *matHeaderCellDef>روش پرداخت</th>
                <td mat-cell *matCellDef="let obligation">{{ methods(obligation) }}</td>
              </ng-container>
              <ng-container matColumnDef="amount">
                <th mat-header-cell *matHeaderCellDef>مبلغ</th>
                <td mat-cell *matCellDef="let obligation; let index = index">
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
                      [attr.aria-label]="amountLabel(obligation)"
                      [aria-describedby]="stillOwedId(obligation)"
                      [formField]="settleForm.rows[index].amount"
                    />
                    @if (
                      settleForm.rows[index].amount().touched() &&
                      settleForm.rows[index].amount().errors().length
                    ) {
                      <mat-error>{{
                        settleForm.rows[index].amount().errors()[0].message
                      }}</mat-error>
                    }
                  </mat-form-field>
                </td>
              </ng-container>
              <tr mat-header-row *matHeaderRowDef="columns"></tr>
              <tr mat-row *matRowDef="let obligation; columns: columns"></tr>
            </table>
          </div>
        }
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button
          matButton="filled"
          type="submit"
          [disabled]="settleForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './account-settle-dialog.scss',
})
export class AccountSettleDialog {
  private readonly dialogRef = inject(MatDialogRef<AccountSettleDialog, boolean>);
  protected readonly data = inject<AccountSettleDialogData>(MAT_DIALOG_DATA);

  protected readonly columns = COLUMNS;

  /** Still owed, by due date then the number of its pro-forma or invoice; one's terms in order. */
  protected readonly obligations: readonly AppAccountObligation[] = this.data.obligations
    .filter((obligation) => obligation.stillOwed > 0)
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate) || byDocumentName(a, b));

  protected readonly overtaken = signal(false);

  private readonly model = signal({
    rows: this.obligations.map(() => ({ amount: '' })),
  });

  protected readonly settleForm = form(this.model, (path) => {
    applyEach(path.rows, (row) => {
      validate(row.amount, ({ value }) => {
        const message = rialAmountError(value(), { optional: true });
        return message ? { kind: 'amount', message } : undefined;
      });
    });
    validate(path, ({ value }) =>
      value().rows.every((row) => parseRialAmount(row.amount) === null)
        ? { kind: 'required', message: NO_ROW }
        : undefined,
    );
  });

  /** What is typed so far, Persian and grouped; a field not yet an amount counts as nothing. */
  protected readonly total = computed(() =>
    formatPersianNumber(
      this.model().rows.reduce((sum, row) => {
        const amount = parseRialAmount(row.amount);
        return amount === null || Number.isNaN(amount) ? sum : sum + amount;
      }, 0),
    ),
  );

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.settleForm, async () => {
      const rows = this.model().rows.flatMap((row, index): AppSettlementRow[] => {
        const amount = parseRialAmount(row.amount);
        const obligation = this.obligations[index];
        return amount === null ? [] : [settlementRow(obligation, amount)];
      });
      try {
        await firstValueFrom(this.data.send(rows), { defaultValue: undefined });
      } catch (error) {
        if (isAccountChanged(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        return [{ kind: 'server', message: accountRefusal(error).message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }

  protected proformaNumber(obligation: AppAccountObligation): string {
    return proformaNumberText(obligation);
  }

  protected amountLabel(obligation: AppAccountObligation): string {
    return amountFieldLabel(obligation);
  }

  /** Two opening obligations due one day share a name, so each field is described by what it owes. */
  protected stillOwedId({ obligationId }: AppAccountObligation): string {
    return `settle-owed-${obligationId}`;
  }

  protected methods(obligation: AppAccountObligation): string {
    return obligationMethodsText(obligation.methods);
  }

  protected jalali(isoDate: string): string {
    return formatJalaliCalendarDate(isoDate);
  }
}

/** The number of the document an obligation is of, or its reference once Nosa lost it. */
function documentName(obligation: AppAccountObligation): string {
  return (
    obligation.proformaNumber ??
    obligation.proformaReference ??
    obligation.invoiceNumber ??
    obligation.invoiceReference ??
    ''
  );
}

/** An obligation of no document, an opening one, comes after the rest, as in the statement. */
function byDocumentName(left: AppAccountObligation, right: AppAccountObligation): number {
  const [leftName, rightName] = [documentName(left), documentName(right)];
  return Number(leftName === '') - Number(rightName === '') || leftName.localeCompare(rightName);
}

/** What settles an obligation, naming the one document it is of, or that it is an opening one. */
function settlementRow(obligation: AppAccountObligation, amount: number): AppSettlementRow {
  const { obligationId, invoiceReference, proformaReference, opening } = obligation;
  if (opening) {
    return { opening: true, obligationId, amount };
  }
  return invoiceReference === null
    ? { proformaReference: proformaReference ?? '', obligationId, amount }
    : { invoiceReference, obligationId, amount };
}
