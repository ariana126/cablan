import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { applyEach, form, FormField, maxLength, required, validate } from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatError, MatFormField, MatHint, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';

import { fromIsoCalendarDate } from '../../core/date/calendar-date';
import {
  AppInvoiceDetail,
  AppInvoiceDueBasis,
  InvoicesGateway,
} from '../../core/finance/invoices-gateway';
import { AppAmountKind } from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import {
  INVOICE_DIALOG_TITLES,
  INVOICE_DUE_BASIS_LABELS,
  openProformasWarning,
  salesInvoiceSubtitle,
} from './sales-invoice-labels';
import {
  invoiceTermsRefusal,
  isInvoiceStale,
  isObligationSettled,
  REASON_REQUIRED,
} from './server-errors';
import {
  amountError,
  amountFieldName,
  daysError,
  emptyInvoiceTermRow,
  InvoiceTermRowModel,
  invoiceTermsTotal,
  methodsError,
  toInvoiceTermInput,
  toInvoiceTermRow,
  wholeAmountRow,
} from './settlement-form';
import { AMOUNT_KIND_LABELS, METHOD_LABELS, METHOD_ORDER, methodsText } from './settlement-labels';

const DUE_DATE = 'تاریخ سررسید';

/** What both dialogs of an invoice's terms need. */
export interface InvoiceTermsDialogData {
  readonly invoice: AppInvoiceDetail;
  /** The invoice is no longer as the page read it: the page reads it again. */
  readonly changed: () => void;
}

interface InvoiceTermsModel {
  readonly rows: InvoiceTermRowModel[];
  readonly reason: string;
}

/**
 * «ثبت شرایط تسویه» / «ویرایش شرایط تسویه» (finance area 3b): what was agreed for an invoice no
 * pro-forma stands behind. Its terms become firm obligations at once, so they must add up exactly to
 * the part without a pro-forma — shown beside the live «جمع (ریال)».
 *
 * **The markup is a contract**, the pro-forma dialog's less what an invoice has not (no «نوع», no
 * delivery): each row a `<fieldset>` named «ردیف N» holding «نوع مبلغ», «مبلغ (ریال)» or «درصد» (none
 * for «الباقی»), «روش پرداخت», «مبنای سررسید», «تاریخ سررسید» or «تعداد روز», and «حذف ردیف N»;
 * «افزودن ردیف»; «کل مبلغ در تاریخ فاکتور», which replaces the rows with one «الباقی» in cash on the
 * invoice's date and sends nothing; the textarea «دلیل» only with terms in force; «انصراف» / «ثبت».
 *
 * A customer's pro-forma not fully invoiced yet is named in a notice that never holds the save back.
 * What a row lacks is said under its field; the API's refusals, a wrong sum included, are the
 * dialog's alert. When someone else wrote the terms or Nosa changed the amount meanwhile, the page
 * reads the invoice again and nothing more is sent from here; when something was paid meanwhile it reads
 * it again too, but «ثبت» stays. Closes with `true` once saved.
 */
@Component({
  selector: 'app-invoice-terms-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHint,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatSelect,
    MatSelectTrigger,
    PersianNumberPipe,
    RevealFormErrors,
    RialAmountInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="title" [subtitle]="subtitle" />

    <form
      [appRevealFormErrors]="termsForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Its own element: Material lays the content itself out as a block, which drops the gaps. -->
        <div class="stack stack--tight">
          @if (termsForm().errors().length) {
            <app-error-banner [message]="termsForm().errors()[0].message ?? ''" />
          }

          @if (warning) {
            <p class="dialog-notice">
              <mat-icon appIcon="alert" />
              <span>{{ warning }}</span>
            </p>
          }

          <div class="invoice-terms__totals">
            <dl class="invoice-terms__facts">
              <div class="invoice-terms__fact">
                <dt>مبلغ بدون پیش‌فاکتور (ریال)</dt>
                <dd>{{ amount | persianNumber }}</dd>
              </div>
              <div class="invoice-terms__fact">
                <dt>جمع (ریال)</dt>
                <dd aria-live="polite">{{ total() | persianNumber }}</dd>
              </div>
            </dl>
            <button matButton="tonal" type="button" (click)="fillWholeAmount()">
              کل مبلغ در تاریخ فاکتور
            </button>
          </div>

          @for (row of termsForm.rows; track $index; let index = $index) {
            <fieldset class="settlement-row">
              <legend class="settlement-row__title">ردیف {{ index + 1 }}</legend>

              <div class="settlement-row__fields">
                <mat-form-field appearance="outline">
                  <mat-label>نوع مبلغ</mat-label>
                  <mat-select [formField]="row.amountKind">
                    @for (amountKind of amountKinds; track amountKind.value) {
                      <mat-option [value]="amountKind.value">{{ amountKind.label }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>

                @if (row.amountKind().value() !== 'remainder') {
                  <mat-form-field appearance="outline">
                    <mat-label>{{ amountLabel(row.amountKind().value()) }}</mat-label>
                    <input
                      matInput
                      type="text"
                      inputmode="numeric"
                      autocomplete="off"
                      [appRialAmount]="row.amountKind().value() === 'fixed'"
                      [formField]="row.amount"
                    />
                    @if (row.amount().touched() && row.amount().errors().length) {
                      <mat-error>{{ row.amount().errors()[0].message }}</mat-error>
                    }
                  </mat-form-field>
                }

                <mat-form-field appearance="outline">
                  <mat-label>روش پرداخت</mat-label>
                  <mat-select multiple [formField]="row.methods">
                    <mat-select-trigger>{{
                      methodsText(row.methods().value())
                    }}</mat-select-trigger>
                    @for (method of methods; track method.value) {
                      <mat-option [value]="method.value">{{ method.label }}</mat-option>
                    }
                  </mat-select>
                  @if (row.methods().touched() && row.methods().errors().length) {
                    <mat-error>{{ row.methods().errors()[0].message }}</mat-error>
                  }
                </mat-form-field>

                <mat-form-field appearance="outline">
                  <mat-label>مبنای سررسید</mat-label>
                  <mat-select [formField]="row.dueBasis">
                    @for (basis of bases; track basis.value) {
                      <mat-option [value]="basis.value">{{ basis.label }}</mat-option>
                    }
                  </mat-select>
                </mat-form-field>

                @if (row.dueBasis().value() === 'date') {
                  <app-jalali-datetime-field
                    class="settlement-row__date"
                    [field]="row.dueDate"
                    [dateLabel]="dueDateLabel"
                    [boundName]="dueDateLabel"
                    [withTime]="false"
                    [notBefore]="invoiceDate"
                  />
                } @else {
                  <mat-form-field appearance="outline">
                    <mat-label>تعداد روز</mat-label>
                    <input
                      matInput
                      type="text"
                      inputmode="numeric"
                      autocomplete="off"
                      [formField]="row.dueDays"
                    />
                    @if (row.dueDays().touched() && row.dueDays().errors().length) {
                      <mat-error>{{ row.dueDays().errors()[0].message }}</mat-error>
                    }
                  </mat-form-field>
                }
              </div>

              <button
                matButton
                type="button"
                class="button--small settlement-row__remove"
                [attr.aria-label]="'حذف ردیف ' + (index + 1)"
                [disabled]="termsForm.rows.length === 1"
                (click)="removeRow(index)"
              >
                <mat-icon appIcon="delete" />
                حذف
              </button>
            </fieldset>
          }

          <div>
            <button #addButton matButton="outlined" type="button" (click)="addRow()">
              <mat-icon appIcon="add" />
              افزودن ردیف
            </button>
          </div>

          @if (inForce) {
            <mat-form-field appearance="outline">
              <mat-label>دلیل</mat-label>
              <textarea matInput rows="3" [formField]="termsForm.reason"></textarea>
              <mat-hint
                >شرایط تسویه پیش‌تر ثبت شده است؛ دلیل تغییر را بنویسید. حداکثر ۵۰۰ نویسه.</mat-hint
              >
              @if (termsForm.reason().touched() && termsForm.reason().errors().length) {
                <mat-error>{{ termsForm.reason().errors()[0].message }}</mat-error>
              }
            </mat-form-field>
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
          [disabled]="termsForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./settlement-dialog.scss', './invoice-terms-dialog.scss'],
})
export class InvoiceTermsDialog {
  private readonly dialogRef = inject(MatDialogRef<InvoiceTermsDialog, boolean>);
  private readonly data = inject<InvoiceTermsDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(InvoicesGateway);

  private readonly invoice = this.data.invoice;

  /** Terms are in force: this changes them, so it asks why. */
  protected readonly inForce = this.invoice.terms !== null;
  protected readonly title = this.inForce
    ? INVOICE_DIALOG_TITLES.edit
    : INVOICE_DIALOG_TITLES.register;
  protected readonly subtitle = salesInvoiceSubtitle(this.invoice);

  /** What the terms must add up to; only an invoice Nosa holds can be opened here. */
  protected readonly amount = this.invoice.amount ?? 0;
  protected readonly invoiceDate =
    this.invoice.date === null ? null : fromIsoCalendarDate(this.invoice.date);
  protected readonly warning =
    this.invoice.openProformas.length > 0 ? openProformasWarning(this.invoice.openProformas) : null;

  protected readonly dueDateLabel = DUE_DATE;
  protected readonly amountLabel = amountFieldName;
  protected readonly methodsText = methodsText;
  protected readonly amountKinds = (Object.keys(AMOUNT_KIND_LABELS) as AppAmountKind[]).map(
    (value) => ({ value, label: AMOUNT_KIND_LABELS[value] }),
  );
  protected readonly methods = METHOD_ORDER.map((value) => ({
    value,
    label: METHOD_LABELS[value],
  }));
  protected readonly bases = (Object.keys(INVOICE_DUE_BASIS_LABELS) as AppInvoiceDueBasis[]).map(
    (value) => ({ value, label: INVOICE_DUE_BASIS_LABELS[value] }),
  );

  /** The invoice changed meanwhile: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });

  private readonly model = signal<InvoiceTermsModel>({
    rows: this.invoice.terms?.map(toInvoiceTermRow) ?? [emptyInvoiceTermRow()],
    reason: '',
  });

  protected readonly total = computed(() => invoiceTermsTotal(this.model().rows, this.amount));

  protected readonly termsForm = form(this.model, (path) => {
    applyEach(path.rows, (row) => {
      validate(row.amount, ({ value, valueOf }) => amountError(valueOf(row.amountKind), value()));
      validate(row.methods, ({ value }) => methodsError(value()));
      required(row.dueDate, {
        message: `${DUE_DATE} را انتخاب کنید.`,
        when: ({ valueOf }) => valueOf(row.dueBasis) === 'date',
      });
      validate(row.dueDate, ({ value, valueOf }) => {
        const day = value();
        return valueOf(row.dueBasis) === 'date' &&
          day !== null &&
          this.invoiceDate !== null &&
          day.getTime() < this.invoiceDate.getTime()
          ? { kind: 'min', message: 'تاریخ سررسید نمی تواند قبل از تاریخ فاکتور باشد.' }
          : undefined;
      });
      validate(row.dueDays, ({ value, valueOf }) =>
        valueOf(row.dueBasis) === 'date' ? undefined : daysError(value()),
      );
    });
    validate(path.reason, ({ value }) =>
      this.inForce && value().trim() === ''
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  /** Fills the form only: the person still reads it and presses «ثبت». A typed reason stays. */
  protected fillWholeAmount(): void {
    this.model.update((model) => ({ ...model, rows: [wholeAmountRow()] }));
  }

  protected addRow(): void {
    this.model.update((model) => ({ ...model, rows: [...model.rows, emptyInvoiceTermRow()] }));
  }

  /** The row's button goes with it, so focus moves to «افزودن ردیف». */
  protected removeRow(index: number): void {
    this.model.update((model) => ({
      ...model,
      rows: model.rows.filter((_row, position) => position !== index),
    }));
    this.addButton()?.nativeElement.focus();
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.termsForm, async () => {
      const { rows, reason } = this.model();
      const { reference, version } = this.invoice;
      try {
        await firstValueFrom(
          this.gateway.saveTerms(
            { reference, version, amount: this.amount },
            rows.map(toInvoiceTermInput),
            this.inForce ? reason.trim() : null,
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isInvoiceStale(error)) {
          this.overtaken.set(true);
          this.data.changed();
        } else if (isObligationSettled(error)) {
          this.data.changed();
        }
        const refusal = invoiceTermsRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.termsForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
