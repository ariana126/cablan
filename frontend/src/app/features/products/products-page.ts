import { HttpErrorResponse } from '@angular/common/http';
import {
  afterNextRender,
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  Injector,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { rxResource } from '@angular/core/rxjs-interop';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatDialog } from '@angular/material/dialog';
import { MatDivider } from '@angular/material/divider';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import {
  MatTree,
  MatTreeNode,
  MatTreeNodeDef,
  MatTreeNodePadding,
  MatTreeNodeToggle,
} from '@angular/material/tree';
import { EMPTY, Observable, switchMap } from 'rxjs';

import { ComponentsGateway } from '../../core/components/components-gateway';
import { MaterialsGateway } from '../../core/materials/materials-gateway';
import { CurrentUserStore } from '../../core/identity/current-user-store';
import {
  canManageProducts,
  canManageProductTree,
  canManageManufacturingInstructions,
  canManageStandardBoms,
} from '../../core/identity/permissions';
import {
  AppProductFolder,
  ProductFoldersGateway,
} from '../../core/products/product-folders-gateway';
import {
  buildProductTree,
  filterProductTree,
  ProductTreeNode,
  productTreePath,
} from '../../core/products/product-tree';
import { AppProduct, ProductsGateway } from '../../core/products/products-gateway';
import { CopyId } from '../../ui/copy-id-button/copy-id';
import { DataSheet } from '../../ui/data-sheet/data-sheet';
import { EmptyState } from '../../ui/empty-state/empty-state';
import { ErrorBanner } from '../../ui/error-banner/error-banner';
import { Icon } from '../../ui/icon/icon';
import { PageHeader } from '../../ui/page-header/page-header';
import { TableSearch } from '../../ui/table-search/table-search';
import { askOffer, MI_OFFER, registerMi } from '../manufacturing-instructions/mi-offers';
import { ConfirmDeleteProductDialog } from './confirm-delete-product-dialog';
import { ProductDetailsDialog, ProductDetailsOutcome } from './product-details-dialog';
import { ProductFolderDialog } from './product-folder-dialog';
import { ProductFormDialog, ProductFormDialogResult } from './product-form-dialog';

/** What a tree node's template is handed — the two kinds told apart by `kind`. */
const isFolder = (_index: number, node: ProductTreeNode): boolean => node.kind === 'folder';

/**
 * `/products`: the product tree (design `docs/superpowers/specs/2026-11-28-product-tree-design.md`).
 * Its folders are the product families and their values (issue #149): the server files a product by
 * them, so nobody makes, names, moves or deletes a folder here, nor moves a product. A folder's code
 * stays the System Admin's to edit.
 *
 * A `mat-tree` (flat nodes, `childrenAccessor`), so only the open folders' contents are rendered,
 * each `treeitem` named by its own name. The search box narrows it to the products whose full name
 * or full code holds the term, with the folders above them opened (`filterProductTree`).
 *
 * Every write goes through a dialog that shows the server's refusal itself; the page only reloads
 * the tree once one reports success. A dialog opened from a node's menu returns focus to that
 * node's «گزینه‌های …» button, since the menu item is gone with the menu.
 */
@Component({
  selector: 'app-products-page',
  imports: [
    DataSheet,
    EmptyState,
    ErrorBanner,
    Icon,
    MatButton,
    MatDivider,
    MatIcon,
    MatIconButton,
    MatMenu,
    MatMenuContent,
    MatMenuItem,
    MatMenuTrigger,
    MatTree,
    MatTreeNode,
    MatTreeNodeDef,
    MatTreeNodePadding,
    MatTreeNodeToggle,
    PageHeader,
    TableSearch,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="page stack">
      <app-page-header
        heading="مدیریت محصولات"
        description="هر محصول با خانواده و ویژگی‌هایش ثبت می‌شود و سیستم آن را خودکار در پوشهٔ درست درخت می‌گذارد."
      >
        @if (!forbidden()) {
          <button pageHeaderActions matButton="filled" type="button" (click)="openCreateDialog()">
            <mat-icon appIcon="add" />محصول جدید
          </button>
        }
      </app-page-header>

      <app-data-sheet
        heading="درخت محصولات"
        [count]="firstLoad() || failed() ? null : shownProductCount()"
        [loading]="loading()"
        loadingLabel="در حال بارگذاری درخت محصولات"
      >
        @if (tree().length > 0) {
          <app-table-search sheetSearch label="جستجو در محصولات" type="text" [(value)]="query" />
        }

        @if (firstLoad()) {
          <!-- The sheet's progress bar says it. A reload keeps the tree on screen, open folders
               and focus included. -->
        } @else if (forbidden()) {
          <app-error-banner message="شما دسترسی لازم برای مشاهده این بخش را ندارید." />
        } @else if (failed()) {
          <app-error-banner
            message="درخت محصولات بارگذاری نشد."
            retryLabel="تلاش دوباره"
            (retry)="reload()"
          />
        } @else if (tree().length === 0) {
          <app-empty-state message="هیچ محصولی ثبت نشده است." />
        } @else if (shownTree().length === 0) {
          <app-empty-state
            message="موردی یافت نشد"
            actionLabel="پاک کردن جستجو"
            (action)="query.set('')"
          />
        } @else {
          <mat-tree
            #productTree
            class="product-tree"
            aria-label="درخت محصولات"
            [dataSource]="shownTree()"
            [childrenAccessor]="childrenOf"
            [expansionKey]="keyOf"
            [trackBy]="trackByKey"
          >
            <!-- A folder: open/close, its name and code, its menu. -->
            <mat-tree-node
              *matTreeNodeDef="let node; when: isFolder"
              matTreeNodePadding
              [matTreeNodePaddingIndent]="24"
              class="tree-row"
              [isExpandable]="node.children.length > 0"
              [attr.aria-label]="node.name"
            >
              @if (node.children.length > 0) {
                <button
                  matIconButton
                  matTreeNodeToggle
                  class="icon-button--small"
                  type="button"
                  [attr.aria-label]="
                    (productTree.isExpanded(node) ? 'بستن ' : 'باز کردن ') + node.name
                  "
                >
                  <mat-icon [appIcon]="productTree.isExpanded(node) ? 'chevron-down' : 'next'" />
                </button>
              } @else {
                <span class="tree-row__toggle-space" aria-hidden="true"></span>
              }
              <mat-icon class="tree-row__kind" appIcon="folder" />
              <span class="tree-row__name">{{ node.name }}</span>
              <bdi class="tree-row__code cell-id">{{ node.code }}</bdi>
              @if (canEditFolderCodes()) {
                <button
                  matIconButton
                  class="icon-button--small tree-row__menu"
                  type="button"
                  [attr.aria-label]="'گزینه‌های ' + node.name"
                  [matMenuTriggerFor]="folderMenu"
                  [matMenuTriggerData]="{ node }"
                  (click)="rememberMenuTrigger($event)"
                >
                  <mat-icon appIcon="more" />
                </button>
              }
            </mat-tree-node>

            <!-- A product: its name, its own code and its full code, its menu. A click on the row,
                 or Enter on its tree item, opens its details (issue #139). -->
            <mat-tree-node
              *matTreeNodeDef="let node"
              matTreeNodePadding
              [matTreeNodePaddingIndent]="24"
              class="tree-row tree-row--product"
              [attr.aria-label]="node.name"
              (click)="onProductRowClick(node.product, $event)"
              (keydown.enter)="onProductRowEnter(node.product, $event)"
            >
              <span class="tree-row__toggle-space" aria-hidden="true"></span>
              <mat-icon class="tree-row__kind" appIcon="package" />
              <span class="tree-row__name">{{ node.name }}</span>
              <bdi class="tree-row__code cell-id">{{ node.code ?? '-' }}</bdi>
              <!-- Each segment on its own, the «/» between them spaced by the stylesheet, so the
                   text stays exactly the code (issue #140). A left-to-right code, isolated. -->
              <span class="tree-row__full-code">
                کد کامل
                <bdi class="cell-id" dir="ltr">
                  @if (node.product.fullCode === null) {
                    <span class="tree-row__code-segment">-</span>
                  } @else {
                    @for (segment of codeSegments(node.product.fullCode); track $index) {
                      @if (!$first) {
                        <span class="tree-row__code-separator">/</span>
                      }
                      <span class="tree-row__code-segment">{{ segment }}</span>
                    }
                  }
                </bdi>
              </span>
              <button
                matIconButton
                class="icon-button--small tree-row__menu"
                type="button"
                [attr.aria-label]="'گزینه‌های ' + node.name"
                [matMenuTriggerFor]="productMenu"
                [matMenuTriggerData]="{ node }"
                (click)="rememberMenuTrigger($event)"
              >
                <mat-icon appIcon="more" />
              </button>
            </mat-tree-node>
          </mat-tree>
        }
      </app-data-sheet>

      <mat-menu #folderMenu="matMenu">
        <ng-template matMenuContent let-node="node">
          <button mat-menu-item type="button" (click)="openFolderDialog(node.folder)">
            <mat-icon appIcon="edit" /><span>ویرایش کد</span>
          </button>
        </ng-template>
      </mat-menu>

      <mat-menu #productMenu="matMenu">
        <ng-template matMenuContent let-node="node">
          <button mat-menu-item type="button" (click)="openEditDialog(node.product)">
            <mat-icon appIcon="edit" /><span>ویرایش</span>
          </button>
          <button mat-menu-item type="button" (click)="openCreateDialog(node.product)">
            <mat-icon appIcon="duplicate" /><span>تعریف محصول مشابه</span>
          </button>
          <button mat-menu-item type="button" (click)="copyId.copy(node.product.id)">
            <mat-icon appIcon="document" /><span>کپی شناسه</span>
          </button>
          <mat-divider />
          <button
            mat-menu-item
            class="menu-item--danger"
            type="button"
            (click)="openDeleteProductDialog(node.product)"
          >
            <mat-icon appIcon="delete" /><span>حذف</span>
          </button>
        </ng-template>
      </mat-menu>
    </div>
  `,
  styleUrl: './products-page.scss',
})
export class ProductsPage {
  private readonly productsGateway = inject(ProductsGateway);
  private readonly foldersGateway = inject(ProductFoldersGateway);
  private readonly componentsGateway = inject(ComponentsGateway);
  private readonly materialsGateway = inject(MaterialsGateway);
  private readonly dialog = inject(MatDialog);
  private readonly currentUser = inject(CurrentUserStore);
  protected readonly copyId = inject(CopyId);

  /** Whether a folder has a menu, with its one item «ویرایش کد» (issue #137). */
  protected readonly canEditFolderCodes = computed(() =>
    canManageProductTree(this.currentUser.role()),
  );

  protected readonly isFolder = isFolder;
  protected readonly childrenOf = (node: ProductTreeNode): ProductTreeNode[] =>
    node.kind === 'folder' ? node.children : [];
  protected readonly keyOf = (node: ProductTreeNode): string => node.key;
  protected readonly trackByKey = (_index: number, node: ProductTreeNode): string => node.key;

  /** «02/003/4» as «02», «003», «4» — the template draws a spaced «/» between each two. */
  protected codeSegments(fullCode: string): string[] {
    return fullCode.split('/');
  }

  protected readonly foldersResource = rxResource({
    stream: () => this.foldersGateway.list(),
    defaultValue: [] as AppProductFolder[],
  });
  protected readonly productsResource = rxResource({
    stream: () => this.productsGateway.list(),
    defaultValue: [] as AppProduct[],
  });

  /** The registered components and materials the MI form offered after a registration picks from. */
  private readonly componentsResource = rxResource({
    stream: () => this.componentsGateway.list(),
    defaultValue: [],
  });
  private readonly materialsResource = rxResource({
    stream: () => this.materialsGateway.list(),
    defaultValue: [],
  });

  private readonly folders = computed(() =>
    this.foldersResource.hasValue() ? this.foldersResource.value() : [],
  );
  private readonly products = computed(() =>
    this.productsResource.hasValue() ? this.productsResource.value() : [],
  );

  protected readonly loading = computed(
    () => this.foldersResource.isLoading() || this.productsResource.isLoading(),
  );
  /** Loading with nothing to show yet — not a reload after a write. */
  protected readonly firstLoad = computed(
    () =>
      this.foldersResource.status() === 'loading' || this.productsResource.status() === 'loading',
  );
  protected readonly failed = computed(
    () => !!this.foldersResource.error() || !!this.productsResource.error(),
  );
  protected readonly forbidden = computed(() =>
    [this.foldersResource.error(), this.productsResource.error()].some(
      (error) => error instanceof HttpErrorResponse && error.status === 403,
    ),
  );

  protected readonly tree = computed(() => buildProductTree(this.folders(), this.products()));

  /** What the search box has typed. */
  protected readonly query = signal('');

  protected readonly shownTree = computed(() => filterProductTree(this.tree(), this.query()));

  protected readonly shownProductCount = computed(() => countProducts(this.shownTree()));

  private readonly productTree = viewChild<MatTree<ProductTreeNode>>('productTree');

  /** The folder a product was just registered in, to open once the folders are read again: the
   * system may have made it, and the ones above it, for that product. */
  private readonly toReveal = signal<string | undefined>(undefined);

  /** The node's «گزینه‌های …» button, kept from its click — where a dialog opened from its menu
   * returns focus. */
  protected menuTrigger: HTMLElement | undefined;

  constructor() {
    const injector = inject(Injector);
    // A search shows its matches with every folder above them open — all in one update, after the
    // render that gives the tree its narrowed nodes: each update lays the whole tree out again.
    effect(() => {
      const tree = this.productTree();
      const searching = this.query().trim() !== '';
      const shown = this.shownTree();
      if (searching && tree !== undefined && shown.length > 0) {
        afterNextRender(() => tree.expandAll(), { injector });
      }
    });
    effect(() => {
      const tree = this.productTree();
      const path = productTreePath(this.folders(), this.toReveal());
      if (tree === undefined || path.length === 0) {
        return;
      }
      untracked(() => {
        this.toReveal.set(undefined);
        for (const folder of path) {
          tree.expand({ key: `folder:${folder.id}` } as ProductTreeNode);
        }
      });
    });
  }

  /** A click anywhere on a product's row but its own «گزینه‌های …» button opens its details. */
  protected onProductRowClick(product: AppProduct, event: MouseEvent): void {
    if ((event.target as Element).closest('button') !== null) {
      return;
    }
    this.openDetailsDialog(product, event.currentTarget as HTMLElement);
  }

  /** Enter on the tree item itself — not on the menu button inside it. */
  protected onProductRowEnter(product: AppProduct, event: Event): void {
    if (event.target !== event.currentTarget) {
      return;
    }
    this.openDetailsDialog(product, event.currentTarget as HTMLElement);
  }

  /**
   * Issue #139: the product in full, offering «ویرایش» and «تعریف محصول مشابه» to its writers. The
   * choice opens the same form as the row's menu, and focus comes back to the product's tree item.
   */
  private openDetailsDialog(product: AppProduct, row: HTMLElement): void {
    const folderName =
      this.folders().find((folder) => folder.id === product.folderId)?.fullName ?? null;
    this.dialog
      .open(ProductDetailsDialog, {
        data: { product, folderName, canManage: canManageProducts(this.currentUser.role()) },
        restoreFocus: row,
      })
      .afterClosed()
      .subscribe((outcome: ProductDetailsOutcome) => {
        if (outcome === 'edit') {
          this.openEditDialog(product, row);
        } else if (outcome === 'duplicate') {
          this.openCreateDialog(product, row);
        }
      });
  }

  protected rememberMenuTrigger(event: Event): void {
    this.menuTrigger = event.currentTarget as HTMLElement;
  }

  protected reload(): void {
    this.foldersResource.reload();
    this.productsResource.reload();
  }

  protected openFolderDialog(folder: AppProductFolder): void {
    this.afterSaved(
      this.dialog
        .open(ProductFolderDialog, { data: { folder }, restoreFocus: this.menuTrigger })
        .afterClosed(),
    );
  }

  /**
   * «محصول جدید», or a product's «تعریف محصول مشابه» (`source`, issue #133): the same registration,
   * pre-filled from the source, and offering the new product's MI afterwards (MI design).
   */
  protected openCreateDialog(
    source?: AppProduct,
    restoreFocus: HTMLElement | undefined = this.menuTrigger,
  ): void {
    this.dialog
      .open(ProductFormDialog, {
        data: { mode: 'create', ...(source !== undefined ? { source } : {}) },
        ...(source !== undefined ? { restoreFocus } : {}),
      })
      .afterClosed()
      .subscribe((registered: ProductFormDialogResult) => {
        if (registered === undefined || registered === true) {
          return;
        }
        if (registered.folderId !== null) {
          this.toReveal.set(registered.folderId);
        }
        this.reload();
        if (canManageManufacturingInstructions(this.currentUser.role())) {
          this.offerManufacturingInstruction(registered);
        }
      });
  }

  /** MI design: define the product's MI right away, the product fixed — and, once registered, its
   * standard BOM (issue #128's offer, now one step on). */
  private offerManufacturingInstruction(product: AppProduct): void {
    askOffer(this.dialog, MI_OFFER)
      .pipe(
        switchMap((accepted) =>
          accepted
            ? registerMi(
                this.dialog,
                {
                  mode: 'create',
                  lockedProductId: product.id,
                  products: [product],
                  components: this.componentsResource.value(),
                  materials: this.materialsResource.value(),
                },
                canManageStandardBoms(this.currentUser.role()),
              )
            : EMPTY,
        ),
      )
      .subscribe();
  }

  protected openEditDialog(
    product: AppProduct,
    restoreFocus: HTMLElement | undefined = this.menuTrigger,
  ): void {
    this.afterSaved(
      this.dialog
        .open(ProductFormDialog, {
          data: { mode: 'edit', product },
          restoreFocus,
        })
        .afterClosed(),
    );
  }

  protected openDeleteProductDialog(product: AppProduct): void {
    this.afterSaved(
      this.dialog
        .open(ConfirmDeleteProductDialog, { data: { product }, restoreFocus: this.menuTrigger })
        .afterClosed(),
    );
  }

  private afterSaved(closed: Observable<unknown>): void {
    closed.subscribe((saved) => {
      if (saved === true) {
        this.reload();
      }
    });
  }
}

function countProducts(nodes: readonly ProductTreeNode[]): number {
  return nodes.reduce(
    (total, node) => total + (node.kind === 'folder' ? countProducts(node.children) : 1),
    0,
  );
}
