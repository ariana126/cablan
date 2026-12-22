import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { applyEach, form, FormField, maxLength, validate } from '@angular/forms/signals';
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
import { MatProgressBar } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';

import { fromIsoCalendarDate } from '../../core/date/calendar-date';
import {
  AppConversionProposal,
  AppProformaDetail,
  AppProformaInvoice,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { RialAmountInput } from '../../ui/rial-amount-input/rial-amount-input';
import {
  ConversionModel,
  differsFromProposal,
  firmTotal,
  remainingAfter,
  shrinkTotal,
  ShrinkRowModel,
  toConversionInput,
  toConversionModel,
} from './conversion-form';
import { conversionTitle } from './invoice-labels';
import { conversionRefusal, isConversionStale, REASON_REQUIRED } from './server-errors';
import { wholeNumber } from './settlement-form';
import { methodsText } from './settlement-labels';

const DUE_DATE = 'سررسید';
const REMAINDER_DATE = 'تاریخ مانده';
const BEFORE_PROFORMA = 'تاریخ نمی تواند قبل از تاریخ پیش‌فاکتور باشد.';
const BELOW_ZERO = 'هیچ پیش‌بینی ای نمی تواند کمتر از صفر شود.';

export interface ProformaInvoiceDialogData {
  readonly proforma: AppProformaDetail;
  readonly invoice: AppProformaInvoice;
  /** Someone else wrote the pro-forma, or Nosa changed the invoice: the page reads it again. */
  readonly changed: () => void;
}

const EMPTY_MODEL: ConversionModel = { firm: [], shrinks: [], reason: '' };

/**
 * «تبدیل فاکتور <number> به تعهد قطعی» (finance area 3, design §5.5): what converting the invoice
 * makes firm and which forecasts it shrinks, proposed by the API and adjustable here.
 *
 * **The markup is a contract** with the acceptance suite (the plan's "UI markup contract"): titled
 * by `app-dialog-head` — its accessible name; a `<dl>` of «مبلغ برای این پیش‌فاکتور (ریال)», «سهم
 * پیش‌پرداخت (ریال)», «مانده سهم پیش‌پرداخت پیش از این فاکتور (ریال)» and «مبلغ قابل تبدیل (ریال)»;
 * one `<fieldset>` per firm row named by its `<legend>` «تعهد قطعی <termTitle>» with the input «مبلغ
 * (ریال)», the shared Jalali field «سررسید» and its methods as text; one `<fieldset>` per active
 * forecast, «کاهش پیش‌بینی <termTitle>», reading «مبلغ فعلی» and the live «مبلغ پس از کاهش» as text
 * (label, then number), with the input «کاهش (ریال)» and the Jalali field «تاریخ مانده»; the live
 * «جمع تعهد قطعی» and «جمع کاهش پیش‌بینی»; the textarea «دلیل»; «انصراف» / «تبدیل».
 *
 * It reads the proposal as it opens (a progress bar meanwhile), and sends the proposal's `version`
 * and the invoice amount it was made from. A reason is required only once a row differs from the
 * proposal; amounts and dates are checked under their fields, the totals by the API. A refusal is
 * the dialog's alert, the dialog staying open. When the pro-forma or the invoice changed meanwhile
 * (409 `proforma-changed` / `invoice-amount-changed`) the page reads the pro-forma again and the
 * dialog its proposal — the rows start over from it, the alert saying why. A proposal the API
 * refuses (the invoice converted meanwhile, say) is the alert, with nothing to send. Closes with
 * `true` once converted.
 */
@Component({
  selector: 'app-proforma-conversion-dialog',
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
    MatProgressBar,
    PersianNumberPipe,
    RevealFormErrors,
    RialAmountInput,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="title" [subtitle]="'پیش‌فاکتور ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="conversionForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack stack--tight">
        @if (alert(); as message) {
          <app-error-banner [message]="message" />
        }

        @if (proposalResource.isLoading()) {
          <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری پیشنهاد تبدیل" />
        }

        @if (proposal(); as current) {
          <dl class="conversion-facts">
            <div class="conversion-fact">
              <dt>مبلغ برای این پیش‌فاکتور (ریال)</dt>
              <dd>{{ current.invoice.amountForProforma | persianNumber }}</dd>
            </div>
            <div class="conversion-fact">
              <dt>سهم پیش‌پرداخت (ریال)</dt>
              <dd>{{ current.prepaymentShare | persianNumber }}</dd>
            </div>
            <div class="conversion-fact">
              <dt>مانده سهم پیش‌پرداخت پیش از این فاکتور (ریال)</dt>
              <dd>{{ current.prepaymentShareLeft | persianNumber }}</dd>
            </div>
            <div class="conversion-fact">
              <dt>مبلغ قابل تبدیل (ریال)</dt>
              <dd>{{ current.convertible | persianNumber }}</dd>
            </div>
          </dl>

          @for (row of conversionForm.firm; track $index; let index = $index) {
            <fieldset class="settlement-row">
              <legend class="settlement-row__title">
                تعهد قطعی {{ model().firm[index].termTitle }}
              </legend>
              <div class="settlement-row__fields">
                <mat-form-field appearance="outline">
                  <mat-label>مبلغ (ریال)</mat-label>
                  <input
                    matInput
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    appRialAmount
                    [formField]="row.amount"
                  />
                  @if (row.amount().touched() && row.amount().errors().length) {
                    <mat-error>{{ row.amount().errors()[0].message }}</mat-error>
                  }
                </mat-form-field>
                <app-jalali-datetime-field
                  [field]="row.dueDate"
                  [dateLabel]="dueDateLabel"
                  [boundName]="dueDateLabel"
                  [withTime]="false"
                  [notBefore]="proformaDate"
                />
              </div>
              <p class="conversion-row__text">
                روش پرداخت: {{ methods(model().firm[index].methods) }}
              </p>
            </fieldset>
          }

          @for (row of conversionForm.shrinks; track $index; let index = $index) {
            <fieldset class="settlement-row">
              <legend class="settlement-row__title">
                کاهش پیش‌بینی {{ model().shrinks[index].termTitle }}
              </legend>
              <p class="conversion-row__text">
                <span class="conversion-row__pair"
                  >مبلغ فعلی&ngsp;<span class="conversion-row__number">{{
                    model().shrinks[index].currentAmount | persianNumber
                  }}</span></span
                >&ngsp;
                <span class="conversion-row__pair"
                  >مبلغ پس از کاهش&ngsp;<span class="conversion-row__number">{{
                    remaining(model().shrinks[index])
                  }}</span></span
                >
              </p>
              <div class="settlement-row__fields">
                <mat-form-field appearance="outline">
                  <mat-label>کاهش (ریال)</mat-label>
                  <input
                    matInput
                    type="text"
                    inputmode="numeric"
                    autocomplete="off"
                    appRialAmount
                    [formField]="row.shrink"
                  />
                  @if (row.shrink().touched() && row.shrink().errors().length) {
                    <mat-error>{{ row.shrink().errors()[0].message }}</mat-error>
                  }
                </mat-form-field>
                <app-jalali-datetime-field
                  [field]="row.remainderDueDate"
                  [dateLabel]="remainderDateLabel"
                  [boundName]="remainderDateLabel"
                  [withTime]="false"
                  [notBefore]="proformaDate"
                />
              </div>
            </fieldset>
          }

          <dl class="conversion-totals">
            <div class="conversion-fact">
              <dt>جمع تعهد قطعی</dt>
              <dd>{{ firmSum() | persianNumber }} از {{ current.convertible | persianNumber }}</dd>
            </div>
            @if (current.shrinks.length) {
              <div class="conversion-fact">
                <dt>جمع کاهش پیش‌بینی</dt>
                <dd>
                  {{ shrinkSum() | persianNumber }} از {{ current.shrinkTotal | persianNumber }}
                </dd>
              </div>
            }
          </dl>
          @if (current.surplus > 0) {
            <p class="dialog-notice">
              <mat-icon appIcon="info" />
              <span
                >{{ current.surplus | persianNumber }} ریال از این فاکتور بیش از پیش‌بینی‌های مانده
                است و فقط به تعهد قطعی افزوده می‌شود.</span
              >
            </p>
          }

          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="3" [formField]="conversionForm.reason"></textarea>
            <mat-hint
              >اگر مبلغ یا تاریخی را تغییر دهید، دلیل آن را بنویسید. حداکثر ۵۰۰ نویسه.</mat-hint
            >
            @if (conversionForm.reason().touched() && conversionForm.reason().errors().length) {
              <mat-error>{{ conversionForm.reason().errors()[0].message }}</mat-error>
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
          [disabled]="conversionForm().submitting() || !proposal() || proposalResource.isLoading()"
        >
          <mat-icon appIcon="check" />
          تبدیل
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrls: ['./settlement-dialog.scss', './proforma-conversion-dialog.scss'],
})
export class ProformaConversionDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaConversionDialog, boolean>);
  protected readonly data = inject<ProformaInvoiceDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = conversionTitle(this.data.invoice);
  protected readonly dueDateLabel = DUE_DATE;
  protected readonly remainderDateLabel = REMAINDER_DATE;
  protected readonly methods = methodsText;
  protected readonly proformaDate = fromIsoCalendarDate(this.data.proforma.date);

  /** Read as the dialog opens, and again when the pro-forma or the invoice changed meanwhile. */
  protected readonly proposalResource = rxResource({
    stream: () =>
      this.gateway.conversionProposal(this.data.proforma.reference, this.data.invoice.reference),
  });

  protected readonly proposal = computed<AppConversionProposal | undefined>(() =>
    this.proposalResource.hasValue() ? this.proposalResource.value() : undefined,
  );

  /** The rows start from each proposal read. */
  protected readonly model = linkedSignal<ConversionModel>(() => {
    const proposal = this.proposal();
    return proposal ? toConversionModel(proposal) : EMPTY_MODEL;
  });

  /** Why the proposal was read again; it outlives the rows it reset, until the next submission. */
  private readonly staleMessage = signal<string | undefined>(undefined);

  protected readonly conversionForm = form(this.model, (path) => {
    applyEach(path.firm, (row) => {
      validate(row.amount, ({ value }) => {
        if (value().trim() === '') {
          return { kind: 'required', message: 'مبلغ را وارد کنید.' };
        }
        const amount = wholeNumber(value());
        return amount === null || amount < 1
          ? { kind: 'min', message: 'مبلغ هر تعهد قطعی باید بیشتر از صفر باشد.' }
          : undefined;
      });
      validate(row.dueDate, ({ value }) => this.dateError(value(), DUE_DATE));
    });
    applyEach(path.shrinks, (row) => {
      validate(row.shrink, ({ value, valueOf }) => {
        if (value().trim() === '') {
          return undefined;
        }
        const shrink = wholeNumber(value());
        if (shrink === null) {
          return { kind: 'pattern', message: 'کاهش باید عددی صحیح و نامنفی باشد.' };
        }
        return shrink > valueOf(row.currentAmount)
          ? { kind: 'max', message: BELOW_ZERO }
          : undefined;
      });
      validate(row.remainderDueDate, ({ value }) => this.dateError(value(), REMAINDER_DATE));
    });
    validate(path.reason, ({ value, valueOf }) => {
      const proposal = this.proposal();
      if (proposal === undefined || value().trim() !== '') {
        return undefined;
      }
      const model = { firm: valueOf(path.firm), shrinks: valueOf(path.shrinks), reason: '' };
      return differsFromProposal(model, proposal)
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined;
    });
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected readonly firmSum = computed(() => firmTotal(this.model()));
  protected readonly shrinkSum = computed(() => shrinkTotal(this.model()));

  /** The refused proposal, then the API's last refusal of a conversion, then why it was re-read. */
  protected readonly alert = computed<string | undefined>(() => {
    const failed = this.proposalResource.error();
    if (failed !== undefined) {
      return conversionRefusal(failed).message;
    }
    return this.conversionForm().errors()[0]?.message ?? this.staleMessage();
  });

  protected remaining(row: ShrinkRowModel): string {
    const left = remainingAfter(row);
    return left === null ? '—' : formatPersianNumber(left);
  }

  private dateError(day: Date | null, label: string) {
    if (day === null) {
      return { kind: 'required', message: `${label} را انتخاب کنید.` };
    }
    return this.proformaDate !== null && day.getTime() < this.proformaDate.getTime()
      ? { kind: 'min', message: BEFORE_PROFORMA }
      : undefined;
  }

  protected onSubmit(): Promise<boolean> {
    this.staleMessage.set(undefined);
    return submitOrRetry(this.conversionForm, async () => {
      const proposal = this.proposal();
      if (proposal === undefined) {
        return undefined;
      }
      try {
        await firstValueFrom(
          this.gateway.convertInvoice(
            this.data.proforma.reference,
            this.data.invoice.reference,
            toConversionInput(this.model(), proposal),
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        const refusal = conversionRefusal(error);
        if (isConversionStale(error)) {
          this.data.changed();
          this.staleMessage.set(refusal.message);
          this.proposalResource.reload();
          return undefined;
        }
        return refusal.onReason
          ? [{ fieldTree: this.conversionForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }
}
