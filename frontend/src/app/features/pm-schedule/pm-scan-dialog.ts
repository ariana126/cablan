import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButton } from '@angular/material/button';
import {
  MatDialogActions,
  MatDialogClose,
  MatDialogContent,
  MatDialogRef,
} from '@angular/material/dialog';
import { MatIcon } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';

import { AppDailyPmTask, PmScheduleGateway } from '../../core/maintenance/pm-schedule-gateway';
import { equipmentIdInQrPayload } from '../../core/qc/equipment-qr';
import { cameraFailureOf, QrCameraScanner, QrScanSession } from '../../core/qc/qr-camera-scanner';
import { DialogHead } from '../../ui/dialog-head/dialog-head';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { CAMERA_MESSAGES, INVALID_QR } from '../qc-inspection/qc-scan-dialog';

/**
 * The scanned equipment and its rows of today's list — exactly what may be recorded on it now. With
 * none (nothing due, or a retired or unknown equipment) `name` is `''`: the list is where a name
 * comes from.
 */
export interface PmScannedEquipment {
  readonly id: string;
  readonly name: string;
  /** Overdue first, then due today, each part in the API's order; empty when nothing is due. */
  readonly tasks: readonly AppDailyPmTask[];
}

type ScanState =
  | { readonly kind: 'starting' }
  | { readonly kind: 'scanning'; readonly invalidCode: boolean }
  | { readonly kind: 'looking-up' }
  /** A list that cannot be read, or a camera that cannot be used. */
  | { readonly kind: 'stopped'; readonly message: string };

/**
 * A recognised equipment with no due or overdue work today, said by the page once the scan closes.
 * Retired and unknown equipment have no rows either, so they read the same: nothing on it can be
 * recorded now.
 */
export const NOTHING_DUE = 'برای این تجهیز کار سررسیده یا عقب افتاده ای نیست';

/**
 * One equipment's rows of today's list — exactly its due and overdue work, without what was
 * recorded today — overdue first, each part in the API's order.
 */
export function rowsOf(today: readonly AppDailyPmTask[], equipmentId: string): AppDailyPmTask[] {
  const own = today.filter((task) => task.equipmentId === equipmentId);
  return [
    ...own.filter((task) => task.status === 'overdue'),
    ...own.filter((task) => task.status !== 'overdue'),
  ];
}

function lookUpFailure(error: unknown): string {
  if (error instanceof HttpErrorResponse && error.status === 403) {
    return 'شما اجازهٔ ثبت انجام کارهای PM را ندارید.';
  }
  return 'برنامهٔ امروز بارگذاری نشد. دوباره تلاش کنید.';
}

/**
 * «اسکن QR تجهیز» on the daily PM list (issue #161): the device's camera reading the code on an
 * equipment — the same stickers and the same reader as QC's (`QcScanDialog`), so the same messages.
 * `CABLAN-EQ:<id>` stops the camera and reads today's list again (`GET /pm-schedule/daily`); that
 * equipment's rows are exactly its due and overdue work, without what was recorded today. It closes
 * with them: the page opens the recording dialog, or, with none, says «برای این تجهیز کار سررسیده یا
 * عقب افتاده ای نیست» (`NOTHING_DUE`) and opens nothing. Any other code is «QR نامعتبر است» and
 * scanning goes on; a list that cannot be read is said here, with «اسکن دوباره».
 *
 * The camera is `QrCameraScanner`, a thin adapter a spec replaces; it is released whenever the dialog
 * closes. Nothing here records anything.
 */
@Component({
  selector: 'app-pm-scan-dialog',
  imports: [
    DialogHead,
    ErrorBanner,
    Icon,
    MatButton,
    MatDialogActions,
    MatDialogClose,
    MatDialogContent,
    MatIcon,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <app-dialog-head
      heading="اسکن QR تجهیز"
      subtitle="QR چسبانده شده روی تجهیز را جلوی دوربین بگیرید."
    />

    <mat-dialog-content class="stack stack--tight">
      <div class="scan-viewport" [class.scan-viewport--off]="!cameraOn()">
        <!-- The camera's picture; muted and inline so a phone plays it in place. -->
        <video #video class="scan-viewport__video" muted playsinline aria-hidden="true"></video>
        @if (cameraOn()) {
          <span class="scan-viewport__frame" aria-hidden="true"></span>
        }
      </div>

      <p class="scan-status" role="status">{{ status() }}</p>

      @if (alert(); as message) {
        <app-error-banner [message]="message" />
      }
    </mat-dialog-content>

    <mat-dialog-actions class="dialog-footer">
      <button matButton type="button" mat-dialog-close><mat-icon appIcon="cancel" />انصراف</button>
      @if (state().kind === 'stopped') {
        <button matButton="filled" type="button" (click)="scanAgain()">
          <mat-icon appIcon="qr-code" />
          اسکن دوباره
        </button>
      }
    </mat-dialog-actions>
  `,
  // The QC scan's picture, frame and status line, unchanged: one look for one camera.
  styleUrl: '../qc-inspection/qc-scan-dialog.scss',
})
export class PmScanDialog {
  private readonly dialogRef = inject(MatDialogRef<PmScanDialog, PmScannedEquipment>);
  private readonly camera = inject(QrCameraScanner);
  private readonly schedule = inject(PmScheduleGateway);
  private readonly video = viewChild.required<ElementRef<HTMLVideoElement>>('video');

  protected readonly state = signal<ScanState>({ kind: 'starting' });
  private session: QrScanSession | undefined;
  private destroyed = false;

  protected readonly cameraOn = computed(() => this.state().kind === 'scanning');

  protected readonly status = computed(() => {
    switch (this.state().kind) {
      case 'starting':
        return 'در حال باز کردن دوربین…';
      case 'scanning':
        return 'در انتظار QR تجهیز…';
      case 'looking-up':
        return 'QR خوانده شد؛ در حال یافتن کارهای تجهیز…';
      case 'stopped':
        return 'اسکن متوقف شد.';
    }
  });

  protected readonly alert = computed(() => {
    const state = this.state();
    if (state.kind === 'stopped') {
      return state.message;
    }
    return state.kind === 'scanning' && state.invalidCode ? INVALID_QR : undefined;
  });

  constructor() {
    afterNextRender(() => void this.startCamera());
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.stopCamera();
    });
  }

  protected scanAgain(): void {
    void this.startCamera();
  }

  private async startCamera(): Promise<void> {
    this.state.set({ kind: 'starting' });
    try {
      const session = await this.camera.start(this.video().nativeElement, (text) =>
        this.onText(text),
      );
      if (this.destroyed) {
        session.stop();
        return;
      }
      this.session = session;
      this.state.set({ kind: 'scanning', invalidCode: false });
    } catch (error) {
      this.state.set({ kind: 'stopped', message: CAMERA_MESSAGES[cameraFailureOf(error)] });
    }
  }

  private stopCamera(): void {
    this.session?.stop();
    this.session = undefined;
  }

  /** Every decoded frame — the same code arrives many times while it stays in view. */
  private onText(text: string): void {
    if (this.state().kind !== 'scanning') {
      return;
    }
    const equipmentId = equipmentIdInQrPayload(text);
    if (equipmentId === undefined) {
      this.state.set({ kind: 'scanning', invalidCode: true });
      return;
    }
    this.state.set({ kind: 'looking-up' });
    this.stopCamera();
    void this.lookUp(equipmentId);
  }

  private async lookUp(equipmentId: string): Promise<void> {
    try {
      const today = await firstValueFrom(this.schedule.daily());
      const tasks = rowsOf(today, equipmentId);
      this.dialogRef.close({ id: equipmentId, name: tasks[0]?.equipmentName ?? '', tasks });
    } catch (error) {
      this.state.set({ kind: 'stopped', message: lookUpFailure(error) });
    }
  }
}
