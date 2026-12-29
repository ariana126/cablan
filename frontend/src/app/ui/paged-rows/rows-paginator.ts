import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { MatPaginator, MatPaginatorIntl } from '@angular/material/paginator';

import { PersianPaginatorIntl } from '../../core/material/persian-paginator-intl';
import { PagedRows } from './paged-rows';

/**
 * Material's paginator for a `PagedRows`, and nothing while there are 10 rows or fewer. The
 * condition is here rather than in each page, so a page places it in its sheet's footer
 * unconditionally: `<app-rows-paginator sheetFooter [rows]="paged" />`.
 */
@Component({
  selector: 'app-rows-paginator',
  imports: [MatPaginator],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    @if (rows().paged()) {
      <mat-paginator
        [length]="rows().length()"
        [pageIndex]="rows().pageIndex()"
        [pageSize]="rows().pageSize()"
        [pageSizeOptions]="rows().pageSizes"
        (page)="rows().onPage($event)"
      />
    }
  `,
})
export class RowsPaginator {
  readonly rows = input.required<PagedRows<unknown>>();
}
