import { BreakpointObserver } from '@angular/cdk/layout';
import { Directionality } from '@angular/cdk/bidi';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { BehaviorSubject } from 'rxjs';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ListBarStickiness, SheetHandle } from './list-bar-stickiness';

const BAND_VARIABLE = '--cablan-stuck-band-height';

interface Box {
  top: number;
  bottom: number;
  left: number;
  right: number;
}

/** jsdom has no layout: an element here is wherever its box says, and the box can be moved. */
function place(element: HTMLElement, box: Box): void {
  element.getBoundingClientRect = () =>
    ({ ...box, width: box.right - box.left, height: box.bottom - box.top }) as DOMRect;
}

describe('ListBarStickiness', () => {
  let main: HTMLElement;
  let wide: BehaviorSubject<{ matches: boolean }>;
  let frames: FrameRequestCallback[];
  let resized: (() => void)[];
  let stickiness: ListBarStickiness;

  beforeEach(() => {
    main = document.body.appendChild(document.createElement('main'));
    wide = new BehaviorSubject<{ matches: boolean }>({ matches: true });
    frames = [];
    resized = [];
    vi.stubGlobal('requestAnimationFrame', (run: FrameRequestCallback) => frames.push(run));
    vi.stubGlobal('cancelAnimationFrame', () => (frames = []));
    vi.stubGlobal(
      'ResizeObserver',
      class {
        readonly observe = vi.fn();
        readonly unobserve = vi.fn();
        readonly disconnect = vi.fn();

        constructor(notify: () => void) {
          resized.push(notify);
        }
      },
    );
    vi.spyOn(document.documentElement, 'clientWidth', 'get').mockReturnValue(1280);
    TestBed.configureTestingModule({
      providers: [
        { provide: BreakpointObserver, useValue: { observe: () => wide } },
        { provide: Directionality, useValue: { value: 'rtl', valueSignal: signal('rtl') } },
      ],
    });
    stickiness = TestBed.inject(ListBarStickiness);
  });

  afterEach(() => {
    main.remove();
    document.documentElement.style.removeProperty(BAND_VARIABLE);
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function nextFrame(): void {
    frames.splice(0).forEach((run) => run(0));
  }

  function scroll(): void {
    document.dispatchEvent(new Event('scroll'));
    nextFrame();
  }

  function addSheet(box: Partial<Box> = {}, parent: HTMLElement = main): SheetHandle {
    const section = parent.appendChild(document.createElement('section'));
    const bar = section.appendChild(document.createElement('div'));
    const title = bar.appendChild(document.createElement('h2'));
    place(section, { top: 10, bottom: 1500, left: 300, right: 1260, ...box });
    place(bar, { top: 10, bottom: 70, left: 300, right: 1260 });
    place(title, { top: 10, bottom: 70, left: 1060, right: 1260 });
    return { section, bar };
  }

  function addActions(width: number, height = 40): HTMLElement {
    const actions = main.appendChild(document.createElement('div'));
    place(actions, { top: 0, bottom: height, left: 0, right: width });
    return actions;
  }

  const bandVariable = () => document.documentElement.style.getPropertyValue(BAND_VARIABLE);

  it('sticks the sheet that passed under the app bar, placed from the reading direction’s edges', () => {
    const handle = addSheet();
    stickiness.registerSheet(handle);
    nextFrame();

    expect(stickiness.stuck()).toMatchObject({
      handle,
      inlineStart: 20,
      inlineEnd: 300,
      inlineSize: 960,
      naturalBarHeight: 60,
    });
    expect(stickiness.bandHeight()).toBe(60);
  });

  it('keeps focus clear of the band while it is there, and only then', () => {
    const handle = addSheet();
    stickiness.registerSheet(handle);
    nextFrame();
    expect(bandVariable()).toBe('60px');

    place(handle.section, { top: 200, bottom: 1700, left: 300, right: 1260 });
    scroll();

    expect(stickiness.stuck()).toBeNull();
    expect(bandVariable()).toBe('');
  });

  it('leaves nothing behind when the page with the stuck sheet goes', () => {
    const unregister = stickiness.registerSheet(addSheet());
    nextFrame();

    unregister();

    expect(stickiness.stuck()).toBeNull();
    expect(bandVariable()).toBe('');
  });

  it('sticks nothing on a narrow screen', () => {
    wide.next({ matches: false });
    stickiness.registerSheet(addSheet());
    scroll();

    expect(stickiness.stuck()).toBeNull();
    expect(bandVariable()).toBe('');
  });

  it('lets go as soon as the screen gets narrow, and picks up again when it widens', () => {
    stickiness.registerSheet(addSheet());
    nextFrame();

    wide.next({ matches: false });
    expect(stickiness.stuck()).toBeNull();
    expect(bandVariable()).toBe('');

    wide.next({ matches: true });
    nextFrame();
    expect(stickiness.stuck()).not.toBeNull();
  });

  it('never sticks a sheet outside the page, in a dialog', () => {
    const dialog = document.body.appendChild(document.createElement('div'));
    stickiness.registerSheet(addSheet({}, dialog));
    scroll();

    expect(stickiness.stuck()).toBeNull();
    dialog.remove();
  });

  it('sticks a sheet that joins the page after it registered, as in a tab opened later', () => {
    const handle = addSheet();
    handle.section.remove();
    stickiness.registerSheet(handle);
    nextFrame();
    expect(stickiness.stuck()).toBeNull();

    main.append(handle.section);
    resized.forEach((notify) => notify());
    nextFrame();
    expect(stickiness.stuck()?.handle).toBe(handle);
  });

  it('follows the sheet when it is resized while stuck: the menu closed', () => {
    const handle = addSheet();
    stickiness.registerSheet(handle);
    nextFrame();

    place(handle.section, { top: 10, bottom: 1500, left: 60, right: 1260 });
    resized.forEach((notify) => notify());
    nextFrame();

    expect(stickiness.stuck()).toMatchObject({ inlineEnd: 60, inlineSize: 1200 });
  });

  it('measures the room to keep again when the bar’s contents wrap while stuck', () => {
    const handle = addSheet();
    stickiness.registerSheet(handle);
    nextFrame();

    const wrapped = handle.bar.appendChild(document.createElement('div'));
    place(wrapped, { top: 78, bottom: 118, left: 300, right: 1260 });
    resized.forEach((notify) => notify());
    nextFrame();

    // 60 and 40, without the gap between: jsdom knows no stylesheet.
    expect(stickiness.stuck()?.naturalBarHeight).toBe(100);
    expect(bandVariable()).toBe('100px');
  });

  it('finds the room left at the end of a wrapped bar’s first line', () => {
    const handle = addSheet();
    const filters = handle.bar.appendChild(document.createElement('div'));
    place(filters, { top: 78, bottom: 118, left: 300, right: 1260 });
    stickiness.registerSheet(handle);
    // The title takes 200px of the 960.
    stickiness.registerActions(addActions(700));
    nextFrame();
    expect(stickiness.stuck()?.placement).toBe('first-line');

    stickiness.registerActions(addActions(800));
    nextFrame();
    expect(stickiness.stuck()?.placement).toBe('above');
  });

  it('has the page’s actions join the band, and leave it, whenever they come and go', () => {
    const actions = addActions(0, 0);
    stickiness.registerSheet(addSheet());
    stickiness.registerActions(actions);
    nextFrame();
    expect(stickiness.actionsSize()).toBeNull();
    expect(stickiness.stuck()?.placement).toBe('none');

    place(actions, { top: 0, bottom: 40, left: 0, right: 300 });
    resized.forEach((notify) => notify());
    nextFrame();
    expect(stickiness.actionsSize()).toEqual({ inlineSize: 300, blockSize: 40 });
    expect(stickiness.stuck()?.placement).toBe('beside');

    place(actions, { top: 0, bottom: 0, left: 0, right: 0 });
    resized.forEach((notify) => notify());
    nextFrame();
    expect(stickiness.actionsSize()).toBeNull();
    expect(stickiness.stuck()?.placement).toBe('none');
  });

  it('forgets the actions of a page that is gone', () => {
    stickiness.registerSheet(addSheet());
    const unregister = stickiness.registerActions(addActions(300));
    nextFrame();
    expect(stickiness.actionsSize()).not.toBeNull();

    unregister();
    nextFrame();

    expect(stickiness.actionsSize()).toBeNull();
    expect(stickiness.stuck()?.placement).toBe('none');
  });

  it('gives wide actions a line above the bar, and counts it in the band', () => {
    stickiness.registerSheet(addSheet());
    stickiness.registerActions(addActions(800));
    nextFrame();

    expect(stickiness.stuck()).toMatchObject({ placement: 'above', naturalBarHeight: 60 });
    expect(bandVariable()).toBe('100px');
  });

  it('reads once per frame however often the page scrolls', () => {
    const handle = addSheet();
    stickiness.registerSheet(handle);
    nextFrame();
    const reading = vi.spyOn(handle.section, 'getBoundingClientRect');

    document.dispatchEvent(new Event('scroll'));
    document.dispatchEvent(new Event('scroll'));
    nextFrame();

    expect(reading).toHaveBeenCalledTimes(1);
  });
});
