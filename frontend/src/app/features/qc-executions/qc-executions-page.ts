import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toObservable } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatButtonToggle, MatButtonToggleGroup } from '@angular/material/button-toggle';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatInput } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { MatOption, MatSelect } from '@angular/material/select';
import { MatTab, MatTabGroup } from '@angular/material/tabs';
import { debounceTime, distinctUntilChanged, map } from 'rxjs';

import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canDeleteQcRecords } from '../../core/identity/permissions';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import {
  AppQcDashboard,
  AppQcDashboardQuery,
  AppQcDashboardVisit,
  AppQcExecutionFilterOptions,
  QcExecutionsGateway,
} from '../../core/qc/qc-executions-gateway';
import { ShiftSchedulingGateway } from '../../core/shift-scheduling/shift-scheduling-gateway';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { FilterButton } from '../../ui/filter-button/filter-button';
import { Icon, IconName } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { StatTile } from '../../ui/stat-tile/stat-tile';
import {
  AppTimeFilter,
  TIME_FILTER_FIELD,
  timeFilterChipLabel,
  timeFilterCount,
} from '../../ui/time-filter-dialog/time-filter';
import { pickTimeFilter } from '../../ui/time-filter-dialog/time-filter-dialog';
import { appliedRangeLabel } from './qc-dashboard-range';
import { QcEquipmentSheet } from './qc-equipment-sheet';
import { QcExecutionHistory } from './qc-execution-history';
import { QcInspectorsSheet } from './qc-inspectors-sheet';
import { QcIssuesSheet } from './qc-issues-sheet';
import { dashboardRangeOf } from './qc-time-criteria';
import { QcVisitDetailsDialog, QcVisitDetailsDialogData } from './qc-visit-details-dialog';
import { QcVisitDistributionChart } from './qc-visit-distribution-chart';
import { QcVisitsSheet } from './qc-visits-sheet';

/** How long typing in «شماره ردیابی» pauses before the dashboard is asked for again. */
const TYPING_PAUSE_MS = 400;

const NO_OPTIONS: AppQcExecutionFilterOptions = { equipment: [], activities: [], performers: [] };

interface SummaryTile {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly icon: IconName;
}

/** An answer and the choice it is of; `undefined` where the server chose the time. */
interface ShownDashboard {
  readonly answer: AppQcDashboard;
  readonly chosenTime: AppTimeFilter | undefined;
}

/** The time the server chose, as the dialog and the line under the filters take it; `undefined` for the
 * last 24 hours. */
const answeredTimeFilter = ({ preset, shifts }: AppQcDashboard): AppTimeFilter | undefined =>
  shifts === null ? undefined : { kind: 'shifts', shifts, preset: preset ?? undefined };

const tilesOf = ({ summary }: AppQcDashboard): readonly SummaryTile[] => [
  {
    label: 'تجهیزات دارای ثبت بازرسی',
    value: formatPersianNumber(summary.equipmentWithVisitsCount),
    note: 'تجهیز یکتا',
    icon: 'cog',
  },
  {
    label: 'مراجعات ثبت‌شده',
    value: formatPersianNumber(summary.visitCount),
    note: 'ثبت گروهی بازرسی',
    icon: 'clipboard',
  },
  {
    label: 'فعالیت‌های QC ثبت‌شده',
    value: formatPersianNumber(summary.activityCount),
    note: 'فعالیت مستقل',
    icon: 'list-check',
  },
  {
    label: 'بازرسین دارای فعالیت',
    value: formatPersianNumber(summary.inspectorCount),
    note: 'فرد یکتا',
    icon: 'users',
  },
];

/**
 * `/qc-executions` — «پایش بازرسی حین تولید» under «کنترل کیفیت حین تولید» (issue #145, which
 * replaced issue #119's «سوابق فعالیت‌های QC»): for the QC managers, how often each equipment was
 * inspected, by whom and with what, over any range — without reading the records one by one.
 *
 * One request (`POST /qc-executions/dashboard`) per choice of filters answers every figure, table and
 * chart: «بازه زمانی» (the shared `TimeFilterDialog`), «تجهیز», «بازرس», «فعالیت QC» and «شماره ردیابی»
 * (asked once typing pauses). The page opens without a time, so that the server chooses it. A line
 * states what the answer covers, and a notice whether its shifts are apart. Then four summary
 * figures, and four tabs: «پایش تجهیزات» (default), «پایش بازرسین» with the visit-time
 * distribution, «آخرین بازدیدها و سوابق» — the visits, and issue #119's per-record history
 * (its own filters, details and the System Admin's delete), after a delete in which the dashboard is
 * read again — and «ایرادهای گزارش‌شده», the records marked «ایراد داشت».
 */
@Component({
  selector: 'app-qc-executions-page',
  imports: [
    ErrorBanner,
    FilterButton,
    Icon,
    MatButton,
    MatButtonToggle,
    MatButtonToggleGroup,
    MatFormField,
    MatIcon,
    MatInput,
    MatLabel,
    MatOption,
    MatProgressBar,
    MatSelect,
    MatTab,
    MatTabGroup,
    PageHeader,
    QcEquipmentSheet,
    QcExecutionHistory,
    QcInspectorsSheet,
    QcIssuesSheet,
    QcVisitDistributionChart,
    QcVisitsSheet,
    StatTile,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './qc-executions-page.html',
  styleUrl: './qc-executions-page.scss',
})
export class QcExecutionsPage {
  private readonly gateway = inject(QcExecutionsGateway);
  private readonly currentUser = inject(CurrentUserStore);
  private readonly shiftCalendar = inject(ShiftSchedulingGateway);
  private readonly dialog = inject(MatDialog);

  protected readonly timeFilterField = TIME_FILTER_FIELD;
  protected readonly canDelete = computed(() => canDeleteQcRecords(this.currentUser.role()));

  private readonly optionsResource = rxResource({
    stream: () => this.gateway.filterOptions(),
    defaultValue: NO_OPTIONS,
  });
  protected readonly options = computed(() =>
    this.optionsResource.hasValue() ? this.optionsResource.value() : NO_OPTIONS,
  );

  /**
   * The visitor's own choice. Without one the page asks for no time at all, not for «روز قبلی» by name:
   * only then does the server fall back to the last 24 hours where there is no shift program.
   */
  private readonly chosenTime = signal<AppTimeFilter | undefined>(undefined);

  /** `''` is «همه». */
  protected readonly equipmentId = signal('');
  protected readonly performedById = signal('');
  protected readonly activityId = signal('');
  /** As typed; the request follows once typing pauses. */
  protected readonly trackingInput = signal('');
  private readonly trackingNumber = signal('');

  private readonly otherFilters = computed<Omit<AppQcDashboardQuery, 'range'>>(() => ({
    equipmentId: this.equipmentId(),
    activityId: this.activityId(),
    performedById: this.performedById(),
    trackingNumber: this.trackingNumber(),
  }));

  /** Each answer travels with the time it is of, never the one now asked for. */
  protected readonly dashboardResource = rxResource({
    params: () => ({ filters: this.otherFilters(), chosenTime: this.chosenTime() }),
    stream: ({ params: { filters, chosenTime } }) =>
      this.gateway
        .dashboard({ ...filters, range: dashboardRangeOf(chosenTime) })
        .pipe(map((answer): ShownDashboard => ({ answer, chosenTime }))),
  });

  /**
   * The last answer, kept on screen (under the progress bar) while the next one loads, and under the
   * banner when asking again failed.
   */
  private readonly shown = linkedSignal<ShownDashboard | undefined, ShownDashboard | null>({
    source: () => (this.dashboardResource.hasValue() ? this.dashboardResource.value() : undefined),
    computation: (value, previous) => value ?? previous?.value ?? null,
  });
  protected readonly dashboard = computed(() => this.shown()?.answer ?? null);
  /**
   * What the dialog opens on and its button counts: the visitor's choice, or the server's. A cleared
   * choice is neither, though its answer stays on screen until the next one.
   */
  private readonly timeFilter = computed(() => {
    const chosenTime = this.chosenTime();
    const shown = this.shown();
    return chosenTime === undefined && shown !== null && shown.chosenTime === undefined
      ? answeredTimeFilter(shown.answer)
      : chosenTime;
  });
  protected readonly timeFilterCount = computed(() => timeFilterCount(this.timeFilter()));

  protected readonly forbidden = computed(() => {
    const error = this.dashboardResource.error();
    return error instanceof HttpErrorResponse && error.status === 403;
  });

  protected readonly tiles = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? [] : tilesOf(dashboard);
  });

  protected readonly appliedRange = computed(() => {
    const shown = this.shown();
    if (shown === null) {
      return '';
    }
    const { answer, chosenTime } = shown;
    const timeFilter = chosenTime ?? answeredTimeFilter(answer);
    return timeFilter === undefined
      ? appliedRangeLabel(answer.from, answer.to)
      : timeFilterChipLabel(timeFilter);
  });

  /** The third tab's two views: the visits, or the independent per-record history. */
  protected readonly historyView = signal<'visits' | 'records'>('visits');

  constructor() {
    toObservable(this.trackingInput)
      .pipe(
        debounceTime(TYPING_PAUSE_MS),
        map((value) => value.trim()),
        distinctUntilChanged(),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe((value) => this.trackingNumber.set(value));
  }

  protected equipmentLabel(option: { name: string; retired: boolean }): string {
    return option.retired ? `${option.name} (کنار گذاشته شده)` : option.name;
  }

  protected openTimeFilterDialog(): void {
    pickTimeFilter(this.dialog, this.shiftCalendar, {
      current: this.timeFilter(),
      bothBounds: true,
    }).subscribe((filter) => this.chosenTime.set(filter));
  }

  protected clearFilters(): void {
    this.chosenTime.set(undefined);
    this.equipmentId.set('');
    this.performedById.set('');
    this.activityId.set('');
    this.trackingInput.set('');
    this.trackingNumber.set('');
  }

  protected openVisit(visit: AppQcDashboardVisit): void {
    this.dialog.open<QcVisitDetailsDialog, QcVisitDetailsDialogData>(QcVisitDetailsDialog, {
      data: { visit },
    });
  }
}
