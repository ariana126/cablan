import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { PagedRows } from './paged-rows';

/** The numbers `from`…`to`, both included. */
const range = (from: number, to: number): number[] =>
  Array.from({ length: to - from + 1 }, (_, index) => from + index);

function pagedOf(rows: readonly number[]) {
  const source = signal<readonly number[]>(rows);
  const query = signal('');
  const paged = new PagedRows(source, query);
  const go = (index: number, size = 20) =>
    paged.onPage({ pageIndex: index, pageSize: size, length: 0 });
  return { source, query, paged, go };
}

describe('PagedRows', () => {
  it('offers 10, 20 and 50 rows a page, starting at 20', () => {
    const { paged } = pagedOf(range(1, 45));

    expect(paged.pageSizes).toEqual([10, 20, 50]);
    expect(paged.pageSize()).toBe(20);
  });

  it('shows the first 20 in the order given', () => {
    const { paged } = pagedOf(range(1, 45));

    expect(paged.pageRows()).toEqual(range(1, 20));
    expect(paged.length()).toBe(45);
  });

  it('shows the rest on the last page', () => {
    const { paged, go } = pagedOf(range(1, 45));

    go(2);

    expect(paged.pageRows()).toEqual(range(41, 45));
  });

  it('changes how many it shows', () => {
    const { paged, go } = pagedOf(range(1, 45));

    go(0, 50);

    expect(paged.pageRows()).toEqual(range(1, 45));
  });

  it('needs no paginator for 10 rows, but does for 11', () => {
    const { source, paged } = pagedOf(range(1, 10));

    expect(paged.paged()).toBe(false);

    source.set(range(1, 11));

    expect(paged.paged()).toBe(true);
  });

  it('returns to the first page when the search changes', () => {
    const { query, paged, go } = pagedOf(range(1, 45));
    go(1);

    query.set('۱');

    expect(paged.pageIndex()).toBe(0);
  });

  it('keeps the page size when the search changes', () => {
    const { query, paged, go } = pagedOf(range(1, 45));
    go(1, 10);

    query.set('۱');

    expect(paged.pageSize()).toBe(10);
  });

  it('keeps the page when the rows are read again', () => {
    const { source, paged, go } = pagedOf(range(1, 45));
    go(1);

    source.set(range(1, 45));

    expect(paged.pageIndex()).toBe(1);
    expect(paged.pageRows()).toEqual(range(21, 40));
  });

  it('falls back to the last page left', () => {
    const { source, paged, go } = pagedOf(range(1, 21));
    go(1);

    source.set(range(1, 20));

    expect(paged.pageIndex()).toBe(0);
    expect(paged.pageRows()).toHaveLength(20);
  });

  it('has one empty page for no rows', () => {
    const { paged } = pagedOf([]);

    expect(paged.pageIndex()).toBe(0);
    expect(paged.pageRows()).toEqual([]);
  });

  it('starts with the size it is given', () => {
    const paged = new PagedRows(signal<readonly number[]>(range(1, 25)), signal(''), 10);

    expect(paged.pageSize()).toBe(10);
    expect(paged.pageRows()).toEqual(range(1, 10));
  });

  it('never restarts without something to restart on', () => {
    const source = signal<readonly number[]>(range(1, 45));
    const paged = new PagedRows(source);
    paged.onPage({ pageIndex: 1, pageSize: 20, length: 45 });

    source.set(range(1, 45));

    expect(paged.pageIndex()).toBe(1);
  });
});
