import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import {
  ListBarStickiness,
  SheetHandle,
  StuckSheet,
} from '../list-bar-stickiness/list-bar-stickiness';
import { DataSheet } from './data-sheet';

@Component({
  imports: [DataSheet],
  template: `
    <app-data-sheet [heading]="heading" [count]="count" [loading]="loading">
      <input sheetSearch aria-label="جستجو" />
      <button sheetFilters type="button">برند</button>
      <button sheetActions type="button">افزودن</button>
      <div sheetChips>چیپ</div>
      <table>
        <thead>
          <tr>
            <th>ستون</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>سلول</td>
          </tr>
        </tbody>
      </table>
      <div sheetFooter>پایین</div>
    </app-data-sheet>
  `,
})
class Host {
  heading = 'فهرست آنالیزها';
  count: number | null = 3;
  loading = false;
}

async function render(setUp: (host: Host) => void = () => undefined) {
  const fixture = TestBed.createComponent(Host);
  setUp(fixture.componentInstance);
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('DataSheet', () => {
  it('is a region named by its heading', async () => {
    const root = await render();

    const section = root.querySelector('section');
    const heading = root.querySelector('h2');
    expect(heading?.textContent?.trim()).toBe('فهرست آنالیزها');
    expect(section?.getAttribute('aria-labelledby')).toBe(heading?.id);
  });

  it('gives two sheets on one page different heading ids', async () => {
    const first = TestBed.createComponent(Host);
    const second = TestBed.createComponent(Host);
    await first.whenStable();
    await second.whenStable();

    expect(first.nativeElement.querySelector('h2').id).not.toBe(
      second.nativeElement.querySelector('h2').id,
    );
  });

  it('announces the result count in Persian digits as a status', async () => {
    const root = await render();

    const status = root.querySelector('[role="status"]');
    expect(status?.textContent?.trim()).toBe('۳ نتیجه');
  });

  it('shows no count while the count is unknown', async () => {
    const root = await render((host) => (host.count = null));

    expect(root.querySelector('[role="status"]')).toBeNull();
  });

  it('names the progress bar after what is loading, when the page says', async () => {
    const fixture = TestBed.createComponent(DataSheet);
    fixture.componentRef.setInput('heading', 'فهرست');
    fixture.componentRef.setInput('loading', true);
    fixture.componentRef.setInput('loadingLabel', 'در حال بارگذاری فهرست آنالیز های روزانه');
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement)
        .querySelector('[role="progressbar"]')
        ?.getAttribute('aria-label'),
    ).toBe('در حال بارگذاری فهرست آنالیز های روزانه');
  });

  it('shows a progress bar only while loading', async () => {
    const idle = await render();
    const busy = await render((host) => (host.loading = true));

    expect(idle.querySelector('[role="progressbar"]')).toBeNull();
    expect(busy.querySelector('[role="progressbar"]')).not.toBeNull();
  });

  it('projects search, filters, chips, the table and the footer', async () => {
    const root = await render();

    expect(root.querySelector('input[aria-label="جستجو"]')).not.toBeNull();
    expect(root.textContent).toContain('برند');
    expect(root.textContent).toContain('چیپ');
    expect(root.textContent).toContain('سلول');
    expect(root.textContent).toContain('پایین');
  });

  it('puts its actions in the title bar, after the filters', async () => {
    const root = await render();

    const bar = root.querySelector('.data-sheet__bar');
    const action = bar?.querySelector('.data-sheet__actions button');
    expect(action?.textContent?.trim()).toBe('افزودن');
    const filter = bar?.querySelector('.data-sheet__filters button');
    expect(
      filter!.compareDocumentPosition(action!) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('keeps the table in a scrolling body so a wide table scrolls inside the frame', async () => {
    const root = await render();

    expect(root.querySelector('.data-sheet__body table')).not.toBeNull();
  });

  it('folds its table into labelled cards on a narrow screen, each cell named by its column', async () => {
    const root = await render();
    // The labels are written by a MutationObserver-backed pass after the first render.
    await new Promise<void>((resolve) => setTimeout(resolve));

    expect(root.querySelector('.data-sheet__body')?.classList).toContain('stacked-table');
    expect(root.querySelector('tbody td')?.getAttribute('data-label')).toBe('ستون');
  });
});

describe('DataSheet under the app bar', () => {
  /** Says which sheet is stuck, in place of the measuring jsdom can't do. */
  class FakeStickiness {
    readonly registered: SheetHandle[] = [];
    readonly stuck = signal<StuckSheet | null>(null);
    readonly actionsSize = signal<{ inlineSize: number; blockSize: number } | null>(null);

    registerSheet(handle: SheetHandle): () => void {
      this.registered.push(handle);
      return () => this.registered.splice(this.registered.indexOf(handle), 1);
    }

    stick(handle: SheetHandle, placement: StuckSheet['placement']): void {
      this.actionsSize.set(placement === 'none' ? null : { inlineSize: 300, blockSize: 40 });
      this.stuck.set({
        handle,
        placement,
        inlineStart: 20,
        inlineEnd: 300,
        inlineSize: 960,
        naturalBarHeight: 60,
        bandHeight: 60,
        actionsOffset: 12,
      });
    }
  }

  async function renderStickable() {
    const stickiness = new FakeStickiness();
    TestBed.configureTestingModule({
      providers: [{ provide: ListBarStickiness, useValue: stickiness }],
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, stickiness, sheet: root.querySelector<HTMLElement>('app-data-sheet')! };
  }

  it('offers its frame and its bar for as long as it lives', async () => {
    const { fixture, stickiness, sheet } = await renderStickable();

    expect(stickiness.registered).toEqual([
      { section: sheet.querySelector('section'), bar: sheet.querySelector('.data-sheet__bar') },
    ]);

    fixture.destroy();
    expect(stickiness.registered).toEqual([]);
  });

  it('puts its bar where the band is, keeping the room it left', async () => {
    const { fixture, stickiness, sheet } = await renderStickable();
    stickiness.stick(stickiness.registered[0], 'none');
    await fixture.whenStable();

    expect(sheet.classList).toContain('data-sheet--bar-stuck');
    expect(sheet.style.getPropertyValue('--data-sheet-stuck-inline-start')).toBe('20px');
    expect(sheet.style.getPropertyValue('--data-sheet-stuck-inline-size')).toBe('960px');
    expect(sheet.style.getPropertyValue('--data-sheet-bar-room')).toBe('60px');
    expect(sheet.style.getPropertyValue('--data-sheet-actions-room')).toBe('0px');
    expect(sheet.style.getPropertyValue('--data-sheet-actions-line')).toBe('0px');

    stickiness.stuck.set(null);
    await fixture.whenStable();
    expect(sheet.classList).not.toContain('data-sheet--bar-stuck');
    expect(sheet.getAttribute('style') ?? '').toBe('');
  });

  it('leaves the page’s actions the end of its line', async () => {
    const { fixture, stickiness, sheet } = await renderStickable();
    stickiness.stick(stickiness.registered[0], 'beside');
    await fixture.whenStable();

    expect(sheet.style.getPropertyValue('--data-sheet-actions-room')).toBe(
      'calc(300px + var(--cablan-space-2))',
    );
    expect(sheet.style.getPropertyValue('--data-sheet-actions-line')).toBe('0px');
    expect(sheet.style.getPropertyValue('--data-sheet-actions-height')).toBe('40px');
  });

  it('makes its first line tall enough for actions that share it', async () => {
    const { fixture, stickiness, sheet } = await renderStickable();
    stickiness.stick(stickiness.registered[0], 'first-line');
    await fixture.whenStable();

    expect(sheet.style.getPropertyValue('--data-sheet-actions-height')).toBe('40px');
    expect(sheet.style.getPropertyValue('--data-sheet-actions-room')).toBe('0px');
    expect(sheet.style.getPropertyValue('--data-sheet-actions-line')).toBe('0px');
  });

  it('leaves them a line above its own when they are given one', async () => {
    const { fixture, stickiness, sheet } = await renderStickable();
    stickiness.stick(stickiness.registered[0], 'above');
    await fixture.whenStable();

    expect(sheet.style.getPropertyValue('--data-sheet-actions-room')).toBe('0px');
    expect(sheet.style.getPropertyValue('--data-sheet-actions-line')).toBe(
      'calc(40px + var(--cablan-space-2))',
    );
    expect(sheet.style.getPropertyValue('--data-sheet-actions-height')).toBe('0px');
  });

  it('stays as it is while another sheet is stuck', async () => {
    const { fixture, stickiness, sheet } = await renderStickable();
    stickiness.stick(
      { section: document.createElement('section'), bar: document.createElement('div') },
      'none',
    );
    await fixture.whenStable();

    expect(sheet.classList).not.toContain('data-sheet--bar-stuck');
  });
});
