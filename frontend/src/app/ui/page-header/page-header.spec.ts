import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { ListBarStickiness, StuckSheet } from '../list-bar-stickiness/list-bar-stickiness';
import { PageHeader } from './page-header';

@Component({
  imports: [PageHeader],
  template: `
    <app-page-header
      [heading]="heading"
      [description]="description"
      [descriptionDetail]="descriptionDetail"
    >
      <button pageHeaderActions type="button">افزودن</button>
    </app-page-header>
  `,
})
class Host {
  heading = 'آنالیز های روزانه';
  description: string | undefined = undefined;
  descriptionDetail: string | undefined = undefined;
}

async function render(description?: string, descriptionDetail?: string): Promise<HTMLElement> {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.description = description;
  fixture.componentInstance.descriptionDetail = descriptionDetail;
  await fixture.whenStable();
  return fixture.nativeElement as HTMLElement;
}

describe('PageHeader', () => {
  it('renders the page title as the one level-one heading', async () => {
    const root = await render();

    const headings = root.querySelectorAll('h1');
    expect(headings).toHaveLength(1);
    expect(headings[0].textContent?.trim()).toBe('آنالیز های روزانه');
  });

  it('renders no description line when none is given', async () => {
    const root = await render();

    expect(root.querySelector('p')).toBeNull();
  });

  it('renders the description under the title when given', async () => {
    const root = await render('ثبت و بررسی وزن مواد اولیه');

    expect(root.querySelector('p')?.textContent?.trim()).toBe('ثبت و بررسی وزن مواد اولیه');
  });

  // The detail is the part of the description that steps aside on a phone (`page-header.scss`):
  // on a desktop the two read as the one sentence they always were.
  it('renders the description detail right after the description, in the same paragraph', async () => {
    const root = await render('الف', '؛ ب');

    const paragraph = root.querySelector('p.page-header__description');
    expect(paragraph?.textContent).toBe('الف؛ ب');
    const details = paragraph?.querySelectorAll('span.page-header__description-detail');
    expect(details).toHaveLength(1);
    expect(details?.[0].textContent).toBe('؛ ب');
  });

  it('renders no detail span without a detail', async () => {
    const root = await render('الف');

    expect(root.querySelector('.page-header__description-detail')).toBeNull();
  });

  it('projects the page actions', async () => {
    const root = await render();

    expect(root.querySelector('button')?.textContent?.trim()).toBe('افزودن');
  });
});

describe('PageHeader over a stuck list bar', () => {
  /** Says what is stuck and how big the actions are, in place of the measuring jsdom can't do. */
  class FakeStickiness {
    readonly registered: HTMLElement[] = [];
    readonly stuck = signal<StuckSheet | null>(null);
    readonly actionsSize = signal<{ inlineSize: number; blockSize: number } | null>(null);

    registerActions(element: HTMLElement): () => void {
      this.registered.push(element);
      return () => this.registered.splice(this.registered.indexOf(element), 1);
    }
  }

  const stuckSheet: StuckSheet = {
    handle: { section: document.createElement('section'), bar: document.createElement('div') },
    placement: 'beside',
    inlineStart: 20,
    inlineEnd: 300,
    inlineSize: 960,
    naturalBarHeight: 60,
    bandHeight: 60,
    actionsOffset: 12,
  };

  async function renderRaisable() {
    const stickiness = new FakeStickiness();
    TestBed.configureTestingModule({
      providers: [{ provide: ListBarStickiness, useValue: stickiness }],
    });
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    const root = fixture.nativeElement as HTMLElement;
    return { fixture, stickiness, header: root.querySelector<HTMLElement>('app-page-header')! };
  }

  it('offers its actions row for as long as it lives', async () => {
    const { fixture, stickiness, header } = await renderRaisable();

    expect(stickiness.registered).toEqual([header.querySelector('.page-header__actions')]);

    fixture.destroy();
    expect(stickiness.registered).toEqual([]);
  });

  it('raises its actions into the band, holding their place in the header', async () => {
    const { fixture, stickiness, header } = await renderRaisable();
    stickiness.actionsSize.set({ inlineSize: 310, blockSize: 40 });
    expect(header.classList).not.toContain('page-header--actions-raised');

    stickiness.stuck.set(stuckSheet);
    await fixture.whenStable();

    expect(header.classList).toContain('page-header--actions-raised');
    const variable = (name: string) => header.style.getPropertyValue(name);
    expect(variable('--page-header-raised-inline-end')).toBe('calc(300px + var(--cablan-space-4))');
    expect(variable('--page-header-raised-block-start')).toBe(
      'calc(var(--cablan-app-bar-height) + 12px)',
    );
    expect(variable('--page-header-raised-max-inline-size')).toBe(
      'calc(960px - 2 * var(--cablan-space-4))',
    );
    expect(variable('--page-header-actions-inline-size')).toBe('310px');
    expect(variable('--page-header-actions-block-size')).toBe('40px');
  });

  it('lowers them again once nothing is stuck', async () => {
    const { fixture, stickiness, header } = await renderRaisable();
    stickiness.actionsSize.set({ inlineSize: 310, blockSize: 40 });
    stickiness.stuck.set(stuckSheet);
    await fixture.whenStable();

    stickiness.stuck.set(null);
    await fixture.whenStable();

    expect(header.classList).not.toContain('page-header--actions-raised');
    expect(header.getAttribute('style') ?? '').toBe('');
  });

  it('raises nothing on a page without actions', async () => {
    const { fixture, stickiness, header } = await renderRaisable();
    stickiness.stuck.set({ ...stuckSheet, placement: 'none' });
    await fixture.whenStable();

    expect(header.classList).not.toContain('page-header--actions-raised');
  });
});
