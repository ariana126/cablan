import {
  ChangeDetectionStrategy,
  Component,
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
  AppAmountKind,
  AppDueBasis,
  AppProformaDetail,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import {
  emptyTermRow,
  followsDelivery,
  TermKind,
  TermRowModel,
  toTermInput,
  toTermRow,
  wholeNumber,
} from './settlement-form';
import {
  AMOUNT_KIND_LABELS,
  deliveryName,
  DUE_BASIS_LABELS,
  INSTALMENT,
  METHOD_LABELS,
  METHOD_ORDER,
  methodsText,
  PREPAYMENT,
  SETTLEMENT_DIALOG_TITLES,
} from './settlement-labels';
import { isProformaChanged, REASON_REQUIRED, settlementRefusal } from './server-errors';

const DUE_DATE = 'تاریخ سررسید';
const FIXED_AMOUNT = 'مبلغ (ریال)';
const PERCENTAGE = 'درصد';

export interface ProformaSettlementDialogData {
  readonly proforma: AppProformaDetail;
  /** Someone else wrote the pro-forma since the page read it: the page reads it again. */
  readonly changed: () => void;
}

interface TermsModel {
  readonly rows: TermRowModel[];
  readonly reason: string;
}

/**
 * «ویرایش شرایط تسویه» (finance area 2, design §5.1–§5.2): the pro-forma's terms, one row per
 * term, in the user's order — the order the server titles them by (پیش‌پرداخت, قسط 1, …).
 *
 * **The markup is a contract** with the acceptance suite (the plan's "UI markup contract"): each
 * row a `<fieldset>` — a `group` named by its `<legend>` «ردیف N»; inside it the `mat-select`s
 * «نوع» («پیش‌پرداخت» / «قسط») and «نوع مبلغ», an input «مبلغ (ریال)» or «درصد» per kind (none for
 * «الباقی»), the multiple `mat-select` «روش پرداخت», the `mat-select` «مبنای سررسید», then either
 * the shared Jalali field «تاریخ سررسید» (its calendar «باز کردن تقویم تاریخ سررسید») or «تعداد
 * روز» plus, for the two delivery bases, the `mat-select` «تحویل» offering «تحویل K»; and «حذف
 * ردیف N». Below the rows «افزودن ردیف»; the textarea «دلیل» only while approved; «انصراف» / «ثبت».
 * Row numbers and delivery numbers keep Latin digits, as the server's own titles do («قسط 1»).
 *
 * Opens with the saved terms, or one empty row. A row says what it lacks under each field on
 * submit (nothing sent); the server's own refusals — the sum above the final amount, two
 * «الباقی», a prepayment after a delivery, … — are the dialog's alert, the dialog staying open; a
 * missing reason is the field's error. It sends the `version` the page read: when someone else wrote
 * the pro-forma meanwhile (409 `proforma-changed`) it says so, tells the page to read it again and
 * sends no more. Closes with `true` once saved.
 */
@Component({
  selector: 'app-proforma-terms-dialog',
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
    <app-dialog-head [heading]="title" [subtitle]="'پیش‌فاکتور ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="termsForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack stack--tight">
        @if (termsForm().errors().length) {
          <app-error-banner [message]="termsForm().errors()[0].message ?? ''" />
        }

        <div class="settlement-dialog__context">
          <p>
            مبلغ نهایی پیش‌فاکتور:
            <span class="settlement-dialog__number">{{
              data.proforma.finalAmount | persianNumber
            }}</span>
            ریال
          </p>
          @if (data.proforma.nosaPaymentMethod; as nosaText) {
            <p>روش پرداخت در نوسا: «{{ nosaText }}»</p>
          }
        </div>

        @for (row of termsForm.rows; track $index; let index = $index) {
          <fieldset class="settlement-row">
            <legend class="settlement-row__title">ردیف {{ index + 1 }}</legend>

            <div class="settlement-row__fields">
              <mat-form-field appearance="outline">
                <mat-label>نوع</mat-label>
                <mat-select [formField]="row.kind">
                  @for (kind of kinds; track kind.value) {
                    <mat-option [value]="kind.value">{{ kind.label }}</mat-option>
                  }
                </mat-select>
              </mat-form-field>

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
                  <mat-select-trigger>{{ methodsText(row.methods().value()) }}</mat-select-trigger>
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
                  [notBefore]="proformaDate"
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
                @if (followsDelivery(row.dueBasis().value())) {
                  <mat-form-field appearance="outline">
                    <mat-label>تحویل</mat-label>
                    <mat-select [formField]="row.deliveryNumber">
                      @for (delivery of data.proforma.deliveries; track delivery.number) {
                        <mat-option [value]="'' + delivery.number">{{
                          deliveryName(delivery.number)
                        }}</mat-option>
                      }
                    </mat-select>
                    @if (data.proforma.deliveries.length === 0) {
                      <mat-hint>ابتدا برنامه تحویل را ثبت کنید.</mat-hint>
                    }
                    @if (row.deliveryNumber().touched() && row.deliveryNumber().errors().length) {
                      <mat-error>{{ row.deliveryNumber().errors()[0].message }}</mat-error>
                    }
                  </mat-form-field>
                }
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

        @if (approved) {
          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="3" [formField]="termsForm.reason"></textarea>
            <mat-hint>پیش‌فاکتور تأیید شده است؛ دلیل تغییر را بنویسید. حداکثر ۵۰۰ نویسه.</mat-hint>
            @if (termsForm.reason().touched() && termsForm.reason().errors().length) {
              <mat-error>{{ termsForm.reason().errors()[0].message }}</mat-error>
            }
          </mat-form-field>
        }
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
  styleUrl: './settlement-dialog.scss',
})
export class ProformaTermsDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaTermsDialog, boolean>);
  protected readonly data = inject<ProformaSettlementDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = SETTLEMENT_DIALOG_TITLES.terms;
  protected readonly dueDateLabel = DUE_DATE;
  protected readonly deliveryName = deliveryName;
  protected readonly followsDelivery = followsDelivery;
  /** The chosen methods in their fixed order, «، »-joined — Material's own trigger joins by «, ». */
  protected readonly methodsText = methodsText;

  protected readonly kinds: readonly { value: TermKind; label: string }[] = [
    { value: 'prepayment', label: PREPAYMENT },
    { value: 'instalment', label: INSTALMENT },
  ];
  protected readonly amountKinds = (Object.keys(AMOUNT_KIND_LABELS) as AppAmountKind[]).map(
    (value) => ({ value, label: AMOUNT_KIND_LABELS[value] }),
  );
  protected readonly methods = METHOD_ORDER.map((value) => ({
    value,
    label: METHOD_LABELS[value],
  }));
  protected readonly bases = (Object.keys(DUE_BASIS_LABELS) as AppDueBasis[]).map((value) => ({
    value,
    label: DUE_BASIS_LABELS[value],
  }));

  /** A reason is asked — and required — only once the pro-forma is approved (design T9). */
  protected readonly approved = this.data.proforma.status === 'approved';
  protected readonly proformaDate = fromIsoCalendarDate(this.data.proforma.date);

  /** Someone else wrote the pro-forma meanwhile: nothing more is sent from this dialog. */
  protected readonly overtaken = signal(false);

  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });

  private readonly model = signal<TermsModel>({
    rows: (this.data.proforma.settlementTerms?.terms ?? []).map(toTermRow),
    reason: '',
  });

  protected readonly termsForm = form(this.model, (path) => {
    applyEach(path.rows, (row) => {
      validate(row.amount, ({ value, valueOf }) => {
        const kind = valueOf(row.amountKind);
        if (kind === 'remainder') {
          return undefined;
        }
        const label = this.amountLabel(kind);
        if (value().trim() === '') {
          return { kind: 'required', message: `${label} را وارد کنید.` };
        }
        const amount = wholeNumber(value());
        if (kind === 'percentage') {
          return amount === null || amount < 1 || amount > 100
            ? { kind: 'range', message: 'درصد باید عددی صحیح از ۱ تا ۱۰۰ باشد.' }
            : undefined;
        }
        return amount === null || amount < 1
          ? { kind: 'min', message: 'مبلغ باید عددی صحیح و بیشتر از صفر باشد.' }
          : undefined;
      });
      validate(row.methods, ({ value }) =>
        value().length === 0
          ? { kind: 'required', message: 'روش پرداخت را انتخاب کنید.' }
          : undefined,
      );
      required(row.dueDate, {
        message: `${DUE_DATE} را انتخاب کنید.`,
        when: ({ valueOf }) => valueOf(row.dueBasis) === 'date',
      });
      validate(row.dueDate, ({ value, valueOf }) => {
        const day = value();
        return valueOf(row.dueBasis) === 'date' &&
          day !== null &&
          this.proformaDate !== null &&
          day.getTime() < this.proformaDate.getTime()
          ? { kind: 'min', message: 'تاریخ سررسید نمی تواند قبل از تاریخ پیش‌فاکتور باشد.' }
          : undefined;
      });
      validate(row.dueDays, ({ value, valueOf }) => {
        if (valueOf(row.dueBasis) === 'date') {
          return undefined;
        }
        if (value().trim() === '') {
          return { kind: 'required', message: 'تعداد روز را وارد کنید.' };
        }
        return wholeNumber(value()) === null
          ? { kind: 'pattern', message: 'تعداد روز باید عددی صحیح و نامنفی باشد.' }
          : undefined;
      });
      required(row.deliveryNumber, {
        message: 'تحویل را انتخاب کنید.',
        when: ({ valueOf }) => followsDelivery(valueOf(row.dueBasis)),
      });
    });
    // Required in substance once approved: a run of spaces is as blank as nothing, as on the API.
    validate(path.reason, ({ value }) =>
      this.approved && value().trim() === ''
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  constructor() {
    if (this.model().rows.length === 0) {
      this.model.set({ rows: [emptyTermRow()], reason: '' });
    }
  }

  protected amountLabel(kind: AppAmountKind): string {
    return kind === 'percentage' ? PERCENTAGE : FIXED_AMOUNT;
  }

  protected addRow(): void {
    this.model.update((model) => ({ ...model, rows: [...model.rows, emptyTermRow()] }));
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
      const terms = rows.map(toTermInput);
      try {
        await firstValueFrom(
          this.gateway.saveSettlementTerms(
            this.data.proforma.reference,
            this.data.proforma.version,
            terms,
            this.approved ? reason.trim() : null,
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isProformaChanged(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const known = new Set(this.data.proforma.deliveries.map((delivery) => delivery.number));
        const refusal = settlementRefusal(
          error,
          () =>
            terms.find((term) => term.deliveryNumber !== null && !known.has(term.deliveryNumber))
              ?.deliveryNumber ?? undefined,
        );
        return refusal.onReason
          ? [{ fieldTree: this.termsForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
