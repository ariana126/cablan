import { computed, linkedSignal, signal, Signal, WritableSignal } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';
import { Sort } from '@angular/material/sort';

/** What a column sorts by: a number, text, or nothing (shown last either way). */
export type SortValue = string | number | null;

const NO_SORT: Sort = { active: '', direction: '' };

/** The rows in `sort`'s order: text in Persian collation, a missing value always last; stable. */
export function sortRows<T>(
  rows: readonly T[],
  sort: Sort,
  valueOf: (row: T, column: string) => SortValue,
): readonly T[] {
  if (sort.direction === '' || sort.active === '') {
    return rows;
  }
  const sign = sort.direction === 'asc' ? 1 : -1;
  return [...rows].sort((a, b) => {
    const left = valueOf(a, sort.active);
    const right = valueOf(b, sort.active);
    if (left === null || right === null) {
      return left === right ? 0 : left === null ? 1 : -1;
    }
    const order =
      typeof left === 'number' && typeof right === 'number'
        ? left - right
        : String(left).localeCompare(String(right), 'fa');
    return sign * order;
  });
}

/**
 * One table's sort and page over rows it is given (issue #145's tables): `matSort`'s choice and
 * `mat-paginator`'s page, both in the browser, since one dashboard answer already holds every row.
 * A new sort or new rows (a new answer, i.e. new filters) start again from the first page.
 */
export class TableView<T> {
  readonly sort = signal<Sort>(NO_SORT);
  readonly pageSize: WritableSignal<number>;

  readonly rows = computed(() => sortRows(this.source(), this.sort(), this.valueOf));

  private readonly requestedPage = linkedSignal({
    source: () => ({ sort: this.sort(), rows: this.source() }),
    computation: () => 0,
  });

  /** The page asked for, or the last one that still exists. */
  readonly pageIndex = computed(() => {
    const lastPage = Math.max(0, Math.ceil(this.rows().length / this.pageSize()) - 1);
    return Math.min(this.requestedPage(), lastPage);
  });

  readonly pageRows = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.rows().slice(start, start + this.pageSize());
  });

  /** Whether there are more rows than the smallest page — otherwise a paginator says nothing. */
  readonly paged = computed(() => this.rows().length > this.pageSizes[0]);

  constructor(
    private readonly source: Signal<readonly T[]>,
    private readonly valueOf: (row: T, column: string) => SortValue,
    readonly pageSizes: readonly number[] = [10, 25, 50],
  ) {
    this.pageSize = signal(pageSizes[0]);
  }

  onSort(sort: Sort): void {
    this.sort.set(sort);
  }

  onPage(event: PageEvent): void {
    this.pageSize.set(event.pageSize);
    this.requestedPage.set(event.pageIndex);
  }
}
