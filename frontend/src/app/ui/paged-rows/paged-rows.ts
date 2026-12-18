import { computed, linkedSignal, signal, Signal, WritableSignal } from '@angular/core';
import { PageEvent } from '@angular/material/paginator';

/** The page sizes offered, the second being where a list starts unless told otherwise. */
const PAGE_SIZES: readonly number[] = [10, 20, 50];

/**
 * The page of a list that is already whole in the browser (issue #156): give it the rows after the
 * search and filters, and the signal of what they were filtered by; draw `pageRows()`, and put
 * `app-rows-paginator` beside the table.
 *
 * A changed search or filter (`restartOn`) starts again from the first page; rows read again under
 * the same search keep the page, so a visitor who edits a row on page 3 is still on page 3 once the
 * list has been read again. If that page no longer exists (its only row was deleted), the last one
 * that does is shown. That is where it differs from the QC dashboard's `TableView`, which starts
 * over on any new rows, since a new answer there means new filters.
 *
 * A list starts at 20 rows a page; one that shares its page with others (the technical dashboard's
 * short tables, issue #159) passes `initialPageSize` to start smaller.
 */
export class PagedRows<T> {
  readonly pageSizes = PAGE_SIZES;

  /** Every row, not only the page's: what the paginator counts. */
  readonly length = computed(() => this.rows().length);

  readonly pageSize: WritableSignal<number>;

  /** The page asked for. Only `restartOn` is its source — the rows must not be, or an edit would
   * send the visitor back to the first page. */
  private readonly requestedPage: WritableSignal<number>;

  /** The page asked for, or the last one that still exists. */
  readonly pageIndex = computed(() => {
    const lastPage = Math.max(0, Math.ceil(this.length() / this.pageSize()) - 1);
    return Math.min(this.requestedPage(), lastPage);
  });

  readonly pageRows = computed(() => {
    const start = this.pageIndex() * this.pageSize();
    return this.rows().slice(start, start + this.pageSize());
  });

  /** Whether there are more rows than the smallest page — otherwise a paginator says nothing. */
  readonly paged = computed(() => this.length() > PAGE_SIZES[0]);

  constructor(
    private readonly rows: Signal<readonly T[]>,
    restartOn: Signal<unknown> = signal(undefined),
    initialPageSize = PAGE_SIZES[1],
  ) {
    this.pageSize = signal(initialPageSize);
    this.requestedPage = linkedSignal({ source: restartOn, computation: () => 0 });
  }

  onPage(event: PageEvent): void {
    this.pageSize.set(event.pageSize);
    this.requestedPage.set(event.pageIndex);
  }
}
