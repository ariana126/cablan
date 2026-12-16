import { inject, Injectable, linkedSignal, Signal } from '@angular/core';

import { SessionStore } from '../../core/identity/session-store';
import {
  ALL_PRODUCTS,
  ProductBranch,
  ProductFilters,
  ProductListView,
  ProductScope,
  ProductSort,
  UNCLASSIFIED_PRODUCTS,
} from '../../core/products/product-list';
import { AppProduct } from '../../core/products/products-gateway';

/** The row the visitor's last write is shown by. */
export interface ProductMark {
  readonly productId: string;
  readonly change: 'registered' | 'edited';
}

export interface ProductListState extends ProductListView {
  readonly openFolders: readonly string[];
  /** A folder to show with every folder above it open; they may not have been read yet. */
  readonly revealedFolder: string | undefined;
  /** `undefined` until the visitor shows or hides it: the page's width decides. */
  readonly treeShown: boolean | undefined;
  readonly filtersShown: boolean;
  readonly sort: ProductSort;
  /** A page by its number, or the one a product is on — `otherwise` once it is on none. */
  readonly page: number | { readonly of: string; readonly otherwise: number };
  readonly pageSize: number;
  readonly mark: ProductMark | undefined;
  /** Where the page was scrolled to when it was left. */
  readonly scrollTop: number | undefined;
}

const INITIAL: ProductListState = {
  branch: ALL_PRODUCTS,
  openFolders: [],
  revealedFolder: undefined,
  treeShown: undefined,
  filtersShown: false,
  query: '',
  scope: 'branch',
  filters: {},
  sort: { active: 'fullCode', direction: 'asc' },
  page: 0,
  pageSize: 25,
  mark: undefined,
  scrollTop: undefined,
};

/**
 * How the visitor left `/products` (issue #151), so coming back from a product's page finds it as it
 * was. In memory only, and one session's alone: a new token starts over, so nobody inherits another
 * person's search.
 */
@Injectable({ providedIn: 'root' })
export class ProductListStore {
  private readonly current = linkedSignal<string, ProductListState>({
    source: inject(SessionStore).accessToken,
    computation: () => INITIAL,
  });

  readonly state: Signal<ProductListState> = this.current.asReadonly();

  chooseBranch(branch: ProductBranch): void {
    this.narrow({ branch, scope: 'branch' });
  }

  search(query: string): void {
    this.narrow({ query });
  }

  lookIn(scope: ProductScope): void {
    this.narrow({ scope });
  }

  /** The values of one filter; none of them lifts it. */
  filter(key: string, values: readonly string[]): void {
    const others = Object.entries(this.state().filters).filter(([other]) => other !== key);
    const filters: ProductFilters = Object.fromEntries(
      values.length > 0 ? [...others, [key, values]] : others,
    );
    this.narrow({ filters });
  }

  clearRestrictions(): void {
    this.narrow({ query: '', filters: {} });
  }

  openFolders(openFolders: readonly string[]): void {
    this.update({ openFolders, revealedFolder: undefined });
  }

  showTree(treeShown: boolean): void {
    this.update({ treeShown });
  }

  showFilters(filtersShown: boolean): void {
    this.update({ filtersShown });
  }

  sortBy(sort: ProductSort): void {
    this.update({ sort, page: 0 });
  }

  goTo(page: number, pageSize: number): void {
    this.update({ page, pageSize });
  }

  /** Shows a product just registered where it was filed, whatever the list was narrowed to. Only an
   * unclassified one is in no folder; until it is read, `liveBranch` may still show every product. */
  reveal({ id, folderId }: AppProduct): void {
    this.update({
      branch: folderId === null ? UNCLASSIFIED_PRODUCTS : { kind: 'folder', folderId },
      revealedFolder: folderId ?? undefined,
      query: '',
      filters: {},
      scope: 'branch',
      page: { of: id, otherwise: 0 },
      mark: { productId: id, change: 'registered' },
      scrollTop: undefined,
    });
  }

  /** Shows the row of an edited product, where it still is in the list. */
  markEdited(productId: string): void {
    const { page } = this.state();
    this.update({
      page: { of: productId, otherwise: typeof page === 'number' ? page : page.otherwise },
      mark: { productId, change: 'edited' },
      scrollTop: undefined,
    });
  }

  /** Where the list was left. Its last write has been shown by then; a later visit is not told of it
   * again. */
  leave({ scrollTop, page }: { readonly scrollTop: number; readonly page: number }): void {
    this.update({ scrollTop, page, mark: undefined });
  }

  private narrow(changes: Partial<ProductListState>): void {
    this.update({ ...changes, page: 0, mark: undefined });
  }

  private update(changes: Partial<ProductListState>): void {
    this.current.update((state) => ({ ...state, ...changes }));
  }
}
