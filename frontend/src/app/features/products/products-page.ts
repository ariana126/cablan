import { BreakpointObserver, MediaMatcher } from '@angular/cdk/layout';
import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  Injector,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource, takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { MatButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatFormField, MatLabel } from '@angular/material/form-field';
import { MatIcon } from '@angular/material/icon';
import { MatPaginator, MatPaginatorIntl, PageEvent } from '@angular/material/paginator';
import { MatOption, MatSelect } from '@angular/material/select';
import { NavigationStart, Router } from '@angular/router';
import { filter, map } from 'rxjs';

import { formatPersianNumber } from '../../core/i18n/persian-numerals';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import { canManageProducts, canManageProductTree } from '../../core/identity/permissions';
import { ManufacturingInstructionsGateway } from '../../core/manufacturing-instructions/manufacturing-instructions-gateway';
import { PersianPaginatorIntl } from '../../core/material/persian-paginator-intl';
import { ProductFoldersGateway } from '../../core/products/product-folders-gateway';
import {
  classificationOf,
  filterFields,
  isUnclassified,
  liveBranch,
  liveFilters,
  pageOf,
  ProductBranch,
  productRows,
  rowsInView,
  sortProductRows,
} from '../../core/products/product-list';
import { buildFolderTree, productTreePath } from '../../core/products/product-tree';
import { ProductsGateway } from '../../core/products/products-gateway';
import {
  ActiveFilterChip,
  multiValueFilterChips,
} from '../../ui/active-filters/active-filter-chips';
import { ActiveFilters } from '../../ui/active-filters/active-filters';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { TableSearch } from '../../ui/table-search/table-search';
import { scrollerOf } from './page-scroll';
import { ProductActions } from './product-actions';
import { ProductFiltersPanel } from './product-filters';
import { ProductFolderDialog } from './product-folder-dialog';
import { ProductListStore } from './product-list-store';
import { ProductPath } from './product-path';
import { ProductRowAction, ProductTable } from './product-table';
import { FolderAction, ProductTreePane } from './product-tree-pane';

/** Below this the panes stack (products-page.scss) and the tree starts hidden. */
const STACKED = '(width < 75rem)';

/**
 * `/products` (issue #151, design `docs/superpowers/specs/2026-12-16-product-management-ux-design.md`):
 * the tree of folders beside the list of products. The tree chooses a branch; the search and the
 * filters narrow it. Every read is a complete list, so all of that happens here, in pure functions
 * (`core/products/product-list.ts`) over what `ProductListStore` remembers of the visitor's choices.
 *
 * Nobody makes, names, moves or deletes a folder, nor moves a product (issue #149): the server files
 * a product by its family and values. A folder's code is the System Admin's to edit.
 *
 * The MIs are read beside the products, and the list never waits on a failure of theirs: their count
 * is «نامشخص» and their filter is off until they are read.
 */
@Component({
  selector: 'app-products-page',
  imports: [
    ActiveFilters,
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    MatButton,
    MatFormField,
    MatIcon,
    MatLabel,
    MatOption,
    MatPaginator,
    MatSelect,
    PageHeader,
    ProductFiltersPanel,
    ProductPath,
    ProductTable,
    ProductTreePane,
    TableSearch,
  ],
  providers: [{ provide: MatPaginatorIntl, useClass: PersianPaginatorIntl }, ProductActions],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="مدیریت محصولات"
        description="هر محصول با خانواده و ویژگی‌هایش ثبت می‌شود و سیستم آن را خودکار در پوشهٔ درست درخت می‌گذارد."
      >
        @if (ready()) {
          <button
            pageHeaderActions
            matButton="outlined"
            type="button"
            [attr.aria-expanded]="treeShown()"
            (click)="store.showTree(!treeShown())"
          >
            <mat-icon appIcon="hierarchy" />{{ treeShown() ? 'پنهان کردن درخت' : 'نمایش درخت' }}
          </button>
        }
        @if (!forbidden() && canManage()) {
          <button
            #registerButton
            pageHeaderActions
            matButton="filled"
            type="button"
            (click)="register()"
          >
            <mat-icon appIcon="add" />محصول جدید
          </button>
        }
      </app-page-header>

      <div class="panes">
        @if (ready() && treeShown()) {
          <app-product-tree-pane
            class="panes__tree"
            [folders]="folderTree()"
            [openFolders]="openFolders()"
            [branch]="branch()"
            [productCount]="products().length"
            [unclassifiedCount]="unclassifiedCount()"
            [canEditCodes]="canEditFolderCodes()"
            (branchChosen)="chooseInTree($event)"
            (folderToggled)="toggleFolder($event.folderId, $event.open)"
            (codeEdited)="editFolderCode($event)"
          />
        }

        <app-data-sheet
          class="panes__list"
          heading="فهرست محصولات"
          [loading]="loading()"
          loadingLabel="در حال بارگذاری فهرست محصولات"
        >
          <span sheetSearch class="product-count" role="status">{{ countLabel() }}</span>

          @if (ready() && products().length > 0) {
            <app-table-search
              sheetSearch
              label="جستجو در محصولات"
              type="text"
              [value]="state().query"
              (valueChange)="store.search($event)"
            />
          }
          @if (ready() && branch().kind !== 'all') {
            <mat-form-field
              sheetFilters
              class="scope"
              appearance="outline"
              subscriptSizing="dynamic"
            >
              <mat-label>محدوده جستجو</mat-label>
              <mat-select [value]="state().scope" (selectionChange)="store.lookIn($event.value)">
                <mat-option value="branch">همین شاخه</mat-option>
                <mat-option value="all">تمام محصولات</mat-option>
              </mat-select>
            </mat-form-field>
          }
          @if (ready() && products().length > 0) {
            <button
              sheetFilters
              matButton="outlined"
              type="button"
              [attr.aria-expanded]="state().filtersShown"
              (click)="store.showFilters(!state().filtersShown)"
            >
              <mat-icon appIcon="filter" />فیلترها
            </button>
          }

          <div sheetChips>
            @if (ready() && products().length > 0) {
              @if (state().filtersShown) {
                <app-product-filters
                  [fields]="fields()"
                  [filters]="filters()"
                  (changed)="store.filter($event.key, $event.values)"
                />
              }
              <app-active-filters
                [chips]="chips()"
                (removed)="removeFilter($event)"
                (clearedAll)="store.clearRestrictions()"
              />
              <app-product-path
                [branch]="branch()"
                [folders]="folders()"
                (chosen)="chooseBranch($event)"
              />
              @if (misFailed()) {
                <div class="banner">
                  <app-error-banner
                    message="روش‌های تولید بارگذاری نشد."
                    detail="تا بارگذاری آن، تعداد روش تولید، جستجوی کد MI و فیلتر «روش تولید (MI)» در دسترس نیست."
                    retryLabel="تلاش دوباره"
                    (retry)="misResource.reload()"
                  />
                </div>
              }
            }
            <p class="list-note" role="status">{{ note() }}</p>
          </div>

          @if (forbidden()) {
            <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
          } @else if (failed()) {
            <app-error-banner
              message="فهرست محصولات بارگذاری نشد."
              retryLabel="تلاش دوباره"
              (retry)="reload()"
            />
          } @else if (firstLoad()) {
            <!-- The sheet's progress bar says it; a reload keeps the list on screen. -->
          } @else if (products().length === 0) {
            <app-empty-state message="هیچ محصولی ثبت نشده است." />
          } @else if (rows().length === 0) {
            <app-empty-state
              message="محصولی با این شرایط پیدا نشد."
              actionLabel="پاک کردن جستجو و فیلترها"
              (action)="store.clearRestrictions()"
            />
          } @else {
            <app-product-table
              [rows]="pageRows()"
              [sort]="state().sort"
              [mark]="state().mark"
              [canManage]="canManage()"
              (sorted)="store.sortBy($event)"
              (action)="act($event)"
            />
          }

          @if (ready() && rows().length > 0) {
            <mat-paginator
              sheetFooter
              [length]="rows().length"
              [pageIndex]="pageIndex()"
              [pageSize]="state().pageSize"
              [pageSizeOptions]="[10, 25, 50, 100]"
              (page)="onPage($event)"
            />
          }
        </app-data-sheet>
      </div>
    </div>
  `,
  styleUrl: './products-page.scss',
})
export class ProductsPage {
  private readonly productsGateway = inject(ProductsGateway);
  private readonly foldersGateway = inject(ProductFoldersGateway);
  private readonly misGateway = inject(ManufacturingInstructionsGateway);
  private readonly currentUser = inject(CurrentUserStore);
  private readonly dialog = inject(MatDialog);
  private readonly actions = inject(ProductActions);
  private readonly injector = inject(Injector);
  private readonly media = inject(MediaMatcher);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  protected readonly store = inject(ProductListStore);
  protected readonly state = this.store.state;

  protected readonly canManage = computed(() => canManageProducts(this.currentUser.role()));
  protected readonly canEditFolderCodes = computed(() =>
    canManageProductTree(this.currentUser.role()),
  );

  private readonly foldersResource = rxResource({ stream: () => this.foldersGateway.list() });
  private readonly productsResource = rxResource({ stream: () => this.productsGateway.list() });
  protected readonly misResource = rxResource({ stream: () => this.misGateway.list() });

  protected readonly folders = computed(() =>
    this.foldersResource.hasValue() ? this.foldersResource.value() : [],
  );
  protected readonly products = computed(() =>
    this.productsResource.hasValue() ? this.productsResource.value() : [],
  );
  /** `undefined` while they are unknown. */
  private readonly mis = computed(() =>
    this.misResource.hasValue() ? this.misResource.value() : undefined,
  );

  private readonly resources = [this.foldersResource, this.productsResource, this.misResource];
  protected readonly loading = computed(() =>
    this.resources.some((resource) => resource.isLoading()),
  );
  /** Loading with nothing to show yet — not a reload after a write. */
  protected readonly firstLoad = computed(() =>
    this.resources.some((resource) => resource.status() === 'loading'),
  );
  protected readonly failed = computed(
    () => !!this.foldersResource.error() || !!this.productsResource.error(),
  );
  protected readonly forbidden = computed(() =>
    [this.foldersResource.error(), this.productsResource.error()].some(
      (error) => error instanceof HttpErrorResponse && error.status === 403,
    ),
  );
  protected readonly misFailed = computed(() => !!this.misResource.error());
  protected readonly ready = computed(() => !this.firstLoad() && !this.failed());

  private readonly stacked = toSignal(
    inject(BreakpointObserver)
      .observe(STACKED)
      .pipe(map(({ matches }) => matches)),
    { requireSync: true },
  );
  protected readonly treeShown = computed(() => this.state().treeShown ?? !this.stacked());

  protected readonly folderTree = computed(() => buildFolderTree(this.folders(), this.products()));
  protected readonly unclassifiedCount = computed(
    () => this.products().filter(isUnclassified).length,
  );
  protected readonly openFolders = computed<ReadonlySet<string>>(() => {
    const { openFolders, revealedFolder } = this.state();
    const revealed = productTreePath(this.folders(), revealedFolder ?? null);
    return new Set([...openFolders, ...revealed.map(({ id }) => id)]);
  });

  /** What was chosen before may be gone by now: a branch without products, a value nothing has. */
  protected readonly branch = computed(() =>
    liveBranch(this.state().branch, this.folders(), this.products()),
  );
  protected readonly fields = computed(() =>
    filterFields(this.products(), this.mis() !== undefined),
  );
  protected readonly filters = computed(() => liveFilters(this.state().filters, this.fields()));

  private readonly allRows = computed(() =>
    productRows(this.products(), this.folders(), this.mis()),
  );
  protected readonly rows = computed(() => {
    const { query, scope, sort } = this.state();
    const view = { branch: this.branch(), query, scope, filters: this.filters() };
    return sortProductRows(rowsInView(this.allRows(), this.folders(), view), sort);
  });

  protected readonly pageIndex = computed(() => {
    const { page, pageSize } = this.state();
    if (typeof page === 'number') {
      return pageOf(page, this.rows().length, pageSize);
    }
    const index = this.rows().findIndex(({ product }) => product.id === page.of);
    return index < 0
      ? pageOf(page.otherwise, this.rows().length, pageSize)
      : Math.floor(index / pageSize);
  });
  protected readonly pageRows = computed(() => {
    const { pageSize } = this.state();
    const start = this.pageIndex() * pageSize;
    return this.rows().slice(start, start + pageSize);
  });

  protected readonly countLabel = computed(() =>
    this.ready() ? `${formatPersianNumber(this.rows().length)} محصول` : '',
  );

  protected readonly chips = computed(() =>
    multiValueFilterChips(
      this.fields(),
      this.filters(),
      (key, value) =>
        this.fields()
          .find((field) => field.key === key)
          ?.options.find((option) => option.value === value)?.label ?? '',
    ),
  );

  /** What the last write did, in words: the row's mark alone would say nothing aloud, and an edited
   * product may no longer be in the list. */
  protected readonly note = computed(() => {
    const { mark } = this.state();
    if (mark === undefined || this.loading()) {
      return '';
    }
    const product = this.products().find(({ id }) => id === mark.productId);
    if (product === undefined) {
      return '';
    }
    const done = `محصول «${product.fullName}» ${mark.change === 'registered' ? 'ثبت' : 'ویرایش'} شد`;
    return this.rows().some((row) => row.product.id === product.id)
      ? `${done} و در فهرست نشان‌دار است.`
      : `${done}، ولی با شاخه، جستجو یا فیلترهای فعلی در فهرست نیست.`;
  });

  private readonly registerButton = viewChild('registerButton', {
    read: ElementRef<HTMLElement>,
  });

  constructor() {
    // Before the router takes the page off the screen, while it can still be measured.
    inject(Router)
      .events.pipe(
        filter((event) => event instanceof NavigationStart),
        takeUntilDestroyed(),
      )
      .subscribe(() =>
        this.store.leave({
          scrollTop: scrollerOf(this.host.nativeElement).scrollTop,
          page: this.pageIndex(),
        }),
      );

    // Once the list is drawn: back to where the page was left, or to the row of the last write.
    effect(() => {
      const { mark, scrollTop } = this.state();
      if (!this.ready() || this.loading() || (mark === undefined && scrollTop === undefined)) {
        return;
      }
      untracked(() => afterNextRender(() => this.show(scrollTop), { injector: this.injector }));
    });
  }

  private shownMark: unknown;
  private restored = false;

  /** Either happens once: a later re-read, filter or page must not move the page. */
  private show(scrollTop: number | undefined): void {
    const { mark } = this.state();
    if (scrollTop !== undefined && !this.restored) {
      scrollerOf(this.host.nativeElement).scrollTop = scrollTop;
    } else if (scrollTop === undefined && mark !== undefined && mark !== this.shownMark) {
      this.host.nativeElement
        .querySelector('.product-row--marked')
        ?.scrollIntoView({ block: 'nearest' });
    }
    this.restored = true;
    this.shownMark = mark;
  }

  protected reload(): void {
    for (const resource of this.resources) {
      resource.reload();
    }
  }

  protected chooseBranch(branch: ProductBranch): void {
    if (branch.kind === 'folder') {
      this.store.openFolders([...this.openFolders(), branch.folderId]);
    }
    this.store.chooseBranch(branch);
  }

  /** Where the panes stack, the list lies below the open tree, so a choice there would show nothing:
   * the list is brought into view, the tree staying open above it. */
  protected chooseInTree(branch: ProductBranch): void {
    this.chooseBranch(branch);
    if (this.stacked()) {
      afterNextRender(
        () =>
          this.host.nativeElement.querySelector('.panes__list')?.scrollIntoView({
            block: 'start',
            behavior: this.media.matchMedia('(prefers-reduced-motion: reduce)').matches
              ? 'instant'
              : 'smooth',
          }),
        { injector: this.injector },
      );
    }
  }

  protected toggleFolder(folderId: string, open: boolean): void {
    const others = [...this.openFolders()].filter((id) => id !== folderId);
    this.store.openFolders(open ? [...others, folderId] : others);
  }

  protected removeFilter({ filterKey, filterValue }: ActiveFilterChip): void {
    const values = this.filters()[filterKey] ?? [];
    this.store.filter(
      filterKey,
      values.filter((value) => value !== filterValue),
    );
  }

  protected onPage({ pageIndex, pageSize }: PageEvent): void {
    this.store.goTo(pageIndex, pageSize);
  }

  protected editFolderCode({ folder, trigger }: FolderAction): void {
    this.dialog
      .open(ProductFolderDialog, { data: { folder }, restoreFocus: trigger })
      .afterClosed()
      .subscribe((saved) => {
        if (saved === true) {
          this.reload();
        }
      });
  }

  /** The chosen branch's family and values are the form's to start with. */
  protected register(): void {
    const branch = classificationOf(this.branch(), this.folders(), this.products());
    this.startRegistration(branch === undefined ? {} : { branch });
  }

  protected act({ kind, product, trigger }: ProductRowAction): void {
    // The page in number, so it stays once the write takes away the product it was shown for.
    this.store.goTo(this.pageIndex(), this.state().pageSize);
    switch (kind) {
      case 'edit':
        this.actions.edit(product, trigger).subscribe(() => this.reload());
        return;
      case 'duplicate':
        this.startRegistration({ source: product }, trigger);
        return;
      case 'delete':
        this.actions.delete(product, trigger).subscribe(() => {
          this.reload();
          // Its own menu button goes with the row.
          this.registerButton()?.nativeElement.focus();
        });
        return;
    }
  }

  private startRegistration(
    start: Parameters<ProductActions['register']>[0],
    restoreFocus?: HTMLElement,
  ): void {
    this.actions.register(start, restoreFocus).subscribe((registered) => {
      this.reload();
      this.actions.offerMi(registered).subscribe(() => this.misResource.reload());
    });
  }
}
