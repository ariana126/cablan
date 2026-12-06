import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { MatTooltip } from '@angular/material/tooltip';

import { AppQcDashboardInspector, AppQcDashboardVisit } from '../../core/qc/qc-executions-gateway';
import { axisTicks, visitTracks } from './qc-visit-distribution';

/**
 * «توزیع زمانی بازدیدها» (issue #145): one track per inspector across the applied range, a mark at
 * each of their visits — when each inspector worked, and how evenly, at a glance.
 *
 * **Built here, not with Material or a chart library**: Material ships no chart, and a library's
 * canvas or inline colours could not take the `light-dark()` tokens. One series per track, so the
 * marks share one colour (`--mat-sys-primary`, ringed in the surface so overlaps stay apart) and the
 * track's own label names whose they are — identity is never colour.
 *
 * Every mark is a button named «{inspector}، {equipment}، {time}» with that text as its tooltip;
 * clicking it opens the visit (`visitChosen`). Each track is one tab stop (a roving tabindex): Tab
 * reaches the track's first mark, ← / → walk its marks in time order, Home / End jump to its ends.
 * The visits list on the third tab is the table view of the same data.
 */
@Component({
  selector: 'app-qc-visit-distribution-chart',
  imports: [MatTooltip],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="visit-distribution stack stack--tight" aria-labelledby="qc-distribution-title">
      <div class="stack stack--hair">
        <h3 class="visit-distribution__title" id="qc-distribution-title">
          توزیع زمانی بازدیدها در بازه انتخابی
        </h3>
        <p class="visit-distribution__note">
          هر نشانه یک بازدید ثبت‌شده است؛ برای جزئیات آن را انتخاب کنید. فهرست همین بازدیدها در
          زبانه «آخرین بازدیدها و سوابق» است.
        </p>
      </div>
      @if (tracks().length === 0) {
        <p class="visit-distribution__note">در این بازه بازدیدی ثبت نشده است.</p>
      } @else {
        <div class="visit-distribution__grid">
          @for (track of tracks(); track track.performedById; let row = $index) {
            <span class="visit-distribution__name" [id]="'qc-track-' + row">{{
              track.performedByName
            }}</span>
            <div
              class="visit-distribution__track"
              role="group"
              [attr.aria-labelledby]="'qc-track-' + row"
              (keydown)="onKeydown($event, row, track.marks.length)"
            >
              @for (tick of ticks(); track tick.position) {
                <span
                  class="visit-distribution__gridline"
                  aria-hidden="true"
                  [style.inset-inline-start.%]="tick.position * 100"
                ></span>
              }
              @for (mark of track.marks; track mark.visit.visitId; let index = $index) {
                <button
                  type="button"
                  class="visit-distribution__mark"
                  [style.inset-inline-start.%]="mark.position * 100"
                  [attr.aria-label]="mark.label"
                  [matTooltip]="mark.label"
                  [attr.tabindex]="index === activeMark()[row] ? 0 : -1"
                  [attr.data-mark]="row + '-' + index"
                  (click)="visitChosen.emit(mark.visit)"
                  (focus)="activate(row, index)"
                ></button>
              }
            </div>
          }
          <span aria-hidden="true"></span>
          <div class="visit-distribution__axis" aria-hidden="true">
            @for (tick of ticks(); track tick.position) {
              <span>{{ tick.label }}</span>
            }
          </div>
        </div>
      }
    </section>
  `,
  styleUrl: './qc-visit-distribution-chart.scss',
})
export class QcVisitDistributionChart {
  readonly inspectors = input.required<readonly AppQcDashboardInspector[]>();
  readonly visits = input.required<readonly AppQcDashboardVisit[]>();
  readonly from = input.required<string>();
  readonly to = input.required<string>();

  readonly visitChosen = output<AppQcDashboardVisit>();

  protected readonly tracks = computed(() =>
    visitTracks(this.inspectors(), this.visits(), this.from(), this.to()),
  );
  protected readonly ticks = computed(() => axisTicks(this.from(), this.to()));

  /** Per track, which mark holds the tab stop; the API's newest-first order puts it at the end. */
  private readonly focused = signal<Record<number, number>>({});
  protected readonly activeMark = computed(() =>
    this.tracks().map((track, row) =>
      Math.min(this.focused()[row] ?? track.marks.length - 1, track.marks.length - 1),
    ),
  );

  protected activate(row: number, index: number): void {
    this.focused.update((focused) => ({ ...focused, [row]: index }));
  }

  /**
   * Marks are newest first, so the earliest is the last index. In RTL, → moves back in time
   * (towards the track's start, on the right) and ← forward.
   */
  protected onKeydown(event: KeyboardEvent, row: number, count: number): void {
    const current = this.activeMark()[row];
    const next =
      event.key === 'ArrowLeft'
        ? current - 1
        : event.key === 'ArrowRight'
          ? current + 1
          : event.key === 'Home'
            ? count - 1
            : event.key === 'End'
              ? 0
              : null;
    if (next === null) {
      return;
    }
    event.preventDefault();
    const target = Math.max(0, Math.min(count - 1, next));
    this.activate(row, target);
    (event.currentTarget as HTMLElement)
      .querySelector<HTMLElement>(`[data-mark="${row}-${target}"]`)
      ?.focus();
  }
}
