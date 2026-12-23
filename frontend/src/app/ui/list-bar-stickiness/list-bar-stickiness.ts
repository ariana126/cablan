import { Directionality } from '@angular/cdk/bidi';
import { BreakpointObserver } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import { computed, inject, Injectable, signal } from '@angular/core';

import { APP_BAR_HEIGHT_PX } from '../app-shell/top-bar-reveal';
import { WIDE } from '../app-shell/wide';
import { ActionsSize, BandLayout, bandLayout, BarReading } from './band-layout';
import { stuckSheetIndex } from './stuck-sheet';

/** One data sheet: its frame, and the bar at the top of it. */
export interface SheetHandle {
  readonly section: HTMLElement;
  readonly bar: HTMLElement;
}

/** The sheet whose bar is under the app bar, and where the band lies, in viewport pixels. */
export interface StuckSheet extends BandLayout {
  readonly handle: SheetHandle;
  /** From the viewport's inline-start edge to the inside of the sheet's frame. */
  readonly inlineStart: number;
  readonly inlineEnd: number;
  readonly inlineSize: number;
}

/** `_a11y.scss` adds it to the scroll padding, so nothing focused lands under the band. */
const BAND_HEIGHT_VARIABLE = '--cablan-stuck-band-height';

/**
 * Keeps a list's bar under the app bar on a computer once its list has scrolled past, with the
 * page's own actions in the same band (issue #182, design
 * `docs/superpowers/specs/2026-12-22-desktop-sticky-page-actions-and-filters-design.md`).
 *
 * `DataSheet` and `PageHeader` register their elements and switch them to `position: fixed` when
 * this says so; every control stays one element in its own place in the DOM. Fixed, not sticky: the
 * shell and Material's tabs clip without scrolling, which defeats `sticky`, and the actions live in
 * another element than the bar.
 *
 * Everything is measured afresh in every reading, at most one a frame, from what the bar holds and
 * never from the height it has while stuck — so a window resized, the menu closed or a filter's label grown while
 * it is stuck corrects itself in the next one. What is outside `main` (a dialog) or not in the
 * document (a closed tab's sheet) is skipped at each reading rather than refused when it registers:
 * a tab's sheet is created before it is put in the page.
 */
@Injectable({ providedIn: 'root' })
export class ListBarStickiness {
  private readonly document = inject(DOCUMENT);
  private readonly direction = inject(Directionality);

  private readonly sheets: SheetHandle[] = [];
  private actions: HTMLElement | null = null;
  private wide = false;
  private frame: number | null = null;
  /** Present while there is something to follow: a sheet, on a wide screen. */
  private observer: ResizeObserver | null = null;

  private readonly stuckSheet = signal<StuckSheet | null>(null, { equal: sameFields });
  private readonly measuredActions = signal<ActionsSize | null>(null, { equal: sameFields });

  readonly stuck = this.stuckSheet.asReadonly();
  /** `null` while the page has no actions to show, whether it has none at all or none yet. */
  readonly actionsSize = this.measuredActions.asReadonly();
  readonly bandHeight = computed(() => this.stuckSheet()?.bandHeight ?? 0);

  constructor() {
    inject(BreakpointObserver)
      .observe(WIDE)
      .subscribe(({ matches }) => {
        this.wide = matches;
        this.follow();
      });
  }

  /** Answers what takes the sheet out again. */
  registerSheet(handle: SheetHandle): () => void {
    this.sheets.push(handle);
    this.follow();
    this.observer?.observe(handle.section);
    this.observer?.observe(handle.bar);

    return () => {
      this.sheets.splice(this.sheets.indexOf(handle), 1);
      this.observer?.unobserve(handle.section);
      this.observer?.unobserve(handle.bar);
      if (this.stuckSheet()?.handle === handle) {
        this.settle(null);
      }
      this.follow();
    };
  }

  registerActions(element: HTMLElement): () => void {
    this.actions = element;
    this.observer?.observe(element);
    this.schedule();

    return () => {
      this.observer?.unobserve(element);
      if (this.actions === element) {
        this.actions = null;
        this.schedule();
      }
    };
  }

  private follow(): void {
    const needed = this.wide && this.sheets.length > 0;
    if (needed && this.observer === null) {
      this.start();
    } else if (!needed && this.observer !== null) {
      this.stop();
    }
    this.schedule();
  }

  private start(): void {
    // Not capturing: only the document's own scrolling moves a sheet under the app bar.
    this.document.addEventListener('scroll', this.schedule, { passive: true });
    this.document.defaultView?.addEventListener('resize', this.schedule);
    this.observer = new ResizeObserver(this.schedule);
    // The page itself, for what moves a sheet without a scroll or a new size of its own: something
    // growing above it, or the closing menu widening a page whose centred column is at its maximum.
    const page = this.document.querySelector('main');
    if (page !== null) {
      this.observer.observe(page);
    }
    for (const { section, bar } of this.sheets) {
      this.observer.observe(section);
      this.observer.observe(bar);
    }
    if (this.actions !== null) {
      this.observer.observe(this.actions);
    }
  }

  private stop(): void {
    this.document.removeEventListener('scroll', this.schedule);
    this.document.defaultView?.removeEventListener('resize', this.schedule);
    this.observer?.disconnect();
    this.observer = null;
    if (this.frame !== null) {
      cancelAnimationFrame(this.frame);
      this.frame = null;
    }
    this.measuredActions.set(null);
    this.settle(null);
  }

  private readonly schedule = (): void => {
    if (this.observer !== null && this.frame === null) {
      this.frame = requestAnimationFrame(() => {
        this.frame = null;
        this.read();
      });
    }
  };

  private read(): void {
    const actions = this.actions === null ? null : sizeOfActions(this.actions);
    const candidates = this.sheets
      .filter(({ section }) => section.closest('main') !== null)
      .map((handle) => {
        const frame = innerFrameOf(handle.section);
        return {
          handle,
          frame,
          layout: bandLayout(this.readBar(handle.bar, frame.width), actions),
        };
      });
    const index = stuckSheetIndex(
      candidates.map(({ frame, layout }) => ({
        top: frame.top,
        bottom: frame.bottom,
        barHeight: layout.bandHeight,
      })),
      APP_BAR_HEIGHT_PX,
    );

    this.measuredActions.set(actions);
    this.settle(index === null ? null : this.placed(candidates[index]));
  }

  private readBar(bar: HTMLElement, inlineSize: number): BarReading {
    const style = getComputedStyle(bar);
    const gap = pixels(style.columnGap);
    // The band makes room for the actions in its other two paddings (`data-sheet.scss`), so the
    // bar's own are read from the sides that never change.
    const paddingInline = Math.min(pixels(style.paddingLeft), pixels(style.paddingRight));
    const boxes = Array.from(bar.children)
      .filter((child) => getComputedStyle(child).display !== 'none')
      .map((child) => child.getBoundingClientRect());
    // An empty slot takes no width, but an auto margin still sends it to the line's end.
    const lines = linesOf(boxes.filter(({ width }) => width > 0));
    const { left, right } = bar.getBoundingClientRect();
    const [first] = lines;
    const free = this.rtl ? (first?.left ?? right) - left : right - (first?.right ?? left);

    return {
      inlineSize,
      contentInlineSize:
        boxes.reduce((sum, { width }) => sum + width, 0) + gap * Math.max(boxes.length - 1, 0),
      lines: lines.map((line) => line.bottom - line.top),
      firstLineFree: free - paddingInline,
      gap,
      paddingInline,
      paddingBlock: pixels(style.paddingBottom),
      border: pixels(style.borderBottomWidth),
    };
  }

  private get rtl(): boolean {
    return this.direction.value === 'rtl';
  }

  private placed({
    handle,
    frame,
    layout,
  }: {
    handle: SheetHandle;
    frame: InnerFrame;
    layout: BandLayout;
  }): StuckSheet {
    // Not `innerWidth`: what is fixed is placed inside the scrollbar, where the browser draws one.
    const fromRight = this.document.documentElement.clientWidth - frame.right;
    return {
      ...layout,
      handle,
      inlineStart: this.rtl ? fromRight : frame.left,
      inlineEnd: this.rtl ? frame.left : fromRight,
      inlineSize: frame.width,
    };
  }

  private settle(stuck: StuckSheet | null): void {
    this.stuckSheet.set(stuck);
    const { style } = this.document.documentElement;
    if (stuck === null) {
      style.removeProperty(BAND_HEIGHT_VARIABLE);
    } else {
      style.setProperty(BAND_HEIGHT_VARIABLE, `${stuck.bandHeight}px`);
    }
  }
}

interface Line {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

interface InnerFrame {
  readonly top: number;
  readonly bottom: number;
  readonly left: number;
  readonly right: number;
  readonly width: number;
}

/** The sheet inside its hairline: the box its bar fills when it is in place. */
function innerFrameOf(section: HTMLElement): InnerFrame {
  const { top, bottom, left, right } = section.getBoundingClientRect();
  const { borderLeftWidth, borderRightWidth } = getComputedStyle(section);
  const innerLeft = left + pixels(borderLeftWidth);
  const innerRight = right - pixels(borderRightWidth);
  return { top, bottom, left: innerLeft, right: innerRight, width: innerRight - innerLeft };
}

/** What a wrapping row holds, line by line: an item below all of a line starts the next one. */
function linesOf(boxes: readonly DOMRect[]): Line[] {
  const lines: Line[] = [];
  for (const { top, bottom, left, right } of boxes) {
    const line = lines.at(-1);
    if (line === undefined || top >= line.bottom) {
      lines.push({ top, bottom, left, right });
    } else {
      line.top = Math.min(line.top, top);
      line.bottom = Math.max(line.bottom, bottom);
      line.left = Math.min(line.left, left);
      line.right = Math.max(line.right, right);
    }
  }
  return lines;
}

/** Empty, or holding nothing on show (a hidden file input), the slot takes no width. */
function sizeOfActions(actions: HTMLElement): ActionsSize | null {
  if (actions.closest('main') === null) {
    return null;
  }
  const { width, height } = actions.getBoundingClientRect();
  return width === 0 || height === 0 ? null : { inlineSize: width, blockSize: height };
}

function pixels(length: string): number {
  return Number.parseFloat(length) || 0;
}

function sameFields<T extends object>(one: T | null, other: T | null): boolean {
  if (one === null || other === null) {
    return one === other;
  }
  return (Object.keys(one) as (keyof T)[]).every((key) => Object.is(one[key], other[key]));
}
