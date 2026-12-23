/** A sheet's bar as measured, in pixels: what it holds, not the height it has at the moment. */
export interface BarReading {
  /** The width the bar has, or will have once stuck. */
  readonly inlineSize: number;
  /** What the bar holds, laid on one line, the gaps between included. */
  readonly contentInlineSize: number;
  /** The height of each line what it holds has wrapped onto. */
  readonly lines: readonly number[];
  /** What is left between the first line's last item and the end of the bar's padding. */
  readonly firstLineFree: number;
  readonly gap: number;
  readonly paddingInline: number;
  readonly paddingBlock: number;
  readonly border: number;
}

export interface ActionsSize {
  readonly inlineSize: number;
  readonly blockSize: number;
}

/**
 * Where the page's actions go in the band. `beside`: at the end of the bar's one line, whose own
 * controls make room. `first-line`: at the free end of a wrapped bar's first line. `above`: on a
 * line of their own over the bar.
 */
export type ActionsPlacement = 'none' | 'beside' | 'first-line' | 'above';

export interface BandLayout {
  readonly placement: ActionsPlacement;
  /** The bar's height in the page: the room it leaves behind when it sticks. */
  readonly naturalBarHeight: number;
  readonly bandHeight: number;
  /** From the band's top edge to the actions' own. */
  readonly actionsOffset: number;
}

/** Sizes are fractions of a pixel, and a line that fits only just must not wrap after all. */
const SLACK_PX = 1;

/**
 * Lays the stuck band out: the bar, and the page's actions with it, in as few lines as they fit.
 *
 * Best is beside the bar's own controls, all on one line. A bar that wraps already, or would once
 * the actions took their room, keeps its whole width instead: squeezed into what `/boms`' actions
 * leave, its eight filters would take most of a laptop's screen. The actions then go to the end of
 * its first line if that is free (a title with the filters under it), or on a line above, as the
 * page's header is above the list.
 *
 * The answer settles whichever placement is in force. A bar narrowed until it wraps reads as wider
 * than what is left beside the actions, so it can't talk itself back into being narrowed, and the
 * other two leave the bar's own layout as it is in the page.
 */
export function bandLayout(bar: BarReading, actions: ActionsSize | null): BandLayout {
  const chrome = 2 * bar.paddingBlock + bar.border;
  const [firstLine = 0, ...rest] = bar.lines;
  const below = rest.reduce((sum, line) => sum + bar.gap + line, 0);
  const naturalBarHeight = firstLine + below + chrome;

  if (actions === null) {
    return { placement: 'none', naturalBarHeight, bandHeight: naturalBarHeight, actionsOffset: 0 };
  }

  const needed = actions.inlineSize + bar.gap + SLACK_PX;
  const fitsOneLine = bar.contentInlineSize + needed <= bar.inlineSize - 2 * bar.paddingInline;
  if (!fitsOneLine && needed > bar.firstLineFree) {
    return {
      placement: 'above',
      naturalBarHeight,
      bandHeight: naturalBarHeight + actions.blockSize + bar.gap,
      actionsOffset: bar.paddingBlock,
    };
  }

  const sharedLine = Math.max(firstLine, actions.blockSize);
  return {
    placement: fitsOneLine ? 'beside' : 'first-line',
    naturalBarHeight,
    bandHeight: sharedLine + below + chrome,
    actionsOffset: bar.paddingBlock + (sharedLine - actions.blockSize) / 2,
  };
}
