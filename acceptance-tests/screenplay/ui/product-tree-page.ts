import { By, PageElement, PageElements } from '@serenity-js/web';

/**
 * Lean Page Object for the product tree on `/products` (product-tree.feature). Locates elements and
 * reports what they say — nothing else; the behaviour that uses them lives in
 * `screenplay/bom-registration/{products-form,product-tree-edits,product-tree-search}.ts`. The page's
 * heading and the product form stay on `products-page.ts`.
 *
 * The tree is a flat `mat-tree` named «درخت محصولات». Each `mat-tree-node` is a `treeitem` whose
 * `aria-label` is a folder's own name, or a product's full name: a manually named product's name is
 * its full name, and an automatically named one has none (`core/products/product-tree.ts` falls back
 * to the full name). Only the contents of open folders are rendered,
 * and a search opens the folders above every match (`filterProductTree`). The search box
 * (`app-table-search`, `type="text"`) is drawn only while the tree has nodes.
 */

/** «گزینه‌های <name>» — the word carries a zero-width non-joiner (U+200C). */
const NODE_MENU_PREFIX = 'گزینه‌های';

const tree = () =>
  PageElement.located(
    By.role('tree', { name: 'درخت محصولات', exact: true }),
  ).describedAs('product tree');

/** What «ویرایش کد» opens, named by its title (`product-folder-dialog.ts`). */
const folderCodeDialog = () =>
  PageElement.located(
    By.role('dialog', { name: 'ویرایش کد پوشه', exact: true }),
  ).describedAs('folder code dialog');

export const ProductTreePage = {
  tree,

  /** One node: a folder by its own name (not its path), a product by its full name. A node inside a closed
   * folder, or one the search filtered out, is not rendered. */
  node: (name: string) =>
    PageElement.located(By.role('treeitem', { name, exact: true }))
      .of(tree())
      .describedAs(`tree node "${name}"`),

  /** Every node the tree shows. */
  nodes: () =>
    PageElements.located(By.role('treeitem'))
      .of(tree())
      .describedAs('tree nodes'),

  /**
   * «جستجو در محصولات»: narrows the tree to products whose full name or full code holds the term.
   * Wait for it with `isPresent()`, not `isVisible()`. While it is empty and unfocused, its
   * label covers the input's centre and the visibility hit-test never finds the input
   * (CLAUDE.md, "Waiting").
   */
  searchBox: () =>
    PageElement.located(
      By.role('textbox', { name: 'جستجو در محصولات', exact: true }),
    ).describedAs('product tree search box'),

  /** A node's menu trigger, «گزینه‌های <name>». */
  nodeMenuButton: (name: string) =>
    PageElement.located(
      By.role('button', { name: `${NODE_MENU_PREFIX} ${name}`, exact: true }),
    ).describedAs(`menu button of node "${name}"`),

  /** An item of the open node menu — a product's «ویرایش», «تعریف محصول مشابه» and «حذف», a
   * folder's «ویرایش کد». One menu is open at a time. */
  nodeMenuItem: (label: string) =>
    PageElement.located(
      By.role('menuitem', { name: label, exact: true }),
    ).describedAs(`node menu item "${label}"`),

  folderCodeDialog,

  /** The dialog's one field, «کد». */
  folderCodeField: () =>
    PageElement.located(By.role('textbox', { name: 'کد', exact: true }))
      .of(folderCodeDialog())
      .describedAs('folder code field'),

  /** «ذخیره», as every other dialog of the classification. */
  folderSubmitButton: () =>
    PageElement.located(By.role('button', { name: 'ذخیره', exact: true }))
      .of(folderCodeDialog())
      .describedAs('folder code submit button'),
};
