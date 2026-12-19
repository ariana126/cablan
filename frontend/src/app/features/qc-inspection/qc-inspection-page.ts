import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  input,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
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
import { ActivatedRoute, Router } from '@angular/router';

import { AppQcEquipment } from '../../core/qc/qc-equipment-gateway';
import { QcInspectionsGateway } from '../../core/qc/qc-inspections-gateway';
import { qcLastExecution } from '../../core/qc/qc-time';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { QcChecklist } from './qc-checklist';
import { QcRecordingDialog, QcRecordingDialogData } from './qc-recording-dialog';
import { QcScanDialog } from './qc-scan-dialog';

const COLUMNS = ['activity', 'lastPerformedAt'];

/**
 * `/qc-inspection` — «بازرسی حین تولید» under «کنترل کیفیت» (issue #119), the QC inspector's page
 * (Management, the Factory Manager and the System Admin too). «اسکن QR تجهیز» opens the camera
 * (`QcScanDialog`); a code it recognises opens that equipment's recording dialog
 * (`QcRecordingDialog`, its checklist of issue #132) in its place, and when that closes having sent
 * something the list below is read again. `?scan=true` (the home page's «اسکن QR تجهیز» shortcut,
 * issue #130) starts that scan on arrival.
 *
 * Below, every in-service equipment with QC activities assigned (`GET /qc-inspections`, by name),
 * each a `<section>` named by its `h3` — the equipment's name — around a table «فعالیت» | «آخرین
 * انجام» («بدون سابقه» when never recorded), which the inspector plans the next inspections from.
 * The acceptance suite finds each table as the first after the heading naming the equipment, and
 * waits for the sheet's progress bar to go. Recording starts from a scan only: the code on the
 * machine is the proof the inspector stood at it — the list has no checkbox and no «ثبت انجام».
 *
 * **On a phone the scan button stays in reach** (issue #160): the page column is a
 * `.pinned-actions` column and the button sits in its `.pinned-actions__bar`, so below 40rem of
 * column the bar leaves the header and is pinned to the bottom of the screen however far the list
 * scrolls (`styles/_pinned-actions.scss`). It is still the one button, in the header's DOM, which
 * is what the scan dialogs hand focus back to.
 *
 * Each equipment's `QcChecklist` is held here, not by the dialog, so a submission whose answer never
 * came is resumed under the same id when the same equipment is scanned again.
 */
@Component({
  selector: 'app-qc-inspection-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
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
    PageHeader,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack pinned-actions">
      <app-page-header
        heading="بازرسی حین تولید"
        description="QR چسبانده شده روی تجهیز را اسکن کنید تا انجام فعالیت‌های QC آن را ثبت کنید."
      >
        <!-- In the header on a wide column; pinned to the bottom of the screen on a phone. -->
        <div ngProjectAs="[pageHeaderActions]" class="pinned-actions__bar qc-inspection__scan-bar">
          <button #scanButton matButton="filled" type="button" (click)="startScan()">
            <mat-icon appIcon="qr-code" />
            اسکن QR تجهیز
          </button>
        </div>
      </app-page-header>

      <app-data-sheet
        heading="فعالیت‌های QC تجهیزات"
        [count]="inspectionsResource.status() === 'loading' ? null : equipment().length"
        [loading]="inspectionsResource.isLoading()"
        loadingLabel="در حال بارگذاری فعالیت‌های QC تجهیزات"
      >
        @if (inspectionsResource.status() === 'loading') {
          <!-- The sheet's progress bar says it. -->
        } @else if (forbidden()) {
          <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
        } @else if (inspectionsResource.error()) {
          <app-error-banner
            message="فعالیت‌های QC تجهیزات بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="inspectionsResource.reload()"
          />
        } @else if (equipment().length === 0) {
          <app-empty-state
            message="هیچ تجهیز فعالی فعالیت QC تخصیص‌یافته ندارد."
            description="فعالیت‌های QC در «کنترل کیفیت › پرونده QC تجهیزات» به تجهیزات تخصیص داده می‌شوند."
          />
        } @else {
          <div class="inspection-boxes">
            @for (item of equipment(); track item.id) {
              <section class="inspection-box" [attr.aria-labelledby]="headingId(item)">
                <h3 class="inspection-box__title" [id]="headingId(item)">{{ item.name }}</h3>
                <table mat-table [dataSource]="item.activities">
                  <ng-container matColumnDef="activity">
                    <th mat-header-cell *matHeaderCellDef>فعالیت</th>
                    <td mat-cell *matCellDef="let activity" class="inspection-box__activity">
                      {{ activity.activityName }}
                    </td>
                  </ng-container>
                  <ng-container matColumnDef="lastPerformedAt">
                    <th mat-header-cell *matHeaderCellDef>
                      <span class="cell-end">آخرین انجام</span>
                    </th>
                    <td mat-cell *matCellDef="let activity">
                      <span
                        class="cell-end"
                        [class.inspection-box__none]="activity.lastPerformedAt === null"
                        >{{ lastExecution(activity.lastPerformedAt) }}</span
                      >
                    </td>
                  </ng-container>
                  <tr mat-header-row *matHeaderRowDef="columns"></tr>
                  <tr mat-row *matRowDef="let row; columns: columns"></tr>
                </table>
              </section>
            }
          </div>
        }
      </app-data-sheet>
    </div>
  `,
  styleUrl: './qc-inspection-page.scss',
})
export class QcInspectionPage {
  private readonly gateway = inject(QcInspectionsGateway);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly scanButton = viewChild('scanButton', { read: ElementRef<HTMLButtonElement> });

  /**
   * `?scan=true` — how the home page's «اسکن QR تجهیز» shortcut starts a scan (issue #130). The page
   * starts it once, exactly as its own «اسکن QR تجهیز» does, then drops the parameter so a reload
   * or the back button does not open the camera again.
   */
  readonly scan = input<string>();

  constructor() {
    // After the first render, so the scan dialog has the page's own button to hand focus back to.
    afterNextRender(() => {
      if (this.scan() !== 'true') {
        return;
      }
      this.startScan();
      void this.router.navigate([], {
        relativeTo: this.route,
        queryParams: { scan: null },
        queryParamsHandling: 'merge',
        replaceUrl: true,
      });
    });
  }

  protected readonly columns = COLUMNS;
  protected readonly lastExecution = qcLastExecution;

  protected readonly inspectionsResource = rxResource({
    stream: () => this.gateway.list(),
    defaultValue: [] as AppQcEquipment[],
  });

  protected readonly equipment = computed<AppQcEquipment[]>(() =>
    this.inspectionsResource.hasValue() ? this.inspectionsResource.value() : [],
  );

  protected readonly forbidden = computed(() => {
    const error = this.inspectionsResource.error();
    return error instanceof HttpErrorResponse && error.status === 403;
  });

  /** Equipment id → its checklist, for as long as the page is open. */
  private readonly checklists = new Map<string, QcChecklist>();

  protected headingId(item: AppQcEquipment): string {
    return `qc-inspection-${item.id}`;
  }

  /** One dialog at a time: the scan closes with the equipment, the recording opens in its place. */
  protected startScan(): void {
    const returnFocusTo = this.scanButton()?.nativeElement;
    this.dialog
      .open<QcScanDialog, unknown, AppQcEquipment>(QcScanDialog, {
        restoreFocus: returnFocusTo ?? true,
      })
      .afterClosed()
      .subscribe((equipment) => {
        if (equipment === undefined) {
          return;
        }
        this.dialog
          .open<QcRecordingDialog, QcRecordingDialogData, boolean>(QcRecordingDialog, {
            data: { equipment, checklist: this.checklistOf(equipment.id) },
            restoreFocus: returnFocusTo ?? true,
            // Every way out goes through the dialog, which closes with whether anything was sent.
            disableClose: true,
          })
          .afterClosed()
          .subscribe((sent) => {
            if (sent) {
              this.inspectionsResource.reload();
            }
          });
      });
  }

  private checklistOf(equipmentId: string): QcChecklist {
    let checklist = this.checklists.get(equipmentId);
    if (checklist === undefined) {
      checklist = new QcChecklist();
      this.checklists.set(equipmentId, checklist);
    }
    return checklist;
  }
}
