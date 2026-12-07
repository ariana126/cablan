import { HttpErrorResponse } from '@angular/common/http';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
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
  ProductTreeFolder,
  ProductTreeNode,
  ProductTreeProduct,
  productTreeFolders,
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
import { ConfirmDeleteFolderDialog } from './confirm-delete-folder-dialog';
import { ConfirmDeleteProductDialog } from './confirm-delete-product-dialog';
import { MoveTreeNodeDialog } from './move-tree-node-dialog';
import { ProductDetailsDialog, ProductDetailsOutcome } from './product-details-dialog';
import { ProductFolderDialog, ProductFolderDialogData } from './product-folder-dialog';
import { ProductFormDialog, ProductFormDialogResult } from './product-form-dialog';

/** What a tree node's template is handed — the two kinds told apart by `kind`. */
const isFolder = (_index: number, node: ProductTreeNode): boolean => node.kind === 'folder';

/**
 * `/products`: the product tree (design `docs/superpowers/specs/2026-11-28-product-tree-design.md`).
 * Folders and products sit side by side under any folder or the root; a product is always a leaf.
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
        description="محصولات در درختی از پوشه‌ها دسته‌بندی می‌شوند؛ نام و کد کامل هر محصول از مسیر آن ساخته می‌شود."
      >
        <!-- Issue #137: the tree's structure — its folders, and a product's move — is the System
             Admin's alone. -->
        @if (!forbidden() && canManageTree()) {
          <button
            pageHeaderActions
            matButton="outlined"
            type="button"
            (click)="openFolderDialog({ mode: 'create', parent: null })"
          >
            <mat-icon appIcon="folder-add" />پوشه جدید
          </button>
        }
        <!-- One element per block: a block with two roots is not projected into the header. -->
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
          <app-empty-state message="هیچ پوشه یا محصولی ثبت نشده است." />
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
        <!-- Everyone who reaches the page registers a product here; the rest is the System
             Admin's (issue #137), so the menu is never empty. -->
        <ng-template matMenuContent let-node="node">
          @if (canManageTree()) {
            <button
              mat-menu-item
              type="button"
              (click)="openFolderDialog({ mode: 'create', parent: node.folder }, menuTrigger)"
            >
              <mat-icon appIcon="folder-add" /><span>پوشه جدید در اینجا</span>
            </button>
          }
          <button mat-menu-item type="button" (click)="openCreateDialog(undefined, node.folder.id)">
            <mat-icon appIcon="add" /><span>محصول جدید در اینجا</span>
          </button>
          @if (canManageTree()) {
            <button
              mat-menu-item
              type="button"
              (click)="openFolderDialog({ mode: 'edit', folder: node.folder }, menuTrigger)"
            >
              <mat-icon appIcon="edit" /><span>ویرایش</span>
            </button>
            <button mat-menu-item type="button" (click)="openMoveDialog(node)">
              <mat-icon appIcon="move-to-folder" /><span>انتقال</span>
            </button>
            <mat-divider />
            <button
              mat-menu-item
              class="menu-item--danger"
              type="button"
              (click)="openDeleteFolderDialog(node.folder)"
            >
              <mat-icon appIcon="delete" /><span>حذف</span>
            </button>
          }
        </ng-template>
      </mat-menu>

      <mat-menu #productMenu="matMenu">
        <ng-template matMenuContent let-node="node">
          <button mat-menu-item type="button" (click)="openEditDialog(node.product)">
            <mat-icon appIcon="edit" /><span>ویرایش</span>
          </button>
          @if (canManageTree()) {
            <button mat-menu-item type="button" (click)="openMoveDialog(node)">
              <mat-icon appIcon="move-to-folder" /><span>انتقال</span>
            </button>
          }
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

  /** Whether the tree's structure is offered: folders, and moving a product (issue #137). */
  protected readonly canManageTree = computed(() => canManageProductTree(this.currentUser.role()));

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

  /** Folders to open once the tree next renders: those around a search's matches, or the one a
   * folder or product was just added to. */
  private readonly toOpen = signal<readonly string[]>([]);

  /** The node's «گزینه‌های …» button, kept from its click — where a dialog opened from its menu
   * returns focus. */
  protected menuTrigger: HTMLElement | undefined;

  constructor() {
    // A search shows its matches with every folder above them open.
    effect(() => {
      const searching = this.query().trim() !== '';
      const shown = this.shownTree();
      if (searching) {
        untracked(() => this.toOpen.set(productTreeFolders(shown).map((folder) => folder.key)));
      }
    });
    effect(() => {
      const tree = this.productTree();
      const keys = this.toOpen();
      if (tree === undefined || keys.length === 0) {
        return;
      }
      untracked(() => {
        for (const key of keys) {
          tree.expand({ key } as ProductTreeNode);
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
          this.openCreateDialog(product, undefined, row);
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

  /** A new folder (at the root, or in a folder) or an edited one. */
  protected openFolderDialog(data: ProductFolderDialogData, restoreFocus?: HTMLElement): void {
    this.dialog
      .open(ProductFolderDialog, { data, ...(restoreFocus ? { restoreFocus } : {}) })
      .afterClosed()
      .subscribe((saved) => {
        if (saved === true) {
          if (data.mode === 'create' && data.parent !== null) {
            this.toOpen.set([`folder:${data.parent.id}`]);
          }
          this.reload();
        }
      });
  }

  protected openMoveDialog(node: ProductTreeFolder | ProductTreeProduct): void {
    const data =
      node.kind === 'folder'
        ? { kind: 'folder' as const, folder: node.folder, folders: this.folders() }
        : { kind: 'product' as const, product: node.product, folders: this.folders() };
    this.afterSaved(
      this.dialog.open(MoveTreeNodeDialog, { data, restoreFocus: this.menuTrigger }).afterClosed(),
    );
  }

  protected openDeleteFolderDialog(folder: AppProductFolder): void {
    this.afterSaved(
      this.dialog
        .open(ConfirmDeleteFolderDialog, { data: { folder }, restoreFocus: this.menuTrigger })
        .afterClosed(),
    );
  }

  /**
   * «محصول جدید» (the root), a folder's «محصول جدید در اینجا» (`folderId`), or a product's «تعریف
   * محصول مشابه» (`source`, issue #133): the same registration, pre-filled from the source — its
   * folder included — and offering the new product's MI afterwards (MI design).
   */
  protected openCreateDialog(
    source?: AppProduct,
    folderId?: string,
    restoreFocus: HTMLElement | undefined = this.menuTrigger,
  ): void {
    const fromMenu = source !== undefined || folderId !== undefined;
    this.dialog
      .open(ProductFormDialog, {
        data: {
          mode: 'create',
          ...(source !== undefined ? { source } : {}),
          ...(folderId !== undefined ? { folderId } : {}),
          folders: this.folders(),
        },
        ...(fromMenu ? { restoreFocus } : {}),
      })
      .afterClosed()
      .subscribe((registered: ProductFormDialogResult) => {
        if (registered === undefined || registered === true) {
          return;
        }
        if (registered.folderId !== null) {
          this.toOpen.set([`folder:${registered.folderId}`]);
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
          data: {
            mode: 'edit',
            product,
            canMove: this.canManageTree(),
            folders: this.folders(),
          },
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
