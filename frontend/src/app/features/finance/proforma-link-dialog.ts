import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form, FormField, maxLength, required, validate } from '@angular/forms/signals';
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
import { MatOption, MatSelect, MatSelectTrigger } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';

import {
  AppLinkCandidate,
  AppLinkInput,
  AppLinkKind,
  AppProformaDetail,
  ProformasGateway,
} from '../../core/finance/proformas-gateway';
import { submitOrRetry } from '../../core/forms/submit-or-retry';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { RevealFormErrors } from '../../ui/reveal-form-errors/reveal-form-errors';
import { candidateRefusal, endingOutcome, LINK_TITLES, TARGET_LABELS } from './link-labels';
import { ProformaEndingSummary } from './proforma-ending-summary';
import { STATUS_LABELS } from './proforma-labels';
import { readFailure } from './read-failure';
import { linkRefusal, linkStaleness, REASON_REQUIRED } from './server-errors';

export interface ProformaLinkDialogData {
  /** The new pro-forma, as the page shows it. */
  readonly proforma: AppProformaDetail;
  readonly kind: AppLinkKind;
  /** Either side is no longer as it was shown: the page reads the pro-forma again. */
  readonly changed: () => void;
}

interface CandidateOption {
  readonly candidate: AppLinkCandidate;
  readonly text: string;
  readonly refusal: string | null;
}

/**
 * «ثبت جایگزینی» and «ثبت الحاقیه» (finance area 7b, design §5.4, §5.6): which old pro-forma of the
 * same customer the page's one replaces or adds to. The choices are read as the dialog opens; each
 * option starts with the number, and one that can't be chosen is disabled with its reason under it.
 *
 * Once a pro-forma is chosen the dialog says what recording does to it: how a replacement ends it,
 * the amounts (`ProformaEndingSummary`), and that the deal leaves the plan when it was approved and
 * the new one isn't yet. An add-on changes nothing. The reason is required for a replacement alone.
 *
 * It sends the version, the status and the amounts it showed. Refused as stale, it never stays on old
 * figures (`linkStaleness`): when the chosen one changed the choice is cleared and the choices are
 * read again, the refusal and the typed reason kept; when the page's own pro-forma did, nothing more
 * is sent. Both have the page read it again. Closes with `true`.
 */
@Component({
  selector: 'app-proforma-link-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    FormField,
    Icon,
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
    MatProgressBar,
    MatSelect,
    MatSelectTrigger,
    ProformaEndingSummary,
    RevealFormErrors,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head [heading]="title" [subtitle]="'پیش‌فاکتور ' + data.proforma.number" />

    <form
      [appRevealFormErrors]="linkForm"
      novalidate
      (submit)="onSubmit(); $event.preventDefault()"
    >
      <mat-dialog-content>
        <!-- Inside, not on it: Material sets the content's own display. -->
        <div class="stack">
          @if (linkForm().errors().length) {
            <app-error-banner [message]="linkForm().errors()[0].message ?? ''" />
          }

          @if (candidatesResource.isLoading()) {
            <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری پیش‌فاکتورها" />
          }

          @if (readError(); as message) {
            <app-error-banner
              [message]="message"
              retryLabel="تلاش دوباره"
              (retry)="candidatesResource.reload()"
            />
          } @else if (options(); as choices) {
            @if (choices.length === 0) {
              <p class="link-dialog__note">این مشتری پیش‌فاکتور دیگری ندارد.</p>
            } @else {
              <mat-form-field appearance="outline">
                <mat-label>{{ targetLabel }}</mat-label>
                <mat-select [formField]="linkForm.target">
                  <mat-select-trigger>{{ chosen()?.text }}</mat-select-trigger>
                  @for (option of choosable(); track option.candidate.reference) {
                    <mat-option
                      [value]="option.candidate.reference"
                      [disabled]="option.refusal !== null"
                    >
                      {{ option.text }}
                      @if (option.refusal; as refusal) {
                        <span class="link-dialog__refusal">{{ refusal }}</span>
                      }
                    </mat-option>
                  }
                </mat-select>
                @if (linkForm.target().touched() && linkForm.target().errors().length) {
                  <mat-error>{{ linkForm.target().errors()[0].message }}</mat-error>
                }
              </mat-form-field>

              <div class="link-dialog__effect" aria-live="polite">
                @if (shown(); as old) {
                  <p class="link-dialog__note">{{ outcome(old) }}</p>
                  @if (replacing) {
                    <app-proforma-ending-summary [ending]="old.replacement.ending" />
                  }
                  @if (leavesPlan(old)) {
                    <p class="link-dialog__warning">
                      <mat-icon appIcon="info" />
                      <span>{{ notInPlan }}</span>
                    </p>
                  }
                }
              </div>

              <mat-form-field appearance="outline">
                <mat-label>دلیل</mat-label>
                <textarea matInput rows="3" [formField]="linkForm.reason"></textarea>
                <mat-hint>{{ replacing ? '' : 'اختیاری؛ ' }}حداکثر ۵۰۰ نویسه</mat-hint>
                @if (linkForm.reason().touched() && linkForm.reason().errors().length) {
                  <mat-error>{{ linkForm.reason().errors()[0].message }}</mat-error>
                }
              </mat-form-field>
            }
          }
        </div>
      </mat-dialog-content>

      <mat-dialog-actions class="dialog-footer">
        <button matButton type="button" mat-dialog-close>
          <mat-icon appIcon="cancel" />انصراف
        </button>
        <button matButton="filled" type="submit" [disabled]="!canSend()">
          <mat-icon appIcon="check" />
          ثبت
        </button>
      </mat-dialog-actions>
    </form>
  `,
  styleUrl: './proforma-link-dialog.scss',
})
export class ProformaLinkDialog {
  private readonly dialogRef = inject(MatDialogRef<ProformaLinkDialog, boolean>);
  protected readonly data = inject<ProformaLinkDialogData>(MAT_DIALOG_DATA);
  private readonly gateway = inject(ProformasGateway);

  protected readonly title = LINK_TITLES[this.data.kind];
  protected readonly targetLabel = TARGET_LABELS[this.data.kind];
  protected readonly replacing = this.data.kind === 'replacement';
  protected readonly notInPlan =
    'تا تأیید پیش‌فاکتور جدید و ثبت شرایط آن، مبلغی از این توافق در تراز نمی‌آید.';

  /** Read as the dialog opens, and again when the chosen pro-forma changed meanwhile. */
  protected readonly candidatesResource = rxResource({
    stream: () => this.gateway.linkCandidates(this.data.proforma.reference),
  });

  protected readonly options = computed<readonly CandidateOption[] | undefined>(() =>
    this.candidatesResource.hasValue()
      ? this.candidatesResource.value().map((candidate) => ({
          candidate,
          text: `${candidate.number} · ${formatPersianNumber(candidate.finalAmount)} ریال · ${STATUS_LABELS[candidate.status]}`,
          refusal: candidateRefusal(this.data.kind, candidate),
        }))
      : undefined,
  );

  protected readonly readError = computed<string | undefined>(() => {
    switch (readFailure(this.candidatesResource.error())) {
      case undefined:
        return undefined;
      case 'sales-data-unavailable':
        return 'اطلاعات نوسا در دسترس نیست.';
      default:
        return 'پیش‌فاکتورهای این مشتری بارگذاری نشد.';
    }
  });

  private readonly model = signal({ target: '', reason: '' });

  /** None while they are read again: the resource still holds the old ones, and their figures. */
  protected readonly choosable = computed<readonly CandidateOption[]>(() =>
    this.candidatesResource.isLoading() ? [] : (this.options() ?? []),
  );

  /** A refused one is never chosen, however it came to be the field's value. */
  protected readonly chosen = computed(() =>
    this.choosable().find(
      ({ candidate, refusal }) => candidate.reference === this.model().target && refusal === null,
    ),
  );

  /** The page's own pro-forma changed meanwhile: nothing more is sent from this dialog. */
  private readonly overtaken = signal(false);

  /** The one whose figures are on screen; none once they are old. */
  protected readonly shown = computed(() =>
    this.overtaken() ? undefined : this.chosen()?.candidate,
  );

  protected readonly linkForm = form(this.model, (path) => {
    required(path.target, { message: `${this.targetLabel} را انتخاب کنید.` });
    validate(path.target, () =>
      this.model().target !== '' && this.chosen() === undefined
        ? { kind: 'required', message: `${this.targetLabel} را انتخاب کنید.` }
        : undefined,
    );
    required(path.reason, { message: REASON_REQUIRED, when: () => this.replacing });
    validate(path.reason, ({ value }) =>
      this.replacing && value() !== '' && value().trim() === ''
        ? { kind: 'required', message: REASON_REQUIRED }
        : undefined,
    );
    maxLength(path.reason, 500, { message: 'دلیل حداکثر ۵۰۰ نویسه است.' });
  });

  protected readonly canSend = computed(
    () =>
      !this.overtaken() &&
      !this.linkForm().submitting() &&
      !this.candidatesResource.isLoading() &&
      (this.options()?.length ?? 0) > 0,
  );

  protected outcome(old: AppLinkCandidate): string {
    return this.replacing ? endingOutcome(old) : `پیش‌فاکتور ${old.number} تغییری نمی کند.`;
  }

  /** An approved deal ends before the one that replaces it is approved (design §5.4). */
  protected leavesPlan(old: AppLinkCandidate): boolean {
    return this.replacing && old.status === 'approved' && this.data.proforma.status === 'awaiting';
  }

  protected onSubmit(): Promise<boolean> {
    return submitOrRetry(this.linkForm, async () => {
      const old = this.shown();
      if (old === undefined) {
        return undefined;
      }
      try {
        await firstValueFrom(this.gateway.link(this.data.proforma.reference, this.link(old)), {
          defaultValue: undefined,
        });
      } catch (error) {
        this.leaveOldFigures(linkStaleness(error));
        const refusal = linkRefusal(error);
        return refusal.onReason
          ? [{ fieldTree: this.linkForm.reason, kind: 'server', message: refusal.message }]
          : [{ kind: 'server', message: refusal.message }];
      }
      this.dialogRef.close(true);
      return undefined;
    });
  }

  private leaveOldFigures(stale: ReturnType<typeof linkStaleness>): void {
    if (stale === undefined) {
      return;
    }
    this.data.changed();
    if (stale === 'proforma') {
      this.overtaken.set(true);
      return;
    }
    this.model.update((model) => ({ ...model, target: '' }));
    this.candidatesResource.reload();
  }

  private link(old: AppLinkCandidate): AppLinkInput {
    const reason = this.model().reason.trim();
    return {
      kind: this.data.kind,
      targetReference: old.reference,
      expectedVersion: this.data.proforma.version,
      expectedTargetStatus: old.status,
      ...(this.replacing
        ? {
            expectedToCredit: old.replacement.ending?.toCredit ?? 0,
            expectedReleased: old.replacement.ending?.released ?? 0,
          }
        : {}),
      ...(reason === '' ? {} : { reason }),
    };
  }
}
