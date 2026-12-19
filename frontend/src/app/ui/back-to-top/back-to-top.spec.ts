import { MediaMatcher } from '@angular/cdk/layout';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { BackToTop } from './back-to-top';

/** The shell's shape: an inner scroller holding the page's `<main>`, the component after it. */
@Component({
  imports: [BackToTop],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<div class="scroller">
    <main tabindex="-1"></main>
    <app-back-to-top />
  </div>`,
})
class Host {}

/** Stands in for the browser's `matchMedia`, answering only the reduced-motion query. */
function mediaMatcherPreferring(reducedMotion: boolean): Pick<MediaMatcher, 'matchMedia'> {
  return {
    matchMedia: (query: string) =>
      ({
        matches: reducedMotion && query.includes('prefers-reduced-motion: reduce'),
      }) as MediaQueryList,
  };
}

function scroll(element: Element, scrollTop: number): void {
  element.scrollTop = scrollTop;
  // Like the browser's: a scroll event does not bubble.
  (element === document.documentElement ? document : element).dispatchEvent(new Event('scroll'));
}

const button = (): HTMLButtonElement | null => document.querySelector('app-back-to-top button');

const scroller = (): HTMLElement => document.querySelector('.scroller') as HTMLElement;

describe('BackToTop', () => {
  let fixture: ComponentFixture<Host>;
  let scrollTo: ReturnType<typeof vi.fn>;
  const originalScrollTo = Element.prototype.scrollTo;
  const originalInnerHeight = window.innerHeight;

  async function setUp({ reducedMotion = false }: { reducedMotion?: boolean } = {}) {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'other', children: [] }]),
        { provide: MediaMatcher, useValue: mediaMatcherPreferring(reducedMotion) },
      ],
    });
    fixture = TestBed.createComponent(Host);
    document.body.append(fixture.nativeElement as HTMLElement);
    await fixture.whenStable();
  }

  /** Scrolls the document one pixel past a screen, so the button shows. */
  async function scrollPast(): Promise<void> {
    scroll(document.documentElement, window.innerHeight + 1);
    await fixture.whenStable();
  }

  beforeEach(() => {
    // jsdom has no scrolling, hence no `scrollTo`.
    scrollTo = vi.fn();
    Element.prototype.scrollTo = scrollTo as unknown as typeof Element.prototype.scrollTo;
  });

  afterEach(() => {
    fixture.destroy();
    (fixture.nativeElement as HTMLElement).remove();
    Element.prototype.scrollTo = originalScrollTo;
    document.documentElement.scrollTop = 0;
    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: originalInnerHeight,
    });
    vi.restoreAllMocks();
  });

  it('is absent at the top', async () => {
    await setUp();

    expect(button()).toBeNull();
    expect(document.querySelector('app-back-to-top')?.children).toHaveLength(0);
  });

  it('stays absent at exactly one screen', async () => {
    await setUp();

    scroll(document.documentElement, window.innerHeight);
    await fixture.whenStable();

    expect(button()).toBeNull();
  });

  it('appears past one screen of the document', async () => {
    await setUp();

    await scrollPast();

    expect(button()?.textContent?.trim()).toBe('بازگشت به بالا');
    expect(button()?.type).toBe('button');
  });

  it('appears past one screen of the inner scroller', async () => {
    await setUp();

    scroll(scroller(), window.innerHeight + 1);
    await fixture.whenStable();

    expect(button()).not.toBeNull();
  });

  // What a pinned action bar (`styles/_pinned-actions.scss`) reads to rise above this one.
  it('marks its host while it shows, and only then', async () => {
    await setUp();
    const host = document.querySelector('app-back-to-top') as HTMLElement;
    expect(host.classList).not.toContain('back-to-top--shown');

    await scrollPast();
    expect(host.classList).toContain('back-to-top--shown');

    scroll(document.documentElement, 10);
    await fixture.whenStable();
    expect(host.classList).not.toContain('back-to-top--shown');
  });

  it('disappears back within one screen', async () => {
    await setUp();
    await scrollPast();

    scroll(document.documentElement, 10);
    await fixture.whenStable();

    expect(button()).toBeNull();
  });

  it('returns both scrollers to the top', async () => {
    await setUp();
    await scrollPast();

    button()?.click();
    await fixture.whenStable();

    const targets = scrollTo.mock.contexts;
    expect(targets).toContain(document.documentElement);
    expect(targets).toContain(scroller());
    expect(scrollTo.mock.calls).toEqual([
      [{ top: 0, behavior: 'smooth' }],
      [{ top: 0, behavior: 'smooth' }],
    ]);
  });

  it('jumps under reduced motion', async () => {
    await setUp({ reducedMotion: true });
    await scrollPast();

    button()?.click();
    await fixture.whenStable();

    expect(scrollTo.mock.calls).toEqual([
      [{ top: 0, behavior: 'instant' }],
      [{ top: 0, behavior: 'instant' }],
    ]);
  });

  it('hands focus to the page', async () => {
    await setUp();
    const main = document.querySelector('main') as HTMLElement;
    const focus = vi.spyOn(main, 'focus');
    await scrollPast();

    button()?.click();
    await fixture.whenStable();

    expect(document.activeElement).toBe(main);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });

  it('checks again after a navigation', async () => {
    await setUp();
    await scrollPast();

    document.documentElement.scrollTop = 0;
    await TestBed.inject(Router).navigateByUrl('/other');
    await fixture.whenStable();

    expect(button()).toBeNull();
  });

  it('checks again on resize', async () => {
    await setUp();
    await scrollPast();

    Object.defineProperty(window, 'innerHeight', {
      configurable: true,
      value: document.documentElement.scrollTop + 1,
    });
    window.dispatchEvent(new Event('resize'));
    await fixture.whenStable();

    expect(button()).toBeNull();
  });
});
