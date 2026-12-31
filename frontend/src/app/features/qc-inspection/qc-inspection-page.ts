import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import {
  MatAccordion,
  MatExpansionPanel,
  MatExpansionPanelContent,
  MatExpansionPanelHeader,
} from '@angular/material/expansion';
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
import { qcLastVisit, qcTimeAgo } from '../../core/qc/qc-time';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { QcChecklist } from './qc-checklist';
import { QcRecordingDialog, QcRecordingDialogData } from './qc-recording-dialog';
import { QcScanDialog } from './qc-scan-dialog';

const COLUMNS = ['activity', 'lastPerformedAt'];

/** How often the relative times move on: a minute is the finest unit they show. */
const TICK_MS = 60_000;

/**
 * `/qc-inspection` — «بازرسی حین تولید» under «کنترل کیفیت حین تولید» (issue #119), the QC
 * inspector's page (Management, the Factory Manager and the System Admin too). «اسکن QR تجهیز»
 * opens the camera (`QcScanDialog`); a code it recognises opens that equipment's recording dialog
 * (`QcRecordingDialog`, its checklist of issue #132) in its place, and when that closes having sent
 * something the list below is read again. `?scan=true` (the home page's «اسکن QR تجهیز» shortcut,
 * issue #130) starts that scan on arrival.
 *
 * Below, every in-service equipment with QC activities assigned (`GET /qc-inspections`, by name),
 * as a closed list the inspector plans the next inspections from: a `mat-accordion multi` of one
 * panel per equipment, whose header (a button with `aria-expanded`) gives `.qc-equipment__title` —
 * exactly the name — and `.qc-equipment__last-visit`: a clock glyph and the time since the
 * equipment's last visit, the latest `lastPerformedAt` of its activities («۲ ساعت پیش», or «بدون
 * بازدید» when none was ever recorded; `qcLastVisit`). Nothing is open at first; a click opens an
 * equipment's table «فعالیت» | «آخرین انجام» (drawn on its first opening), its last executions
 * worded the same relative way («بدون سابقه» when never recorded; `qcTimeAgo`), another closes it,
 * and several may be open at once. There is no `<section>` or `h3` per equipment any more — the
 * panel names it. The header stays one line: the name takes the free space and wraps when very
 * long, the time never does and stays at the end edge before the arrow.
 *
 * Which equipment are open is kept here, by id, rather than only in the panels: a failed re-read
 * replaces the list with an error, and after «تلاش دوباره» the same equipment open again; after a
 * recording its equipment stays open and its times move. Nothing is remembered after leaving the
 * page. The relative times are worded against `now`, which moves on every minute while the page is
 * open, so they never go stale.
 *
 * The sheet's progress bar is the "loading" signal. Recording starts from a scan only: the code on
 * the machine is the proof the inspector stood at it — the list has no checkbox and no «ثبت انجام».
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
    MatAccordion,
    MatButton,
    MatCell,
    MatCellDef,
    MatColumnDef,
    MatExpansionPanel,
    MatExpansionPanelContent,
    MatExpansionPanelHeader,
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
            description="فعالیت‌های QC در «کنترل کیفیت حین تولید › پرونده QC تجهیزات» به تجهیزات تخصیص داده می‌شوند."
          />
        } @else {
          <mat-accordion class="qc-equipment-list" multi>
            @for (item of equipment(); track item.id) {
              <mat-expansion-panel
                [expanded]="openEquipment().has(item.id)"
                (opened)="setOpen(item.id, true)"
                (closed)="setOpen(item.id, false)"
              >
                <mat-expansion-panel-header>
                  <span class="qc-equipment__head">
                    <span class="qc-equipment__title">{{ item.name }}</span
                    >&ngsp;<span class="qc-equipment__last-visit"
                      ><mat-icon class="qc-equipment__clock" appIcon="clock" />{{
                        lastVisit(item)
                      }}</span
                    >
                  </span>
                </mat-expansion-panel-header>

                <ng-template matExpansionPanelContent>
                  <table mat-table [dataSource]="item.activities">
                    <ng-container matColumnDef="activity">
                      <th mat-header-cell *matHeaderCellDef>فعالیت</th>
                      <td mat-cell *matCellDef="let activity" class="qc-equipment__activity">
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
                          [class.qc-equipment__none]="activity.lastPerformedAt === null"
                          >{{ timeAgo(activity.lastPerformedAt) }}</span
                        >
                      </td>
                    </ng-container>
                    <tr mat-header-row *matHeaderRowDef="columns"></tr>
                    <tr mat-row *matRowDef="let row; columns: columns"></tr>
                  </table>
                </ng-template>
              </mat-expansion-panel>
            }
          </mat-accordion>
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
    const tick = setInterval(() => this.now.set(Date.now()), TICK_MS);
    inject(DestroyRef).onDestroy(() => clearInterval(tick));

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

  /** The instant the relative times are worded against, moved on every minute. */
  protected readonly now = signal(Date.now());

  /** The ids of the equipment whose activities are showing — kept here, so a re-read keeps them. */
  protected readonly openEquipment = signal<ReadonlySet<string>>(new Set());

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

  /** The time since the equipment's last visit, or «بدون بازدید». */
  protected lastVisit(item: AppQcEquipment): string {
    return qcLastVisit(
      item.activities.map((activity) => activity.lastPerformedAt),
      this.now(),
    );
  }

  /** The time since an activity's last execution, or «بدون سابقه». */
  protected timeAgo(lastPerformedAt: string | null): string {
    return qcTimeAgo(lastPerformedAt, this.now());
  }

  protected setOpen(equipmentId: string, open: boolean): void {
    if (this.openEquipment().has(equipmentId) === open) {
      return;
    }
    const next = new Set(this.openEquipment());
    if (open) {
      next.add(equipmentId);
    } else {
      next.delete(equipmentId);
    }
    this.openEquipment.set(next);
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
              // The open equipment stay open (`openEquipment`), their times moved on.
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
