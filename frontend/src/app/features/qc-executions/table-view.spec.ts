import { signal } from '@angular/core';
import { describe, expect, it } from 'vitest';

import { TableView } from './table-view';

interface Row {
  readonly name: string;
  readonly count: number;
  readonly last: string | null;
}

const ROWS: readonly Row[] = [
  { name: 'بریدر', count: 1, last: null },
  { name: 'اکسترودر', count: 3, last: '2026-09-23T07:00:00.000Z' },
  { name: 'تندم', count: 2, last: '2026-09-23T05:00:00.000Z' },
];

const viewOf = (rows = signal<readonly Row[]>(ROWS)) =>
  new TableView<Row>(rows, (row, column) => row[column as keyof Row], [2, 10]);

const names = (rows: readonly Row[]) => rows.map((row) => row.name);

describe('TableView', () => {
  it('keeps the given order until a column is sorted', () => {
    expect(names(viewOf().rows())).toEqual(['بریدر', 'اکسترودر', 'تندم']);
  });

  it('sorts numbers both ways', () => {
    const view = viewOf();

    view.onSort({ active: 'count', direction: 'desc' });
    expect(names(view.rows())).toEqual(['اکسترودر', 'تندم', 'بریدر']);

    view.onSort({ active: 'count', direction: 'asc' });
    expect(names(view.rows())).toEqual(['بریدر', 'تندم', 'اکسترودر']);
  });

  it('sorts text in Persian order', () => {
    const view = viewOf();

    view.onSort({ active: 'name', direction: 'asc' });

    expect(names(view.rows())).toEqual(['اکسترودر', 'بریدر', 'تندم']);
  });

  it('puts missing values last whichever way the column is sorted', () => {
    const view = viewOf();

    view.onSort({ active: 'last', direction: 'asc' });
    expect(names(view.rows())).toEqual(['تندم', 'اکسترودر', 'بریدر']);

    view.onSort({ active: 'last', direction: 'desc' });
    expect(names(view.rows())).toEqual(['اکسترودر', 'تندم', 'بریدر']);
  });

  it('returns to the given order when the sort is cleared', () => {
    const view = viewOf();

    view.onSort({ active: 'count', direction: 'desc' });
    view.onSort({ active: 'count', direction: '' });

    expect(names(view.rows())).toEqual(['بریدر', 'اکسترودر', 'تندم']);
  });

  it('pages the sorted rows', () => {
    const view = viewOf();
    view.onSort({ active: 'count', direction: 'desc' });

    expect(names(view.pageRows())).toEqual(['اکسترودر', 'تندم']);

    view.onPage({ pageIndex: 1, pageSize: 2, length: 3 });
    expect(names(view.pageRows())).toEqual(['بریدر']);
  });

  it('starts again from the first page on a new sort or new rows', () => {
    const rows = signal<readonly Row[]>(ROWS);
    const view = viewOf(rows);

    view.onPage({ pageIndex: 1, pageSize: 2, length: 3 });
    view.onSort({ active: 'name', direction: 'asc' });
    expect(view.pageIndex()).toBe(0);

    view.onPage({ pageIndex: 1, pageSize: 2, length: 3 });
    rows.set([...ROWS]);
    expect(view.pageIndex()).toBe(0);
  });

  it('says whether the rows need a paginator at all', () => {
    const rows = signal<readonly Row[]>(ROWS.slice(0, 2));
    const view = viewOf(rows);

    expect(view.paged()).toBe(false);

    rows.set(ROWS);
    expect(view.paged()).toBe(true);
  });
});
