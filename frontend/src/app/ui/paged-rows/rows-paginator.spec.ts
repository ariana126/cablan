import { Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { describe, expect, it } from 'vitest';

import { PagedRows } from './paged-rows';
import { RowsPaginator } from './rows-paginator';

@Component({
  imports: [RowsPaginator],
  template: `<app-rows-paginator [rows]="paged" />`,
})
class Host {
  readonly rows = signal<readonly number[]>([]);
  readonly paged = new PagedRows(this.rows);
}

async function render(count: number) {
  const fixture = TestBed.createComponent(Host);
  fixture.componentInstance.rows.set(Array.from({ length: count }, (_, index) => index + 1));
  await fixture.whenStable();
  return { fixture, root: fixture.nativeElement as HTMLElement };
}

describe('RowsPaginator', () => {
  it('draws nothing for 10 rows', async () => {
    const { root } = await render(10);

    expect(root.querySelector('mat-paginator')).toBeNull();
  });

  it('draws a paginator for 25 rows', async () => {
    const { root } = await render(25);

    expect(root.querySelector('mat-paginator')).not.toBeNull();
  });

  it('turns the page when its next button is clicked', async () => {
    const { fixture, root } = await render(25);

    root.querySelector<HTMLButtonElement>('button.mat-mdc-paginator-navigation-next')?.click();
    await fixture.whenStable();

    expect(fixture.componentInstance.paged.pageRows()).toEqual([21, 22, 23, 24, 25]);
  });
});
