import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import {
  MAT_DIALOG_DATA,
  MatDialogActions,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { filter, firstValueFrom } from 'rxjs';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import {
  PmItemRecordingResult,
  PmScheduleGateway,
} from '../../core/maintenance/pm-schedule-gateway';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { pmRefusalReason, PmSubmissionFailure, pmSubmissionFailureOf } from './server-errors';

/** One ticked row, as the recording dialog hands it over: already read, ready to send. */
export interface PmSubmissionItem {
  readonly planItemId: string;
  readonly activityName: string;
  /** The occurrence's due date as the list showed it, ISO `YYYY-MM-DD`. */
  readonly dueDate: string;
  /** As typed; blank is not sent. */
  readonly notes: string;
  /** `null` sends none. */
  readonly operatingHours: number | null;
}

export interface PmSubmissionDialogData {
  readonly equipment: { readonly id: string; readonly name: string };
  /** At least one, in the checklist's order. */
  readonly items: readonly PmSubmissionItem[];
  /** New for a new submission; the pending one's when it is sent again. */
  readonly submissionId: string;
  /** The same submission again: an earlier sending of it got no answer. */
  readonly resumed: boolean;
}

/**
 * How the dialog closed: whether anything went out (so the list may have moved), which items are
 * recorded (so their ticks can go), and whether the submission is `settled` — every item answered,
 * or the whole of it refused, so nothing more can be recorded under its id. An unsettled one (no
 * answer came) must be sent again under the same id.
 */
export interface PmSubmissionOutcome {
  readonly sent: boolean;
  readonly recorded: readonly string[];
  readonly settled: boolean;
}

interface ShownResult {
  readonly planItemId: string;
  readonly name: string;
  readonly recorded: boolean;
  readonly reason: string;
}

/**
 * «ثبت انجام» for one scanned equipment's ticked PM work (issue #161), stacked over the recording
 * dialog. There is nothing to ask, so it sends as it opens — every item under one `submissionId`
 * (`POST /equipment/{id}/pm-executions`), which the API never records twice — and the answer
 * replaces the list: each «ثبت شد», or «ثبت نشد» and why (`pmRefusalReason`).
 *
 * No answer (status 0, 5xx) is the alert — some items may be recorded already — with «انصراف» and
 * «ارسال دوباره», the very same body. A refusal of the whole submission (403, an unknown equipment,
 * `pm-submission-mismatch`) is the alert with «بستن». A per-item refusal is final (deactivated,
 * retired, already recorded), so a full answer offers «بستن» alone.
 *
 * «بستن» appears only once an answer is on screen, and the head has no close button: «بستن» is the
 * sign the answer is in. Every way out (Escape and a click outside included) closes with a
 * `PmSubmissionOutcome`; open it with `disableClose: true`. None closes it while a sending is on its
 * way: its answer would be lost, and with it whether the submission settled. (QC's
 * `QcSubmissionDialog` is the precedent, less its tracking number.)
 */
@Component({
  selector: 'app-pm-submission-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogContent,
    MatIcon,
    MatProgressBar,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      heading="ثبت انجام کارهای PM"
      [subtitle]="data.equipment.name"
      [showClose]="false"
    />

    <mat-dialog-content class="stack">
      @if (data.resumed && results() === undefined) {
        <p class="dialog-notice">
          <mat-icon appIcon="info" />
          <span
            >ارسال قبلی همین ثبت بی‌پاسخ ماند؛ ممکن است برخی کارها ثبت شده باشند. همان ثبت دوباره
            فرستاده می‌شود و هیچ کاری دو بار ثبت نمی‌شود.</span
          >
        </p>
      }
      @if (sending()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال ثبت انجام کارها" />
      }
      @if (failure(); as failed) {
        <app-error-banner
          class="answer-focus"
          tabindex="-1"
          [message]="failed.message"
          [detail]="failed.kind === 'unanswered' ? failed.detail : undefined"
        />
      }

      <div class="answer" role="status">
        @if (shownResults(); as results) {
          <h3 class="answer__title answer-focus" tabindex="-1">نتیجه ثبت</h3>
          <ul class="items">
            @for (result of results; track result.planItemId) {
              <li class="result items__item">
                <span class="items__name">{{ result.name }}</span>
                @if (result.recorded) {
                  <span class="outcome outcome--recorded">
                    <mat-icon appIcon="check-circle" />
                    ثبت شد
                  </span>
                } @else {
                  <span class="outcome outcome--refused">
                    <mat-icon appIcon="block" />
                    ثبت نشد
                  </span>
                  <span class="items__detail">{{ result.reason }}</span>
                }
              </li>
            }
          </ul>
        }
      </div>

      @if (shownResults() === undefined) {
        <div class="stack stack--tight">
          <h3 class="answer__title">کارهای انتخاب‌شده</h3>
          <ul class="items">
            @for (item of data.items; track item.planItemId) {
              <li class="items__item">
                <span class="items__name">{{ item.activityName }}</span>
                <span class="items__due">موعد {{ jalaliDate(item.dueDate) }}</span>
              </li>
            }
          </ul>
        </div>
      }
    </mat-dialog-content>

    <mat-dialog-actions class="dialog-footer">
      @if (answered()) {
        <button matButton type="button" (click)="close()">
          <mat-icon appIcon="close" />
          بستن
        </button>
      } @else {
        <button matButton type="button" [disabled]="sending()" (click)="close()">
          <mat-icon appIcon="cancel" />
          انصراف
        </button>
      }
      @if (failure()?.kind === 'unanswered') {
        <button matButton="filled" type="button" [disabled]="sending()" (click)="resend()">
          <mat-icon appIcon="retry" />
          ارسال دوباره
        </button>
      }
    </mat-dialog-actions>
  `,
  styleUrl: './pm-submission-dialog.scss',
})
export class PmSubmissionDialog {
  protected readonly data = inject<PmSubmissionDialogData>(MAT_DIALOG_DATA);
  private readonly dialogRef =
    inject<MatDialogRef<PmSubmissionDialog, PmSubmissionOutcome>>(MatDialogRef);
  private readonly gateway = inject(PmScheduleGateway);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly jalaliDate = formatJalaliCalendarDate;

  protected readonly sending = signal(false);
  protected readonly results = signal<readonly PmItemRecordingResult[] | undefined>(undefined);
  protected readonly failure = signal<PmSubmissionFailure | undefined>(undefined);

  protected readonly shownResults = computed<ShownResult[] | undefined>(() =>
    this.results()?.map((result) => {
      const name =
        this.data.items.find((item) => item.planItemId === result.planItemId)?.activityName ??
        result.activityName ??
        '';
      return {
        planItemId: result.planItemId,
        name,
        recorded: result.outcome === 'recorded',
        reason:
          result.outcome === 'recorded'
            ? ''
            : pmRefusalReason(result.problemType, name, this.data.equipment.name),
      };
    }),
  );

  /** An answer is on screen: every item's outcome, or a refusal of the whole submission. */
  protected readonly answered = computed(
    () => this.results() !== undefined || this.failure()?.kind === 'refused',
  );

  constructor() {
    const destroyRef = inject(DestroyRef);
    this.dialogRef
      .keydownEvents()
      .pipe(
        filter((event) => event.key === 'Escape' && !this.sending()),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.close());
    this.dialogRef
      .backdropClick()
      .pipe(
        filter(() => !this.sending()),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe(() => this.close());
    void this.send();
  }

  protected resend(): void {
    void this.send();
  }

  protected close(): void {
    this.dialogRef.close({
      sent: true,
      recorded: (this.results() ?? [])
        .filter((result) => result.outcome === 'recorded')
        .map((result) => result.planItemId),
      settled: this.answered(),
    });
  }

  private async send(): Promise<void> {
    this.sending.set(true);
    try {
      const { results } = await firstValueFrom(
        this.gateway.recordExecutions(this.data.equipment.id, {
          submissionId: this.data.submissionId,
          items: this.data.items.map(({ planItemId, notes, operatingHours }) => ({
            planItemId,
            notes,
            ...(operatingHours === null ? {} : { operatingHours }),
          })),
        }),
      );
      this.failure.set(undefined);
      this.results.set(results);
    } catch (error) {
      this.failure.set(pmSubmissionFailureOf(error, this.data.equipment.name));
    } finally {
      this.sending.set(false);
    }
    this.focusTheAnswer();
  }

  /** The answer replaces what was on screen; focus goes to it. */
  private focusTheAnswer(): void {
    afterNextRender(
      () => this.host.nativeElement.querySelector<HTMLElement>('.answer-focus')?.focus(),
      { injector: this.injector },
    );
  }
}
