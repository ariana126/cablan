import { MediaMatcher } from '@angular/cdk/layout';
import { DOCUMENT } from '@angular/common';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  Injector,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { NavigationEnd, Router } from '@angular/router';
import { filter } from 'rxjs';

import { Icon } from '../icon/icon';

/**
 * «بازگشت به بالا»: past one screen of scrolling, a slim bar along the bottom edge holding one
 * button that returns the page to its top. `AppShell` renders it once, after the routed page, so
 * every page gets it with no work of its own.
 *
 * **A bar, opaque, and not a floating button.** Wide tables pin their row actions to the end edge
 * and paginators sit at the bottom of their sheets; a button floating in a corner would lie on top
 * of them. The page passes out of view behind the bar instead, as it does at the screen's edge, and
 * the spacer before it lets the last control on a page scroll clear of it.
 *
 * **The `scroll` listener captures.** Either the document or the parent (`mat-sidenav-content`)
 * scrolls, whichever overflows, and an element's scroll event does not bubble. Captured on the
 * document, one listener hears both, and nothing has to work out which of them is the scroller.
 *
 * **While it shows, its host carries `back-to-top--shown`**, and the bar is exactly
 * `--cablan-space-16` tall — the room `.space` and `_a11y.scss`'s scroll padding already keep for
 * it. A page's own pinned bar (`styles/_pinned-actions.scss`) reads both to sit just above it rather
 * than under it.
 */
@Component({
  selector: 'app-back-to-top',
  imports: [Icon, MatButton, MatIcon],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[class.back-to-top--shown]': 'shown()' },
  template: `
    @if (shown()) {
      <div class="space"></div>
      <div class="bar">
        <button matButton="outlined" type="button" (click)="toTop()">
          <mat-icon appIcon="move-up" />بازگشت به بالا
        </button>
      </div>
    }
  `,
  styleUrl: './back-to-top.scss',
})
export class BackToTop {
  private readonly document = inject(DOCUMENT);
  private readonly host: HTMLElement = inject(ElementRef).nativeElement;
  private readonly media = inject(MediaMatcher);
  private readonly injector = inject(Injector);

  protected readonly shown = signal(false);

  constructor() {
    const update = (): void => this.update();
    const view = this.document.defaultView;
    const scrollOptions = { capture: true, passive: true };
    this.document.addEventListener('scroll', update, scrollOptions);
    view?.addEventListener('resize', update);
    inject(DestroyRef).onDestroy(() => {
      this.document.removeEventListener('scroll', update, scrollOptions);
      view?.removeEventListener('resize', update);
    });

    // After a navigation the new page is in place only once it has rendered.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => afterNextRender(update, { injector: this.injector }));
  }

  /** Focus goes to the page first, without scrolling: the button is about to disappear. */
  protected toTop(): void {
    this.host.parentElement?.querySelector<HTMLElement>('main')?.focus({ preventScroll: true });
    const behavior: ScrollBehavior = this.media.matchMedia('(prefers-reduced-motion: reduce)')
      .matches
      ? 'instant'
      : 'smooth';
    for (const scroller of this.scrollers()) {
      scroller.scrollTo({ top: 0, behavior });
    }
  }

  /** Only one of them is ever scrolled, so their sum is how far the page is. */
  private update(): void {
    const distance = this.scrollers().reduce((sum, scroller) => sum + scroller.scrollTop, 0);
    this.shown.set(distance > (this.document.defaultView?.innerHeight ?? 0));
  }

  private scrollers(): Element[] {
    const parent = this.host.parentElement;
    return parent === null
      ? [this.document.documentElement]
      : [this.document.documentElement, parent];
  }
}
