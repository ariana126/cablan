import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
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
import { MatIcon } from '@angular/material/icon';
import { ActivatedRoute, Router } from '@angular/router';

import { formatJalaliCalendarDate } from '../../core/date/calendar-date';
import { AppDailyPmTask, PmScheduleGateway } from '../../core/maintenance/pm-schedule-gateway';
import {
  groupBySpecialty,
  MECHANICAL_FIRST,
  SpecialtyGroup,
} from '../../core/maintenance/specialty-groups';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { PageHeader } from '../../ui/page-header/page-header';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';
import { PmStatusBadge } from '../../ui/pm-status-badge/pm-status-badge';
import { SpecialtyGroup as SpecialtyGroupSection } from '../../ui/specialty-group/specialty-group';
import { Icon } from '../../ui/icon/icon';
import { PmChecklist } from './pm-checklist';
import { PmRecordingDialog, PmRecordingDialogData } from './pm-recording-dialog';
import { NOTHING_DUE, PmScanDialog, PmScannedEquipment } from './pm-scan-dialog';

const DISPLAYED_COLUMNS = ['activity', 'dueDate', 'status', 'daysOverdue'];

/** One equipment's share of today's work, split by specialty. */
interface EquipmentTasks {
  readonly equipmentId: string;
  readonly equipmentName: string;
  /** Everything due on it today, overdue included. */
  readonly dueCount: number;
  readonly overdueCount: number;
  readonly groups: readonly SpecialtyGroup<AppDailyPmTask>[];
}

/**
 * By equipment, then by specialty — mechanical first — with the API's order kept inside. Equipment
 * with overdue work comes first (issue #158); each part keeps the order in which the API first names
 * its equipment. The counts are the API's own rows counted, no rule of the browser's.
 */
const byEquipment = (tasks: readonly AppDailyPmTask[]): EquipmentTasks[] => {
  const equipmentIds = [...new Set(tasks.map((task) => task.equipmentId))];
  const equipment = equipmentIds.map((equipmentId) => {
    const own = tasks.filter((task) => task.equipmentId === equipmentId);
    return {
      equipmentId,
      equipmentName: own[0].equipmentName,
      dueCount: own.length,
      overdueCount: own.filter((task) => task.status === 'overdue').length,
      groups: groupBySpecialty(own, (task) => task.activitySpecialty, MECHANICAL_FIRST),
    };
  });
  return [
    ...equipment.filter((each) => each.overdueCount > 0),
    ...equipment.filter((each) => each.overdueCount === 0),
  ];
};

/**
 * `/pm-schedule/daily` — «برنامه روزانه PM» under «نگهداری پیشگیرانه (PM)». Today's work:
 * everything due today (سررسیده) or past its due date and not yet done (عقب افتاده). "Today" is the
 * API's — the Tehran date of its clock — so the list is never filtered here.
 *
 * **The list is view-only** (issue #161): PM work is recorded only after scanning the equipment's QR
 * sticker, the proof the person stood at the machine. «اسکن QR تجهیز» opens the camera
 * (`PmScanDialog`); a code it recognises opens that equipment's recording dialog
 * (`PmRecordingDialog`: its due and overdue rows as a checklist) in its place, and when that closes
 * having sent something the list is read again; an equipment with nothing due opens no recording
 * dialog, and the page says «برای این تجهیز کار سررسیده یا عقب افتاده ای نیست» under its header
 * until the next scan. `?scan=true` (the PM inspector's home shortcut)
 * starts that scan on arrival. Each equipment's `PmChecklist` is held here, not by the dialog, so a
 * submission whose answer never came is resumed under the same id when the same equipment is
 * scanned again.
 *
 * **On a phone the scan button stays in reach**: the page column is a `.pinned-actions` column and
 * the button sits in its `.pinned-actions__bar`, so below 40rem of column the bar leaves the header
 * and is pinned to the bottom of the screen (`styles/_pinned-actions.scss`). It is still the one
 * button, in the header's DOM, which is what the scan dialogs hand focus back to.
 *
 * The list is grouped (issue #108): one panel per equipment, and inside it one table per specialty
 * («مکانیک», «برق», «تخصص تعیین نشده» — issue #112 put mechanical first). The API's order holds
 * inside each.
 *
 * Issue #158 made the equipment a closed list, read at a glance: a `mat-accordion multi` whose
 * headers give the equipment's name, «N فعالیت برای انجام» and «M عقب افتاده» — that number always
 * written, a pill with an alert glyph only when above zero. The two counts are one
 * `.equipment-tasks__sums` group pinned to the end edge, a fixed gap before Material's expand arrow,
 * so every row's counts and arrow line up whatever the name's length; under a long name (a phone)
 * they drop to a line of their own, still at that edge. Below 40rem of the page column (the
 * `pinned-actions` container) every equipment header is two lines, the name over the end-aligned
 * counts, and the name is never truncated (issue #164). Equipment with overdue work comes first.
 * A click opens an equipment's tables (drawn on its first opening), another closes them, and several
 * may be open at once. Which are open is kept here, by equipment id, rather than only in the
 * panels: a failed re-read replaces the list with an error, and after «تلاش دوباره» the same
 * equipment opens again. After a recording its equipment therefore stays open — also when it moves
 * down for having nothing overdue left — and leaves the list once it has no work.
 *
 * The panel names the equipment, so its rows don't: a row is the activity, its due date, status and
 * delay. An overdue row is marked by more than its status pill: an error-coloured start edge and an
 * alert glyph beside its days overdue.
 *
 * The sheet's progress bar shows until the list is in; an empty day then says so in a paragraph
 * instead of drawing any table. Together they are how a reader — or an automated browser — tells
 * "nothing is due" from "not loaded yet".
 */
@Component({
  selector: 'app-daily-pm-schedule-page',
  imports: [
    DataSheet,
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
    PersianNumberPipe,
    PmStatusBadge,
    SpecialtyGroupSection,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack pinned-actions">
      <div>
        <app-page-header
          heading="برنامه روزانه PM"
          description="کارهای تعمیرات پیشگیرانه‌ای که امروز سررسیده یا از موعدشان گذشته است. برای ثبت انجام، QR تجهیز را اسکن کنید."
        >
          <!-- In the header on a wide column; pinned to the bottom of the screen on a phone. -->
          <div ngProjectAs="[pageHeaderActions]" class="pinned-actions__bar">
            <button #scanButton matButton="filled" type="button" (click)="startScan()">
              <mat-icon appIcon="qr-code" />
              اسکن QR تجهیز
            </button>
          </div>
        </app-page-header>

        <!-- What the last scan found when it opened nothing; a live region, so it is heard. Always
           rendered, and inside the header's block so that, empty, it takes no gap of the column. -->
        <p class="scan-note" role="status">{{ scanNote() }}</p>
      </div>

      <app-data-sheet
        heading="کارهای امروز"
        [count]="tasksResource.isLoading() || tasksResource.error() ? null : tasks().length"
        [loading]="tasksResource.isLoading()"
        loadingLabel="در حال بارگذاری برنامهٔ امروز"
      >
        @if (tasksResource.status() === 'loading') {
          <!-- First load: the sheet's progress bar says it. A re-read after a recording keeps the
               rows on screen under the same bar. -->
        } @else if (forbidden()) {
          <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
        } @else if (tasksResource.error()) {
          <app-error-banner
            message="برنامهٔ امروز بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="tasksResource.reload()"
          />
        } @else if (tasks().length === 0) {
          <p class="no-data">امروز کار سررسیده یا عقب افتاده‌ای نیست.</p>
        } @else {
          <mat-accordion class="equipment-list" multi>
            @for (equipment of equipmentTasks(); track equipment.equipmentId) {
              <mat-expansion-panel
                [expanded]="openEquipment().has(equipment.equipmentId)"
                (opened)="setOpen(equipment.equipmentId, true)"
                (closed)="setOpen(equipment.equipmentId, false)"
              >
                <mat-expansion-panel-header>
                  <span class="equipment-tasks__head">
                    <span class="equipment-tasks__title">{{ equipment.equipmentName }}</span
                    >&ngsp;<span class="equipment-tasks__sums"
                      ><span class="equipment-tasks__count"
                        >{{ equipment.dueCount | persianNumber }} فعالیت برای انجام</span
                      >&ngsp;<span
                        class="equipment-tasks__overdue"
                        [class.equipment-tasks__overdue--any]="equipment.overdueCount > 0"
                      >
                        @if (equipment.overdueCount > 0) {
                          <mat-icon class="equipment-tasks__overdue-icon" appIcon="alert" />
                        }
                        {{ equipment.overdueCount | persianNumber }} عقب افتاده</span
                      ></span
                    >
                  </span>
                </mat-expansion-panel-header>

                <ng-template matExpansionPanelContent>
                  @for (group of equipment.groups; track group.specialty) {
                    <app-specialty-group [specialty]="group.specialty">
                      <table mat-table [dataSource]="group.items">
                        <ng-container matColumnDef="activity">
                          <th mat-header-cell *matHeaderCellDef>فعالیت</th>
                          <td mat-cell *matCellDef="let task" class="task-activity">
                            {{ task.activityName }}
                          </td>
                        </ng-container>

                        <ng-container matColumnDef="dueDate">
                          <th mat-header-cell *matHeaderCellDef>
                            <span class="cell-end">موعد</span>
                          </th>
                          <td mat-cell *matCellDef="let task">
                            <span class="cell-end">{{ jalaliDate(task.dueDate) }}</span>
                          </td>
                        </ng-container>

                        <ng-container matColumnDef="status">
                          <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                          <td mat-cell *matCellDef="let task">
                            <app-pm-status-badge [status]="task.status" />
                          </td>
                        </ng-container>

                        <ng-container matColumnDef="daysOverdue">
                          <th mat-header-cell *matHeaderCellDef>
                            <span class="cell-end">روزهای تاخیر</span>
                          </th>
                          <td mat-cell *matCellDef="let task">
                            <span class="cell-end">
                              @if (task.status === 'overdue') {
                                <mat-icon class="task-delay-icon" appIcon="alert" />
                              }
                              {{ task.daysOverdue | persianNumber }}
                            </span>
                          </td>
                        </ng-container>

                        <tr mat-header-row *matHeaderRowDef="displayedColumns"></tr>
                        <tr
                          mat-row
                          *matRowDef="let row; columns: displayedColumns"
                          [class.task-row--overdue]="row.status === 'overdue'"
                        ></tr>
                      </table>
                    </app-specialty-group>
                  }
                </ng-template>
              </mat-expansion-panel>
            }
          </mat-accordion>
        }
      </app-data-sheet>
    </div>
  `,
  styleUrl: './pm-schedule-page.scss',
})
export class DailyPmSchedulePage {
  private readonly gateway = inject(PmScheduleGateway);
  private readonly dialog = inject(MatDialog);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly scanButton = viewChild('scanButton', { read: ElementRef<HTMLButtonElement> });

  /**
   * `?scan=true` — how the PM inspector's home shortcut «اسکن QR تجهیز» starts a scan. The page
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

  protected readonly displayedColumns = DISPLAYED_COLUMNS;

  protected readonly tasksResource = rxResource({
    stream: () => this.gateway.daily(),
    defaultValue: [] as AppDailyPmTask[],
  });

  protected readonly tasks = computed<AppDailyPmTask[]>(() =>
    this.tasksResource.hasValue() ? this.tasksResource.value() : [],
  );

  protected readonly equipmentTasks = computed(() => byEquipment(this.tasks()));

  /** The ids of the equipment whose activities are showing — kept here, so a re-read keeps them. */
  protected readonly openEquipment = signal<ReadonlySet<string>>(new Set());

  protected readonly forbidden = computed(() => {
    const error = this.tasksResource.error();
    return error instanceof HttpErrorResponse && error.status === 403;
  });

  protected readonly jalaliDate = formatJalaliCalendarDate;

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

  /** Set when a scan found nothing due on its equipment; cleared by the next scan. */
  protected readonly scanNote = signal('');

  /** Equipment id → its checklist, for as long as the page is open. */
  private readonly checklists = new Map<string, PmChecklist>();

  /** One dialog at a time: the scan closes with the equipment, the recording opens in its place. */
  protected startScan(): void {
    const returnFocusTo = this.scanButton()?.nativeElement;
    this.scanNote.set('');
    this.dialog
      .open<PmScanDialog, unknown, PmScannedEquipment>(PmScanDialog, {
        restoreFocus: returnFocusTo ?? true,
      })
      .afterClosed()
      .subscribe((scanned) => {
        if (scanned === undefined) {
          return;
        }
        if (scanned.tasks.length === 0) {
          this.scanNote.set(NOTHING_DUE);
          return;
        }
        this.dialog
          .open<PmRecordingDialog, PmRecordingDialogData, boolean>(PmRecordingDialog, {
            data: {
              equipment: { id: scanned.id, name: scanned.name },
              tasks: scanned.tasks,
              checklist: this.checklistOf(scanned.id),
            },
            restoreFocus: returnFocusTo ?? true,
            // Every way out goes through the dialog, which closes with whether anything was sent.
            disableClose: true,
          })
          .afterClosed()
          .subscribe((sent) => {
            if (sent) {
              // The open equipment stay open (`openEquipment`), one with no work left leaves.
              this.tasksResource.reload();
            }
          });
      });
  }

  private checklistOf(equipmentId: string): PmChecklist {
    let checklist = this.checklists.get(equipmentId);
    if (checklist === undefined) {
      checklist = new PmChecklist();
      this.checklists.set(equipmentId, checklist);
    }
    return checklist;
  }
}
