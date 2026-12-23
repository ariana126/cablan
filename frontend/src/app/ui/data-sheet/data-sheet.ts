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
import { MatProgressBar } from '@angular/material/progress-bar';

import { ListBarStickiness, SheetHandle } from '../list-bar-stickiness/list-bar-stickiness';
import { PersianNumberPipe } from '../persian-number/persian-number-pipe';
import { StackedTable } from '../stacked-table/stacked-table';

let nextSheetId = 0;

/**
 * The one framed container every list lives in: its title and result count, its search and column
 * filters, the active-filter strip, the table, and the paginator. A table, its filters and its
 * paginator never float on the page as separate pieces — they are one thing, so they share one
 * frame (tone `surface-container-lowest`, a 1px `outline-variant` hairline, a medium corner,
 * clipped).
 *
 * It is a region named by its own heading, so a screen reader can jump to it and an automated
 * browser can find it by that name. Content is projected into six slots: `[sheetSearch]`,
 * `[sheetFilters]` and `[sheetActions]` in the bar, `[sheetChips]` under it, the table as default
 * content, and `[sheetFooter]` last. `[sheetActions]` is for what acts on the sheet's own records
 * (an «افزودن …» button): it sits at the end of the bar, after the filters, and wraps onto a line of
 * its own on a phone like everything else in the bar. The table sits in a body that scrolls sideways, so a wide table scrolls
 * inside the frame rather than stretching the page — and that body is an `appStackedTable`, so on a
 * narrow screen (below 40rem of sheet width: a phone held upright) the table folds into one labelled
 * card per row instead of scrolling at all. See `ui/stacked-table/stacked-table.ts`.
 *
 * On a computer the bar stays under the app bar once the list has scrolled past it, for as long as
 * the sheet is on screen (issue #182). `ListBarStickiness` says when and where; the sheet only turns
 * its own bar `fixed` there, keeps the room the bar left, and leaves the page's actions theirs:
 * the end of the bar's first line, or a line above it.
 */
@Component({
  selector: 'app-data-sheet',
  imports: [MatProgressBar, PersianNumberPipe, StackedTable],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section #section class="data-sheet" [attr.aria-labelledby]="headingId">
      @if (loading()) {
        <mat-progress-bar
          class="data-sheet__progress"
          mode="indeterminate"
          [attr.aria-label]="loadingLabel()"
        />
      }
      <div #bar class="data-sheet__bar">
        <h2 class="data-sheet__title" [id]="headingId">{{ heading() }}</h2>
        @if (count() !== null) {
          <span class="data-sheet__count" role="status">{{ count() | persianNumber }} نتیجه</span>
        }
        <ng-content select="[sheetSearch]" />
        <div class="data-sheet__filters">
          <ng-content select="[sheetFilters]" />
        </div>
        <div class="data-sheet__actions">
          <ng-content select="[sheetActions]" />
        </div>
      </div>
      <ng-content select="[sheetChips]" />
      <div class="data-sheet__body" appStackedTable>
        <ng-content />
      </div>
      <ng-content select="[sheetFooter]" />
    </section>
  `,
  styleUrl: './data-sheet.scss',
  host: {
    '[class.data-sheet--bar-stuck]': 'band() !== null',
    '[style.--data-sheet-stuck-inline-start]': 'band()?.inlineStart',
    '[style.--data-sheet-stuck-inline-size]': 'band()?.inlineSize',
    '[style.--data-sheet-bar-room]': 'band()?.barRoom',
    '[style.--data-sheet-actions-room]': 'band()?.actionsRoom',
    '[style.--data-sheet-actions-line]': 'band()?.actionsLine',
    '[style.--data-sheet-actions-height]': 'band()?.actionsHeight',
  },
})
export class DataSheet {
  readonly heading = input.required<string>();
  /** The number of results; `null` while it is not known yet, and no count is shown. */
  readonly count = input<number | null>(null);
  readonly loading = input(false);
  /** What is loading, for the progress bar's accessible name. */
  readonly loadingLabel = input('در حال بارگذاری');

  protected readonly headingId = `data-sheet-heading-${nextSheetId++}`;

  private readonly stickiness = inject(ListBarStickiness);
  private readonly section = viewChild.required<ElementRef<HTMLElement>>('section');
  private readonly bar = viewChild.required<ElementRef<HTMLElement>>('bar');
  private readonly handle = signal<SheetHandle | null>(null);

  /** The stuck bar's place and rooms as CSS lengths, `null` while this sheet's bar isn't stuck. */
  protected readonly band = computed(() => {
    const stuck = this.stickiness.stuck();
    if (stuck === null || stuck.handle !== this.handle()) {
      return null;
    }
    const { inlineSize = 0, blockSize = 0 } = this.stickiness.actionsSize() ?? {};
    return {
      inlineStart: `${stuck.inlineStart}px`,
      inlineSize: `${stuck.inlineSize}px`,
      barRoom: `${stuck.naturalBarHeight}px`,
      actionsRoom:
        stuck.placement === 'beside' ? `calc(${inlineSize}px + var(--cablan-space-2))` : '0px',
      actionsLine:
        stuck.placement === 'above' ? `calc(${blockSize}px + var(--cablan-space-2))` : '0px',
      actionsHeight:
        stuck.placement === 'beside' || stuck.placement === 'first-line' ? `${blockSize}px` : '0px',
    };
  });

  constructor() {
    const destroyRef = inject(DestroyRef);
    afterNextRender(() => {
      const handle = { section: this.section().nativeElement, bar: this.bar().nativeElement };
      this.handle.set(handle);
      destroyRef.onDestroy(this.stickiness.registerSheet(handle));
    });
  }
}
