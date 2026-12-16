import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatMenu, MatMenuContent, MatMenuItem, MatMenuTrigger } from '@angular/material/menu';
import { MatTree, MatTreeNode, MatTreeNodeDef, MatTreeNodePadding } from '@angular/material/tree';

import { AppProductFolder } from '../../core/products/product-folders-gateway';
import {
  ALL_PRODUCTS,
  ProductBranch,
  UNCLASSIFIED_PRODUCTS,
} from '../../core/products/product-list';
import { ProductFolderNode } from '../../core/products/product-tree';
import { Icon } from '../../ui/icon/icon';
import { PersianNumberPipe } from '../../ui/persian-number/persian-number-pipe';

/** A folder row as drawn: only the folders whose parents are open have one. */
interface FolderRow {
  readonly node: ProductFolderNode;
  readonly level: number;
}

/** A folder and the element a dialog opened for it returns focus to. */
export interface FolderAction {
  readonly folder: AppProductFolder;
  readonly trigger: HTMLElement;
}

let nextPaneId = 0;

/**
 * The folders of the product tree, each with the number of products under it (issue #151). Choosing
 * one narrows the list beside it; the products themselves are never here. Above them stands the
 * root, and below them the products from before families, which no folder holds.
 *
 * `mat-tree` gets the visible folders as a flat list with their levels, so which are open is the
 * caller's (`openFolders`) and survives leaving the page; the tree still owns the keyboard.
 */
@Component({
  selector: 'app-product-tree-pane',
  imports: [
    Icon,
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
    PersianNumberPipe,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <section class="tree-pane" [attr.aria-labelledby]="headingId">
      <h2 class="tree-pane__title" [id]="headingId">درخت محصولات</h2>

      <button
        type="button"
        class="tree-root"
        aria-label="تمام محصولات"
        [attr.aria-describedby]="headingId + '-all'"
        [attr.aria-current]="branch().kind === 'all' ? 'true' : null"
        (click)="branchChosen.emit(everything)"
      >
        <mat-icon appIcon="hierarchy" />
        <span class="tree-root__name">تمام محصولات</span>
        <span class="tree-root__count" [id]="headingId + '-all'">{{
          productCount() | persianNumber
        }}</span>
      </button>

      @if (rows().length > 0) {
        <mat-tree
          class="folders"
          aria-label="درخت محصولات"
          [dataSource]="rows()"
          [levelAccessor]="levelOf"
          [expansionKey]="idOf"
          [trackBy]="trackById"
        >
          <mat-tree-node
            *matTreeNodeDef="let row"
            matTreeNodePadding
            [matTreeNodePaddingIndent]="16"
            class="tree-row"
            [class.tree-row--selected]="isChosen(row.node.folder)"
            [isExpandable]="row.node.children.length > 0"
            [isExpanded]="isOpen(row.node.folder)"
            [attr.aria-label]="row.node.folder.name"
            [attr.aria-describedby]="headingId + '-' + row.node.folder.id"
            [attr.aria-selected]="isChosen(row.node.folder)"
            (expandedChange)="onExpandedChange(row.node.folder, $event)"
            (activation)="choose(row.node.folder)"
            (click)="onRowClick(row.node.folder, $event)"
          >
            @if (row.node.children.length > 0) {
              <button
                matIconButton
                class="icon-button--small"
                type="button"
                [attr.aria-label]="
                  (isOpen(row.node.folder) ? 'بستن ' : 'باز کردن ') + row.node.folder.name
                "
                (click)="toggle(row.node.folder)"
              >
                <mat-icon [appIcon]="isOpen(row.node.folder) ? 'chevron-down' : 'next'" />
              </button>
            } @else {
              <span class="tree-row__toggle-space" aria-hidden="true"></span>
            }
            <span class="tree-row__text">
              <span class="tree-row__name">{{ row.node.folder.name }}</span>
              <bdi class="tree-row__code cell-id">{{ row.node.folder.code }}</bdi>
            </span>
            <span class="tree-row__count" [id]="headingId + '-' + row.node.folder.id">{{
              row.node.productCount | persianNumber
            }}</span>
            @if (canEditCodes()) {
              <button
                matIconButton
                class="icon-button--small"
                type="button"
                [attr.aria-label]="'گزینه‌های ' + row.node.folder.name"
                [matMenuTriggerFor]="folderMenu"
                [matMenuTriggerData]="{ folder: row.node.folder }"
                (click)="menuTrigger = $any($event.currentTarget)"
              >
                <mat-icon appIcon="more" />
              </button>
            }
          </mat-tree-node>
        </mat-tree>
      }

      @if (unclassifiedCount() > 0) {
        <button
          type="button"
          class="tree-root"
          aria-label="محصولات طبقه‌بندی‌نشده"
          [attr.aria-describedby]="headingId + '-unclassified'"
          [attr.aria-current]="branch().kind === 'unclassified' ? 'true' : null"
          (click)="branchChosen.emit(unclassified)"
        >
          <mat-icon appIcon="package" />
          <span class="tree-root__name">محصولات طبقه‌بندی‌نشده</span>
          <span class="tree-root__count" [id]="headingId + '-unclassified'">{{
            unclassifiedCount() | persianNumber
          }}</span>
        </button>
      }
    </section>

    <mat-menu #folderMenu="matMenu">
      <ng-template matMenuContent let-folder="folder">
        <button
          mat-menu-item
          type="button"
          (click)="codeEdited.emit({ folder, trigger: menuTrigger! })"
        >
          <mat-icon appIcon="edit" /><span>ویرایش کد</span>
        </button>
      </ng-template>
    </mat-menu>
  `,
  styleUrl: './product-tree-pane.scss',
})
export class ProductTreePane {
  readonly folders = input.required<readonly ProductFolderNode[]>();
  readonly openFolders = input.required<ReadonlySet<string>>();
  readonly branch = input.required<ProductBranch>();
  readonly productCount = input.required<number>();
  readonly unclassifiedCount = input.required<number>();
  /** Whether each folder has a menu, with its one item «ویرایش کد» (issue #137). */
  readonly canEditCodes = input.required<boolean>();

  readonly branchChosen = output<ProductBranch>();
  readonly folderToggled = output<{ readonly folderId: string; readonly open: boolean }>();
  readonly codeEdited = output<FolderAction>();

  protected readonly headingId = `product-tree-${nextPaneId++}`;
  protected readonly everything = ALL_PRODUCTS;
  protected readonly unclassified = UNCLASSIFIED_PRODUCTS;

  /** Kept from the click: the menu item is gone by the time a dialog it opened closes. */
  protected menuTrigger: HTMLElement | undefined;

  protected readonly rows = computed(() => {
    const open = this.openFolders();
    const rowsOf = (nodes: readonly ProductFolderNode[], level: number): FolderRow[] =>
      nodes.flatMap((node) => [
        { node, level },
        ...(open.has(node.folder.id) ? rowsOf(node.children, level + 1) : []),
      ]);
    return rowsOf(this.folders(), 0);
  });

  protected readonly levelOf = ({ level }: FolderRow): number => level;
  protected readonly idOf = ({ node }: FolderRow): string => node.folder.id;
  protected readonly trackById = (_index: number, { node }: FolderRow): string => node.folder.id;

  protected isOpen({ id }: AppProductFolder): boolean {
    return this.openFolders().has(id);
  }

  protected isChosen({ id }: AppProductFolder): boolean {
    const branch = this.branch();
    return branch.kind === 'folder' && branch.folderId === id;
  }

  /** The row's own buttons are not a choice of the folder. */
  protected onRowClick(folder: AppProductFolder, event: MouseEvent): void {
    if ((event.target as Element).closest('button') === null) {
      this.choose(folder);
    }
  }

  protected choose({ id }: AppProductFolder): void {
    this.branchChosen.emit({ kind: 'folder', folderId: id });
  }

  protected toggle(folder: AppProductFolder): void {
    this.folderToggled.emit({ folderId: folder.id, open: !this.isOpen(folder) });
  }

  /** The arrow keys open and close folders in the tree itself; it also echoes every change made
   * through `openFolders`, which is no news. */
  protected onExpandedChange(folder: AppProductFolder, open: boolean): void {
    if (this.isOpen(folder) !== open) {
      this.folderToggled.emit({ folderId: folder.id, open });
    }
  }
}
