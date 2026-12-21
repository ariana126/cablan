/** The app bar's height: `--cablan-app-bar-height` in `styles/_tokens.scss`. Keep the two equal. */
export const APP_BAR_HEIGHT_PX = 56;

/** How far the page must move, either way, before the bar tucks away or comes back. */
export const REVEAL_STEP_PX = 8;

/**
 * Decides, from successive readings of the document's scroll position, whether a phone's app bar
 * is tucked out of view (issue #171). `AppShell` feeds it and puts the answer on the toolbar.
 *
 * - Within the bar's own height of the top, the bar is always shown.
 * - Shown, it remembers the highest point reached and tucks once the page has gone
 *   `REVEAL_STEP_PX` below it. Tucked, it remembers the lowest point and comes back once the page
 *   has come `REVEAL_STEP_PX` above it — wherever that is on the page.
 *
 * **8px, both ways:** "a small pull up brings it back at once" means a few pixels of real movement,
 * not the jitter of a finger resting on the glass, which would flicker the bar in and out.
 *
 * **Readings are clamped to the page's scroll range.** iOS rubber-bands past either end and springs
 * back; unclamped, the spring back from below the end would read as a pull up and bring the bar
 * back at the bottom of the page, where nobody asked for it.
 */
export class TopBarReveal {
  private tucked = false;
  /** The highest point reached while shown, or the lowest while tucked. */
  private anchor = 0;

  /** Takes one reading and answers whether the bar is now tucked away. */
  read(top: number, max: number): boolean {
    const end = Math.max(max, 0);
    const position = Math.min(Math.max(top, 0), end);

    if (position <= APP_BAR_HEIGHT_PX) {
      this.tucked = false;
      this.anchor = position;
    } else if (!this.tucked) {
      this.anchor = Math.min(this.anchor, position);
      if (position - this.anchor >= REVEAL_STEP_PX) {
        this.tucked = true;
        this.anchor = position;
      }
    } else {
      this.anchor = Math.max(this.anchor, position);
      if (this.anchor - position >= REVEAL_STEP_PX) {
        this.tucked = false;
        this.anchor = position;
      }
    }

    return this.tucked;
  }

  /** Shows the bar and starts over, as at the top of a new page. */
  reset(): void {
    this.tucked = false;
    this.anchor = 0;
  }
}
