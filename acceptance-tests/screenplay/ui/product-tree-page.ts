import { Answerable } from '@serenity-js/core';
import { By, PageElement, PageElements } from '@serenity-js/web';

/**
 * Lean Page Object for the tree pane of `/products` (product-tree.feature,
 * browsing-products.feature; markup contract in
 * `docs/superpowers/plans/2026-12-16-product-management-ux.md`). Locates elements and reports what
 * they say — nothing else; the behaviour is `screenplay/bom-registration/product-tree-browsing.ts`.
 *
 * The tree holds **folders only**; products are rows of the list beside it
 * (`product-list-page.ts`). A folder is a `treeitem` named by its own name, rendered only while its
 * parents are open, so one name may stand in several branches: a folder is found by its path,
 * walking `aria-level` and `aria-label`. ASSUMPTION: the name is an `aria-label`, since the node
 * also holds its count and buttons, and `aria-level` is the one `mat-tree` sets.
 *
 * ASSUMPTION until a suite run confirms it: everything here follows the contract, not a rendered
 * page.
 */

const pane = () =>
  PageElement.located(
    By.role('region', { name: 'درخت محصولات', exact: true }),
  ).describedAs('product tree pane');

const tree = () =>
  PageElement.located(By.role('tree', { name: 'درخت محصولات', exact: true }))
    .of(pane())
    .describedAs('product tree');

const unclassifiedButton = () =>
  PageElement.located(
    By.role('button', { name: 'محصولات طبقه‌بندی‌نشده', exact: true }),
  )
    .of(pane())
    .describedAs('unclassified products button');

/** What «ویرایش کد» opens, named by its title. */
const folderCodeDialog = () =>
  PageElement.located(
    By.role('dialog', { name: 'ویرایش کد پوشه', exact: true }),
  ).describedAs('folder code dialog');

export const ProductTreePage = {
  /** «پنهان کردن درخت» or «نمایش درخت», whichever it says now. */
  visibilityButton: () =>
    PageElement.located(
      By.role('button', { name: /^(پنهان کردن|نمایش) درخت$/ }),
    ).describedAs('product tree visibility button'),

  /** The same button while the tree is hidden. */
  showButton: () =>
    PageElement.located(
      By.role('button', { name: 'نمایش درخت', exact: true }),
    ).describedAs('show the product tree button'),

  /** Every folder shown, top to bottom. */
  folderNodes: () =>
    PageElements.located(By.role('treeitem'))
      .of(tree())
      .describedAs('folders of the product tree'),

  /** «باز کردن <name>» of one node; absent while it is open. */
  openFolderButton: (node: Answerable<PageElement>, name: string) =>
    PageElement.located(
      By.role('button', { name: `باز کردن ${name}`, exact: true }),
    )
      .of(node)
      .describedAs(`open folder "${name}" button`),

  /** The number of products under a folder. Structural, so the accessibility gate does not protect
   * it. */
  countOf: (node: Answerable<PageElement>) =>
    PageElement.located(By.css('.tree-row__count'))
      .of(node)
      .describedAs("the folder's product count"),

  unclassifiedButton,

  /** Structural, ungated. */
  unclassifiedCount: () =>
    PageElement.located(By.css('.tree-root__count'))
      .of(unclassifiedButton())
      .describedAs('unclassified product count'),

  /** A folder's menu trigger, «گزینه‌های <name>» (System Admin only). */
  folderMenuButton: (node: Answerable<PageElement>, name: string) =>
    PageElement.located(
      By.role('button', { name: `گزینه‌های ${name}`, exact: true }),
    )
      .of(node)
      .describedAs(`menu button of folder "${name}"`),

  /** The one item of that menu. */
  editCodeMenuItem: () =>
    PageElement.located(
      By.role('menuitem', { name: 'ویرایش کد', exact: true }),
    ).describedAs('edit folder code menu item'),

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
