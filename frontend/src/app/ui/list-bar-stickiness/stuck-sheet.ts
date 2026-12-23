/** Where one data sheet is on the screen, in viewport pixels. */
export interface SheetReading {
  readonly top: number;
  readonly bottom: number;
  /** The height its bar has once it is stuck, the room for the page's actions included. */
  readonly barHeight: number;
}

/**
 * Which sheet's bar stays under the app bar: the one whose top has gone under it while enough of the
 * sheet is left to hold the bar, so a bar never hangs below its own table. The later one wins if two
 * ever qualify — the one the visitor reached last. `null` for none.
 */
export function stuckSheetIndex(
  readings: readonly SheetReading[],
  appBarHeight: number,
): number | null {
  for (let index = readings.length - 1; index >= 0; index--) {
    const { top, bottom, barHeight } = readings[index];
    if (top < appBarHeight && bottom > appBarHeight + barHeight) {
      return index;
    }
  }
  return null;
}
