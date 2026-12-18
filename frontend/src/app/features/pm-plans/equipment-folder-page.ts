import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatAnchor } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatTab, MatTabGroup } from '@angular/material/tabs';
import { RouterLink } from '@angular/router';

import { formatJalaliCalendarDate, toIsoCalendarDate } from '../../core/date/calendar-date';
import { tehranToday } from '../../core/date/tehran-today';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canDeleteMaintenanceRecords } from '../../core/identity/permissions';
import { AppEquipmentDetail, EquipmentGateway } from '../../core/maintenance/equipment-gateway';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { EquipmentStatus } from '../../ui/equipment-status/equipment-status';
import { StatTile } from '../../ui/stat-tile/stat-tile';
import { folderSummary } from './folder-summary';
import { PmHistorySection } from './pm-history-section';
import { PmInactiveItemsSection } from './pm-inactive-items-section';
import { PmPlanSection } from './pm-plan-section';

/** The page's heading until the equipment's own name is known (and when it never will be). */
const UNNAMED_FOLDER = 'پرونده فنی تجهیز';

/**
 * `/pm-plans/:equipmentId` — one equipment's technical folder (issue #92), the digital binder a
 * factory keeps per machine. Its header names the equipment (the page's `<h1>`), says whether it is
 * «فعال» or «کنار گذاشته شده», and leads back with «بازگشت به پرونده‌ها».
 *
 * Under the header (issue #112) a summary of three tiles — «فعالیت‌های فعال PM», «عقب افتاده» and
 * «نزدیک‌ترین موعد PM» — counted from the equipment already read (`folderSummary`), no request of
 * its own.
 *
 * Under the summary the folder's sections, one tab each (issue #157), each its own component and its
 * own region: «سابقه PM» first — every folder opens on it, also when the route names another
 * equipment — then «برنامه PM» and «فعالیت‌های غیرفعال» (the plan rows deactivated for good, issue
 * #91). A later section (failures, repairs, parts, documents) is one more tab. The tabs' content is
 * ordinary, never `matTabContent`: Material then only detaches a closed tab's elements, so its
 * section stays alive — the history keeps its filters and page, and can still be re-read through
 * `viewChild` while the plan's tab is open. Lazy content would destroy both. The open tab is the
 * page's, so a failed re-read and its retry come back to it.
 *
 * Everything is keyed on the route's `equipmentId`: moving to another folder drops the one before
 * at once — its sections unmount until the new equipment is in — so two folders never mix. The
 * sections render only once the equipment is read, so an unknown id shows one «این پرونده پیدا
 * نشد.» banner (the way back stays in the header), not a failed request per section.
 */
@Component({
  selector: 'app-equipment-folder-page',
  imports: [
    EquipmentStatus,
    ErrorBanner,
    Icon,
    MatAnchor,
    MatIcon,
    MatProgressBar,
    MatTab,
    MatTabGroup,
    PmHistorySection,
    PmInactiveItemsSection,
    PmPlanSection,
    RouterLink,
    StatTile,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <header class="folder-cover">
        <a matButton class="folder-cover__back" routerLink="/pm-plans">
          <mat-icon appIcon="back" />
          بازگشت به پرونده‌ها
        </a>
        <div class="folder-cover__identity">
          <span
            class="folder-cover__tile"
            [class.folder-cover__tile--muted]="equipment()?.retired !== false"
          >
            <mat-icon appIcon="folder" />
          </span>
          <div class="folder-cover__text stack stack--hair">
            @if (equipment()) {
              <p class="folder-cover__kicker">پرونده فنی تجهیز</p>
            }
            <h1 class="folder-cover__title" tabindex="-1">{{ heading() }}</h1>
          </div>
          @if (equipment(); as current) {
            <app-equipment-status [retired]="current.retired" />
          }
        </div>
      </header>

      @if (equipmentResource.isLoading() && !equipment()) {
        <mat-progress-bar mode="indeterminate" aria-label="در حال بارگذاری پرونده تجهیز" />
      } @else if (equipmentResource.error(); as error) {
        @switch (failure(error)) {
          @case ('not-found') {
            <app-error-banner
              message="این پرونده پیدا نشد."
              detail="تجهیزی با این نشانی ثبت نشده است. از «بازگشت به پرونده‌ها» پروندهٔ دیگری را باز کنید."
            />
          }
          @case ('forbidden') {
            <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
          }
          @default {
            <app-error-banner
              message="پرونده تجهیز بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="equipmentResource.reload()"
            />
          }
        }
      } @else if (equipment(); as current) {
        @if (summary(); as facts) {
          <div class="folder-summary" role="group" aria-label="خلاصه پرونده">
            <app-stat-tile label="فعالیت‌های فعال PM" [value]="facts.activeItems">
              <mat-icon tileIcon class="icon--small" appIcon="checklist" />
            </app-stat-tile>
            <app-stat-tile
              label="عقب افتاده"
              [value]="facts.overdue"
              note="موعد گذشته و انجام نشده"
              [class.folder-summary__tile--alert]="facts.hasOverdue"
            >
              <mat-icon tileIcon class="icon--small" appIcon="alert" />
            </app-stat-tile>
            <app-stat-tile
              label="نزدیک‌ترین موعد PM"
              [value]="facts.nearest"
              [note]="facts.nearestNote"
            >
              <mat-icon tileIcon class="icon--small" appIcon="calendar" />
            </app-stat-tile>
          </div>
        }
        <mat-tab-group
          class="tabs"
          mat-stretch-tabs="false"
          animationDuration="0ms"
          [selectedIndex]="tab()"
          (selectedIndexChange)="tab.set($event)"
        >
          <mat-tab label="سابقه PM">
            <div class="tab">
              <app-pm-history-section
                [equipmentId]="current.id"
                [equipmentName]="current.name"
                [canDelete]="canDelete()"
                (changed)="equipmentResource.reload()"
              />
            </div>
          </mat-tab>
          <mat-tab label="برنامه PM">
            <div class="tab">
              <app-pm-plan-section
                [equipment]="current"
                [loading]="equipmentResource.isLoading()"
                [canDelete]="canDelete()"
                (changed)="equipmentResource.reload()"
                (executionsDeleted)="onExecutionsDeleted()"
              />
            </div>
          </mat-tab>
          <mat-tab label="فعالیت‌های غیرفعال">
            <div class="tab">
              <app-pm-inactive-items-section
                [equipment]="current"
                [loading]="equipmentResource.isLoading()"
                [canDelete]="canDelete()"
                (changed)="onExecutionsDeleted()"
              />
            </div>
          </mat-tab>
        </mat-tab-group>
      }
    </div>
  `,
  styleUrl: './equipment-folder-page.scss',
})
export class EquipmentFolderPage {
  private readonly gateway = inject(EquipmentGateway);
  private readonly currentUser = inject(CurrentUserStore);

  /** The route's `:equipmentId`, bound by `withComponentInputBinding()`. */
  readonly equipmentId = input.required<string>();

  /** Re-read on a plan change (`reloading` keeps the value); reset on another folder. */
  protected readonly equipmentResource = rxResource({
    params: () => this.equipmentId(),
    stream: ({ params: id }) => this.gateway.get(id),
  });

  protected readonly equipment = computed<AppEquipmentDetail | undefined>(() =>
    this.equipmentResource.hasValue() ? this.equipmentResource.value() : undefined,
  );

  /** Issue #110: the System Admin deletes executions and deactivated rows. */
  protected readonly canDelete = computed(() =>
    canDeleteMaintenanceRecords(this.currentUser.role()),
  );

  /** The open tab: «سابقه PM» whenever the route names another equipment. */
  protected readonly tab = linkedSignal({ source: this.equipmentId, computation: () => 0 });

  private readonly history = viewChild(PmHistorySection);

  /** A plan change re-reads the equipment alone — history never moves. A deletion of executions
   * (with or without their row) changes both. An execution deleted from the history itself moves the
   * plan's next due date, so that re-reads the equipment. */
  protected onExecutionsDeleted(): void {
    this.equipmentResource.reload();
    this.history()?.reload();
  }

  protected readonly heading = computed(() => this.equipment()?.name ?? UNNAMED_FOLDER);

  /** The summary tiles' words, from the equipment already read. Today is Tehran's, read now. */
  protected readonly summary = computed(() => {
    const equipment = this.equipment();
    if (equipment === undefined) {
      return undefined;
    }
    const facts = folderSummary(equipment, toIsoCalendarDate(tehranToday()));
    const nearestNote = equipment.retired ? 'PM متوقف است' : 'بدون برنامهٔ فعال';
    return {
      activeItems: formatPersianNumber(facts.activeItemCount),
      overdue: formatPersianNumber(facts.overdueCount),
      hasOverdue: facts.overdueCount > 0,
      nearest: facts.nearestDueDate === null ? '—' : formatJalaliCalendarDate(facts.nearestDueDate),
      nearestNote: facts.nearestDueDate === null ? nearestNote : undefined,
    };
  });

  protected failure(error: unknown): 'not-found' | 'forbidden' | 'other' {
    if (error instanceof HttpErrorResponse) {
      // A malformed id is refused as a bad request; to a visitor it is the same missing folder.
      if (error.status === 404 || error.status === 400) {
        return 'not-found';
      }
      if (error.status === 403) {
        return 'forbidden';
      }
    }
    return 'other';
  }
}
