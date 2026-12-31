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
import { form, submit } from '@angular/forms/signals';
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

import { tehranWallClock } from '../../core/date/tehran-wall-clock';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canDeleteQcRecords } from '../../core/identity/permissions';
import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import {
  AppQcDashboard,
  AppQcDashboardPeriod,
  AppQcDashboardQuery,
  AppQcDashboardRange,
  AppQcDashboardVisit,
  AppQcExecutionFilterOptions,
  QcExecutionsGateway,
} from '../../core/qc/qc-executions-gateway';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon, IconName } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PageHeader } from '../../ui/page-header/page-header';
import { StatTile } from '../../ui/stat-tile/stat-tile';
import {
  appliedRangeLabel,
  CustomRangeModel,
  customRangeOf,
  customRangeSchema,
} from './qc-dashboard-range';
import { QcEquipmentSheet } from './qc-equipment-sheet';
import { QcExecutionHistory } from './qc-execution-history';
import { QcInspectorsSheet } from './qc-inspectors-sheet';
import { QcIssuesSheet } from './qc-issues-sheet';
import { QcVisitDetailsDialog, QcVisitDetailsDialogData } from './qc-visit-details-dialog';
import { QcVisitDistributionChart } from './qc-visit-distribution-chart';
import { QcVisitsSheet } from './qc-visits-sheet';

type PeriodChoice = AppQcDashboardPeriod | 'custom';

const PERIODS: readonly { readonly value: PeriodChoice; readonly label: string }[] = [
  { value: '24h', label: '۲۴ ساعت اخیر' },
  { value: '7d', label: '۷ روز اخیر' },
  { value: '30d', label: '۳۰ روز اخیر' },
  { value: 'custom', label: 'بازه دلخواه' },
];

const DEFAULT_RANGE: AppQcDashboardRange = { period: '24h' };

/** How long typing in «شماره ردیابی» pauses before the dashboard is asked for again. */
const TYPING_PAUSE_MS = 400;

const NO_OPTIONS: AppQcExecutionFilterOptions = { equipment: [], activities: [], performers: [] };

const EMPTY_CUSTOM_RANGE: CustomRangeModel = { from: null, to: null };

interface SummaryTile {
  readonly label: string;
  readonly value: string;
  readonly note: string;
  readonly icon: IconName;
}

/** An answer and whether it answers a preset period (so "now" is its end) or a custom range. */
interface ShownDashboard {
  readonly answer: AppQcDashboard;
  readonly rangeIsPreset: boolean;
}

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
 * One request (`GET /qc-executions/dashboard`) per choice of filters answers every figure, table and
 * chart: «بازه زمانی» (a preset, sent as `period` so "now" is the server's, or «بازه دلخواه»'s Jalali
 * dates and Tehran times, applied with «اعمال بازه»), «تجهیز», «بازرس», «فعالیت QC» and «شماره
 * ردیابی» (asked once typing pauses). A line states the range the answer covers. Then four summary
 * figures, and four tabs: «پایش تجهیزات» (default), «پایش بازرسین» with the visit-time
 * distribution, «آخرین بازدیدها و سوابق» — the visits, and issue #119's per-record history
 * (its own filters, details and the System Admin's delete), after a delete in which the dashboard is
 * read again — and «ایرادهای گزارش‌شده», the records marked «ایراد داشت».
 */
@Component({
  selector: 'app-qc-executions-page',
  imports: [
    ErrorBanner,
    Icon,
    JalaliDatetimeField,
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
  private readonly dialog = inject(MatDialog);

  protected readonly periods = PERIODS;
  protected readonly canDelete = computed(() => canDeleteQcRecords(this.currentUser.role()));

  private readonly optionsResource = rxResource({
    stream: () => this.gateway.filterOptions(),
    defaultValue: NO_OPTIONS,
  });
  protected readonly options = computed(() =>
    this.optionsResource.hasValue() ? this.optionsResource.value() : NO_OPTIONS,
  );

  /** What «بازه زمانی» shows; «بازه دلخواه» changes nothing until it is applied. */
  protected readonly periodChoice = signal<PeriodChoice>('24h');
  /** The range asked for. */
  private readonly range = signal<AppQcDashboardRange>(DEFAULT_RANGE);

  /** `''` is «همه». */
  protected readonly equipmentId = signal('');
  protected readonly performedById = signal('');
  protected readonly activityId = signal('');
  /** As typed; the request follows once typing pauses. */
  protected readonly trackingInput = signal('');
  private readonly trackingNumber = signal('');

  protected readonly customModel = signal<CustomRangeModel>(EMPTY_CUSTOM_RANGE);
  protected readonly customForm = form(this.customModel, customRangeSchema);

  private readonly query = computed<AppQcDashboardQuery>(() => ({
    range: this.range(),
    equipmentId: this.equipmentId(),
    activityId: this.activityId(),
    performedById: this.performedById(),
    trackingNumber: this.trackingNumber(),
  }));

  /** Each answer travels with whether the range it answers was a preset, never the range now asked. */
  protected readonly dashboardResource = rxResource({
    params: () => this.query(),
    stream: ({ params }) =>
      this.gateway
        .dashboard(params)
        .pipe(
          map((answer): ShownDashboard => ({ answer, rangeIsPreset: 'period' in params.range })),
        ),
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
  /** «… پیش» for a preset's answer, «… پیش از پایان بازه» for a custom range's. */
  protected readonly rangeIsPreset = computed(() => this.shown()?.rangeIsPreset ?? true);

  protected readonly forbidden = computed(() => {
    const error = this.dashboardResource.error();
    return error instanceof HttpErrorResponse && error.status === 403;
  });

  protected readonly tiles = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? [] : tilesOf(dashboard);
  });

  protected readonly appliedRange = computed(() => {
    const dashboard = this.dashboard();
    return dashboard === null ? '' : appliedRangeLabel(dashboard.from, dashboard.to);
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

  protected choosePeriod(choice: PeriodChoice): void {
    this.periodChoice.set(choice);
    if (choice !== 'custom') {
      this.range.set({ period: choice });
      return;
    }
    // Opens on the range last applied, on Tehran's clock; nothing is asked until «اعمال بازه».
    const dashboard = this.dashboard();
    this.customModel.set(
      dashboard === null
        ? EMPTY_CUSTOM_RANGE
        : { from: tehranWallClock(dashboard.from), to: tehranWallClock(dashboard.to) },
    );
  }

  protected applyCustomRange(event: Event): Promise<boolean> {
    event.preventDefault();
    return submit(this.customForm, async () => {
      this.range.set(customRangeOf(this.customModel()));
      return undefined;
    });
  }

  protected clearFilters(): void {
    this.periodChoice.set('24h');
    this.range.set(DEFAULT_RANGE);
    this.customModel.set(EMPTY_CUSTOM_RANGE);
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
