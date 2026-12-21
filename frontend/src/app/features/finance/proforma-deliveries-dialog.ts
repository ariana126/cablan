import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import {
  applyEach,
  disabled,
  form,
  FormField,
  maxLength,
  required,
  validate,
} from '@angular/forms/signals';
import { MatButton } from '@angular/material/button';
import { MatCheckbox } from '@angular/material/checkbox';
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
import { firstValueFrom } from 'rxjs';

import { fromIsoCalendarDate } from '../../core/date/calendar-date';
import { ProformasGateway } from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { ProformaSettlementDialogData } from './proforma-terms-dialog';
import { isProformaChanged, REASON_REQUIRED, settlementRefusal } from './server-errors';
import {
  DeliveryRowModel,
  NOTE_MAX_LENGTH,
  toDeliveryInput,
  toDeliveryRow,
} from './settlement-form';
import { deliveryName, SETTLEMENT_DIALOG_TITLES } from './settlement-labels';

const DELIVERY_DATE = 'تاریخ تحویل';

interface DeliveriesModel {
  readonly rows: DeliveryRowModel[];
  readonly reason: string;
}

/**
 * «ویرایش برنامه تحویل» (finance area 2, design T3): the pro-forma's delivery schedule. A delivery
 * is known by its number, which never shifts: a new one takes the largest number the schedule has
 * had in this dialog + 1, and removing one renumbers nothing.
 *
 * **The markup is a contract** with the acceptance suite (the plan's "UI markup contract"): each
 * delivery a `<fieldset>` — a `group` named by its `<legend>` «تحویل K»; inside it the shared Jalali
 * field «تاریخ تحویل», the checkbox «تاریخ نامشخص» (which disables the date: approval may come
 * before the date is agreed), the input «توضیح» and «حذف تحویل K». Below them «افزودن تحویل»; the
 * textarea «دلیل» only while approved; «انصراف» / «ثبت».
 *
 * Refusals are the dialog's alert, worded client-side — removing a delivery a term follows names it
 * and the terms (409 `delivery-in-use`); a missing reason is the field's error; a stale `version`
 * (409 `proforma-changed`) tells the page to read the pro-forma again and sends no more. Closes with
 * `true` once saved.
 */
@Component({
  selector: 'app-proforma-deliveries-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
    JalaliDatetimeField,
    MatButton,
    MatCheckbox,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatError,
    MatFormField,
    MatHint,
    MatIcon,
    MatInput,
    MatLabel,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="title" [subtitle]="'پیش‌فاکتور ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="deliveriesForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content class="stack stack--tight">
        @if (deliveriesForm().errors().length) {
          <app-error-banner [message]="deliveriesForm().errors()[0].message ?? ''" />
        }

        @if (deliveriesForm.rows.length === 0) {
          <p class="settlement-dialog__empty">
            برنامه تحویل خالی است؛ با «افزودن تحویل» شروع کنید.
          </p>
        }

        @for (row of deliveriesForm.rows; track $index) {
          <fieldset class="settlement-row">
            <legend class="settlement-row__title">{{ deliveryName(row.number().value()) }}</legend>

            <div class="settlement-row__fields">
              <app-jalali-datetime-field
                class="settlement-row__date"
                [field]="row.date"
                [dateLabel]="deliveryDateLabel"
                [boundName]="deliveryDateLabel"
                [withTime]="false"
                [notBefore]="proformaDate"
              />
              <mat-checkbox class="settlement-row__unknown" [formField]="row.unknown"
                >تاریخ نامشخص</mat-checkbox
              >
              <mat-form-field appearance="outline">
                <mat-label>توضیح</mat-label>
                <input matInput type="text" autocomplete="off" [formField]="row.note" />
                @if (row.note().touched() && row.note().errors().length) {
                  <mat-error>{{ row.note().errors()[0].message }}</mat-error>
                }
              </mat-form-field>
            </div>

            <button
              matButton
              type="button"
              class="button--small settlement-row__remove"
              [attr.aria-label]="'حذف ' + deliveryName(row.number().value())"
              (click)="removeRow(row.number().value())"
            >
              <mat-icon appIcon="delete" />
              حذف
            </button>
          </fieldset>
        }

        <div>
          <button #addButton matButton="outlined" type="button" (click)="addRow()">
            <mat-icon appIcon="add" />
            افزودن تحویل
          </button>
        </div>

        @if (approved) {
          <mat-form-field appearance="outline">
            <mat-label>دلیل</mat-label>
            <textarea matInput rows="3" [formField]="deliveriesForm.reason"></textarea>
            <mat-hint>پیش‌فاکتور تأیید شده است؛ دلیل تغییر را بنویسید. حداکثر ۵۰۰ نویسه.</mat-hint>
            @if (deliveriesForm.reason().touched() && deliveriesForm.reason().errors().length) {
              <mat-error>{{ deliveriesForm.reason().errors()[0].message }}</mat-error>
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
          [disabled]="deliveriesForm().submitting() || overtaken()"
        >
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './settlement-dialog.scss',
})
export class ProformaDeliveriesDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaDeliveriesDialog, boolean>);
  protected readonly data = inject<ProformaSettlementDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = SETTLEMENT_DIALOG_TITLES.deliveries;
  protected readonly deliveryDateLabel = DELIVERY_DATE;
  protected readonly deliveryName = deliveryName;

  /** A reason is asked — and required — only once the pro-forma is approved (design T9). */
  protected readonly approved = this.data.proforma.status === 'approved';
  protected readonly proformaDate = fromIsoCalendarDate(this.data.proforma.date);

  protected readonly overtaken = signal(false);

  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });

  /** The largest number given so far, removed deliveries included — so none is given twice. */
  private largestNumber = Math.max(
    0,
    ...this.data.proforma.deliveries.map((delivery) => delivery.number),
  );

  private readonly model = signal<DeliveriesModel>({
    rows: this.data.proforma.deliveries.map(toDeliveryRow),
    reason: '',
  });

  protected readonly deliveriesForm = form(this.model, (path) => {
    applyEach(path.rows, (row) => {
      disabled(row.date, ({ valueOf }) => valueOf(row.unknown));
      required(row.date, {
        message: `${DELIVERY_DATE} را انتخاب کنید.`,
        when: ({ valueOf }) => !valueOf(row.unknown),
      });
      validate(row.date, ({ value, valueOf }) => {
        const day = value();
        return !valueOf(row.unknown) &&
          day !== null &&
          this.proformaDate !== null &&
          day.getTime() < this.proformaDate.getTime()
          ? { kind: 'min', message: 'تاریخ تحویل نمی تواند قبل از تاریخ پیش‌فاکتور باشد.' }
          : undefined;
      });
      maxLength(row.note, NOTE_MAX_LENGTH, { message: 'توضیح حداکثر ۲۰۰ نویسه است.' });
    });
    validate(path.reason, ({ value }) =>
      this.approved && value().trim() === ''
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected addRow(): void {
    this.largestNumber += 1;
    const row: DeliveryRowModel = {
      number: this.largestNumber,
      unknown: false,
      date: null,
      note: '',
    };
    this.model.update((model) => ({ ...model, rows: [...model.rows, row] }));
  }

  /** The delivery's button goes with it, so focus moves to «افزودن تحویل». */
  protected removeRow(number: number): void {
    this.model.update((model) => ({
      ...model,
      rows: model.rows.filter((row) => row.number !== number),
    }));
    this.addButton()?.nativeElement.focus();
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.deliveriesForm, async () => {
      const { rows, reason } = this.model();
      const deliveries = rows.map(toDeliveryInput).sort((a, b) => a.number - b.number);
      try {
        await firstValueFrom(
          this.gateway.saveDeliveries(
            this.data.proforma.reference,
            this.data.proforma.version,
            deliveries,
            this.approved ? reason.trim() : null,
          ),
          { defaultValue: undefined },
        );
      } catch (error) {
        if (isProformaChanged(error)) {
          this.overtaken.set(true);
          this.data.changed();
        }
        const refusal = settlementRefusal(error, (problem) => this.deliveryUsedBy(problem.terms));
        return refusal.onReason
          ? [{ fieldTree: this.deliveriesForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }

  /** The delivery the saved terms of these titles follow — the one a removal was refused for. */
  private deliveryUsedBy(titles: readonly string[] | undefined): number | undefined {
    const terms = this.data.proforma.settlementTerms?.terms ?? [];
    return (
      terms.find((term) => titles?.includes(term.title) && term.deliveryNumber !== null)
        ?.deliveryNumber ?? undefined
    );
  }
}
