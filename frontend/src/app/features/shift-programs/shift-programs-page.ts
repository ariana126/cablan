import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  Type,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { form } from '@angular/forms/signals';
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
import { addDays, addWeeks, startOfWeek } from 'date-fns-jalali';

import {
  formatJalaliCalendarDate,
  fromJalaliDate,
  toIsoCalendarDate,
} from '../../core/date/calendar-date';
import { formatTehranJalaliDateTime } from '../../core/date/jalali-datetime';
import { tehranToday } from '../../core/date/tehran-today';
import { formatPersianNumber, toPersianDigits } from '../../core/i18n/persian-numerals';
import {
  AppShiftDay,
  AppShiftProgram,
  AppShiftProgramKind,
  AppShiftProgramStatus,
  AppShiftSegment,
  ShiftSchedulingGateway,
} from '../../core/shift-scheduling/shift-scheduling-gateway';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon, IconName } from '../../ui/icon/icon';
import { JalaliDatetimeField } from '../../ui/jalali-datetime-field/jalali-datetime-field';
import { PageHeader } from '../../ui/page-header/page-header';
import {
  ConfirmCancelShiftProgramDialog,
  ConfirmCancelShiftProgramDialogData,
} from './confirm-cancel-shift-program-dialog';
import { hours, shiftDayName } from './shift-dates';
import {
  ShiftDayCorrectionDialog,
  ShiftDayCorrectionDialogData,
} from './shift-day-correction-dialog';
import { ShiftProgramDialog, ShiftProgramDialogData } from './shift-program-dialog';

const PROGRAM_COLUMNS = ['name', 'startsAt', 'cycle', 'status', 'actions'];

const KIND_LABELS: Readonly<Record<AppShiftProgramKind, string>> = {
  one_time: 'یک باره',
  repeating: 'تکرارشونده',
};

const STATUSES: Readonly<
  Record<AppShiftProgramStatus, { readonly label: string; readonly icon: IconName }>
> = {
  not_started: { label: 'شروع نشده', icon: 'calendar' },
  running: { label: 'در حال اجرا', icon: 'clock' },
  ended: { label: 'تمام شده', icon: 'check' },
};

const SATURDAY = { weekStartsOn: 6 } as const;
const LAST_DAY_OF_WEEK = 6;
/** The dates the API reads, 2000 to 2100: a Saturday and a Friday, so whole weeks. */
const FIRST_DATE = new Date(2000, 0, 1);
const LAST_DATE = new Date(2100, 11, 31);

/** One shift day as its card shows it. */
interface DayCard {
  readonly day: AppShiftDay;
  readonly headingId: string;
  readonly heading: string;
  readonly correctLabel: string;
}

/**
 * `/shift-programs` — «برنامه شیفت»: the shift running now, the programs, and the shifts of each day
 * of one week. A program is edited or cancelled only before it starts; any day can be corrected.
 *
 * **The accessible names are a contract** with the browser tests outside this project: each day is an
 * `article` named with its date, its button «اصلاح شیفت‌های این روز {date}»; a program's buttons are
 * «ویرایش {name}» and «لغو {name}». When a program cut a date's day in two, the later part adds the
 * hour it starts at to both names.
 */
@Component({
  selector: 'app-shift-programs-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    JalaliDatetimeField,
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
    <div class="page stack">
      <app-page-header
        heading="برنامه شیفت"
        description="شیفت‌های کارخانه، برنامه‌های آن و اصلاح شیفت‌های هر روز"
      >
        <ng-container ngProjectAs="[pageHeaderActions]">
          @if (!forbidden()) {
            <button #addButton matButton="filled" type="button" (click)="define()">
              <mat-icon appIcon="add" />
              تعریف برنامه جدید
            </button>
          }
        </ng-container>
      </app-page-header>

      @if (forbidden()) {
        <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
      } @else {
        <section class="current-shift" aria-labelledby="current-shift-heading">
          <h2 class="current-shift__title" id="current-shift-heading">شیفت فعلی</h2>
          @if (currentResource.error()) {
            <app-error-banner
              message="شیفت فعلی بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="currentResource.reload()"
            />
          } @else {
            <p class="current-shift__value">{{ currentText() }}</p>
          }
        </section>

        <app-data-sheet
          heading="برنامه‌ها"
          [count]="programsResource.hasValue() ? programs().length : null"
          [loading]="programsResource.isLoading()"
          loadingLabel="در حال بارگذاری برنامه‌ها"
        >
          @if (programsResource.error()) {
            <app-error-banner
              message="فهرست برنامه‌ها بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="programsResource.reload()"
            />
          } @else if (programs().length > 0) {
            <table mat-table [dataSource]="programs()" [trackBy]="programId">
              <ng-container matColumnDef="name">
                <th mat-header-cell *matHeaderCellDef>نام</th>
                <td mat-cell *matCellDef="let program" class="program-name">{{ program.name }}</td>
              </ng-container>

              <ng-container matColumnDef="startsAt">
                <th mat-header-cell *matHeaderCellDef><span class="cell-end">شروع</span></th>
                <td mat-cell *matCellDef="let program">
                  <span class="cell-end">{{ startText(program) }}</span>
                </td>
              </ng-container>

              <ng-container matColumnDef="cycle">
                <th mat-header-cell *matHeaderCellDef>دوره</th>
                <td mat-cell *matCellDef="let program">{{ cycleText(program) }}</td>
              </ng-container>

              <ng-container matColumnDef="status">
                <th mat-header-cell *matHeaderCellDef>وضعیت</th>
                <td mat-cell *matCellDef="let program">
                  <span
                    class="program-status"
                    [class.program-status--running]="program.status === 'running'"
                    [class.program-status--ahead]="program.status === 'not_started'"
                  >
                    <mat-icon class="icon--small" [appIcon]="statusOf(program).icon" />
                    {{ statusOf(program).label }}
                  </span>
                </td>
              </ng-container>

              <ng-container matColumnDef="actions">
                <th mat-header-cell *matHeaderCellDef>
                  <span class="visually-hidden">عملیات</span>
                </th>
                <td mat-cell *matCellDef="let program">
                  @if (program.status === 'not_started') {
                    <div class="cell-actions">
                      <button
                        matButton
                        class="button--small"
                        type="button"
                        [attr.aria-label]="'ویرایش ' + program.name"
                        (click)="edit(program)"
                      >
                        <mat-icon appIcon="edit" />
                        ویرایش
                      </button>
                      <button
                        matButton
                        class="button--small"
                        type="button"
                        [attr.aria-label]="'لغو ' + program.name"
                        (click)="cancel(program)"
                      >
                        <mat-icon appIcon="delete" />
                        لغو
                      </button>
                    </div>
                  }
                </td>
              </ng-container>

              <tr mat-header-row *matHeaderRowDef="programColumns"></tr>
              <tr mat-row *matRowDef="let row; columns: programColumns"></tr>
            </table>
          } @else if (programsResource.hasValue()) {
            <app-empty-state message="هیچ برنامه‌ای یافت نشد." />
          }
        </app-data-sheet>

        <app-data-sheet
          heading="شیفت‌های روزها"
          [loading]="weekStart() === null || daysResource.isLoading()"
          loadingLabel="در حال بارگذاری شیفت‌های هفته"
        >
          <app-jalali-datetime-field
            sheetFilters
            class="go-to"
            [field]="goToForm.date"
            dateLabel="رفتن به تاریخ"
            boundName="رفتن به تاریخ"
            subscriptSizing="dynamic"
            [withTime]="false"
            [notBefore]="firstDate"
            [notAfter]="lastDate"
          />
          <ng-container ngProjectAs="[sheetActions]">
            <button
              matButton="outlined"
              type="button"
              [disabled]="!canTurnWeek(-1)"
              (click)="turnWeek(-1)"
            >
              <mat-icon appIcon="previous" />
              هفته قبل
            </button>
            <button
              matButton="outlined"
              type="button"
              [disabled]="!canTurnWeek(1)"
              (click)="turnWeek(1)"
            >
              <mat-icon appIcon="next" />
              هفته بعد
            </button>
          </ng-container>

          <p class="week" role="status">{{ weekText() }}</p>

          @if (daysResource.error()) {
            <app-error-banner
              message="شیفت‌های این هفته بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="daysResource.reload()"
            />
          } @else if (dayCards().length > 0) {
            <div class="days">
              @for (card of dayCards(); track card.day.startsAt) {
                <article class="day" [attr.aria-labelledby]="card.headingId">
                  <div class="day__head">
                    <h3 class="day__title" [id]="card.headingId">{{ card.heading }}</h3>
                    @if (card.day.corrected) {
                      <span class="day__corrected">(اصلاح‌شده)</span>
                    }
                  </div>
                  <ol class="day__segments">
                    @for (segment of card.day.segments; track segment.startsAt) {
                      <li
                        class="segment"
                        [class.segment--closed]="segment.name === closed"
                        [class.segment--running]="isRunning(segment)"
                      >
                        <span class="segment__name">{{ segment.name }}</span
                        >&ngsp;<span class="segment__hours">{{ hours(segment) }}</span>
                        @if (isRunning(segment)) {
                          &ngsp;<span class="segment__now">در جریان</span>
                        }
                      </li>
                    }
                  </ol>
                  <button
                    matButton
                    class="button--small day__correct"
                    type="button"
                    [attr.aria-label]="card.correctLabel"
                    (click)="correct(card.day)"
                  >
                    <mat-icon appIcon="edit" />
                    اصلاح شیفت‌های این روز
                  </button>
                </article>
              }
            </div>
          } @else if (daysResource.hasValue()) {
            <app-empty-state message="در این هفته برنامه شیفتی وجود ندارد." />
          }
        </app-data-sheet>
      }
    </div>
  `,
  styleUrl: './shift-programs-page.scss',
})
export class ShiftProgramsPage {
  private readonly gateway = inject(ShiftSchedulingGateway);
  private readonly dialog = inject(MatDialog);

  protected readonly programColumns = PROGRAM_COLUMNS;
  protected readonly closed = 'تعطیل';
  protected readonly hours = hours;
  protected readonly firstDate = FIRST_DATE;
  protected readonly lastDate = LAST_DATE;

  private readonly addButton = viewChild('addButton', { read: ElementRef<HTMLButtonElement> });

  private readonly goTo = signal<{ date: Date | null }>({ date: null });
  protected readonly goToForm = form(this.goTo);

  protected readonly programsResource = rxResource({ stream: () => this.gateway.programs() });
  protected readonly currentResource = rxResource({ stream: () => this.gateway.currentShift() });
  private readonly current = computed(() =>
    this.currentResource.hasValue() ? this.currentResource.value() : null,
  );

  /**
   * The Saturday of the week on screen: a chosen date's, or where the buttons turned it since. It
   * opens on the running shift's day, so nothing is asked for before that shift is known: after
   * midnight a night shift still belongs to the day before, which on a Saturday is the week before.
   */
  protected readonly weekStart = linkedSignal<
    { readonly chosen: Date | null; readonly opening: Date | null },
    Date | null
  >({
    source: () => ({ chosen: this.goTo().date, opening: this.openingDay() }),
    computation: ({ chosen, opening }, previous) => {
      const kept = previous?.value ?? null;
      const day = chosen ?? (kept === null ? opening : null);
      return day === null ? kept : startOfWeek(day, SATURDAY);
    },
  });
  private readonly week = computed(() => {
    const start = this.weekStart();
    return start === null
      ? undefined
      : {
          from: toIsoCalendarDate(start),
          to: toIsoCalendarDate(addDays(start, LAST_DAY_OF_WEEK)),
        };
  });
  protected readonly weekText = computed(() => {
    const week = this.week();
    return week === undefined
      ? ''
      : `هفته ${formatJalaliCalendarDate(week.from)} تا ${formatJalaliCalendarDate(week.to)}`;
  });

  protected readonly daysResource = rxResource({
    params: () => this.week(),
    stream: ({ params }) => this.gateway.days(params),
  });
  private readonly resources = [this.programsResource, this.currentResource, this.daysResource];

  protected readonly forbidden = computed(() =>
    this.resources.some((resource) => {
      const error = resource.error();
      return error instanceof HttpErrorResponse && error.status === 403;
    }),
  );

  protected readonly programs = computed(() =>
    this.programsResource.hasValue() ? this.programsResource.value() : [],
  );

  protected readonly currentText = computed(() => {
    const current = this.current();
    if (current !== null) {
      return `${current.name} ${toPersianDigits(current.date)}, ${hours(current)}`;
    }
    if (!this.currentResource.hasValue() || !this.programsResource.hasValue()) {
      return '';
    }
    return this.programs().length === 0
      ? 'هنوز برنامه شیفتی تعریف نشده است'
      : 'هیچ شیفتی در جریان نیست';
  });

  protected readonly dayCards = computed((): DayCard[] => {
    const days = this.daysResource.hasValue() ? this.daysResource.value() : [];
    return days.map((day, index) => {
      const date = toPersianDigits(day.date);
      const later = days.slice(0, index).some((earlier) => earlier.date === day.date);
      const from = later ? `، از ${toPersianDigits(day.segments[0]?.from ?? '')}` : '';
      return {
        day,
        headingId: `shift-day-${index}`,
        heading: shiftDayName(day) + from,
        correctLabel: `اصلاح شیفت‌های این روز ${date}${from}`,
      };
    });
  });

  protected readonly programId = (_index: number, program: AppShiftProgram): string => program.id;

  protected startText(program: AppShiftProgram): string {
    return formatTehranJalaliDateTime(program.startsAt);
  }

  protected cycleText({ cycleDays, kind }: AppShiftProgram): string {
    return `${formatPersianNumber(cycleDays)} روز، ${KIND_LABELS[kind]}`;
  }

  protected statusOf(program: AppShiftProgram) {
    return STATUSES[program.status];
  }

  protected isRunning(segment: AppShiftSegment): boolean {
    return segment.startsAt === this.current()?.startsAt;
  }

  protected canTurnWeek(weeks: 1 | -1): boolean {
    const start = this.weekStart();
    if (start === null) {
      return false;
    }
    const turned = addWeeks(start, weeks);
    return turned >= FIRST_DATE && turned <= LAST_DATE;
  }

  /** The chosen date is cleared, since the week on screen is no longer its. */
  protected turnWeek(weeks: 1 | -1): void {
    this.weekStart.update((start) => start && addWeeks(start, weeks));
    this.goTo.set({ date: null });
  }

  /** `null` until it is known whether a shift is running; today when none is, or it can't be read. */
  private openingDay(): Date | null {
    if (this.currentResource.isLoading()) {
      return null;
    }
    const current = this.current();
    return current === null ? tehranToday() : fromJalaliDate(current.date);
  }

  protected define(): void {
    this.change<ShiftProgramDialogData>(ShiftProgramDialog, {});
  }

  protected edit(program: AppShiftProgram): void {
    this.change<ShiftProgramDialogData>(ShiftProgramDialog, { program });
  }

  /** The row's buttons go with the program, so focus moves to «تعریف برنامه جدید». */
  protected cancel(program: AppShiftProgram): void {
    this.change<ConfirmCancelShiftProgramDialogData>(
      ConfirmCancelShiftProgramDialog,
      { program },
      () => this.addButton()?.nativeElement.focus(),
    );
  }

  protected correct(day: AppShiftDay): void {
    this.change<ShiftDayCorrectionDialogData>(ShiftDayCorrectionDialog, { day });
  }

  /** Any change can move the current shift, a program's status and the days, so all are read again. */
  private change<Data>(dialog: Type<unknown>, data: Data, changed?: () => void): void {
    this.dialog
      .open<unknown, Data, boolean>(dialog, { data, panelClass: 'dialog--wide' })
      .afterClosed()
      .subscribe((saved) => {
        if (saved === true) {
          this.resources.forEach((resource) => resource.reload());
          changed?.();
        }
      });
  }
}
