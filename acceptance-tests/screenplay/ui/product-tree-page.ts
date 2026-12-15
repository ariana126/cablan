import { matches } from '@serenity-js/assertions';
import { By, PageElement, PageElements, Text } from '@serenity-js/web';

/**
 * Lean Page Object for the product tree on `/products` (product-tree.feature; design
 * `docs/superpowers/specs/2026-11-28-product-tree-design.md`, UI). Locates elements and reports
 * what they say — nothing else; the behaviour that uses them lives in
 * `screenplay/bom-registration/{products-form,product-folders,product-tree-products,
 * product-tree-search,product-tree-correction}.ts`. The page's heading and the product form stay on
 * `products-page.ts`.
 *
 * The locators are the plan's **locator contract** (`docs/superpowers/plans/2026-11-28-product-tree.md`,
 * QA), which the frontend built to. They are confirmed against its source
 * (`frontend/src/app/features/products/`) and a green suite run (CI 46213521078). They are
 * accessible names (role and visible text), so the accessibility gate protects them, except
 * `folderDeletionConfirmation`, whose comment explains.
 *
 * The tree is a flat `mat-tree` named «درخت محصولات». Each `mat-tree-node` is a `treeitem` whose
 * `aria-label` is the node's own name. Only the contents of open folders are rendered, and a search
 * opens the folders above every match (`filterProductTree`). The search box
 * (`app-table-search`, `type="text"`) is drawn only while the tree has nodes.
 */

/** «گزینه‌های <name>» — the word carries a zero-width non-joiner (U+200C). */
const NODE_MENU_PREFIX = 'گزینه‌های';

const tree = () =>
  PageElement.located(
    By.role('tree', { name: 'درخت محصولات', exact: true }),
  ).describedAs('product tree');

const dialogNamed = (name: string) =>
  PageElement.located(By.role('dialog', { name, exact: true })).describedAs(
    `dialog "${name}"`,
  );

/** The folder dialog in either mode, named by its title: «پوشه جدید» to register, «ویرایش پوشه»
 * to edit. */
const folderDialog = () =>
  PageElement.located(
    By.role('dialog', { name: /^(پوشه جدید|ویرایش پوشه)$/ }),
  ).describedAs('folder dialog');

/**
 * The folder deletion confirmation: the open dialog whose text says «<N> پوشه حذف خواهند شد», or
 * «۱ پوشه حذف خواهد شد» for one folder
 * (`confirm-delete-folder-dialog.ts`; the count is in Persian digits). It is found by its body
 * text, not by an accessible name, so the accessibility gate does **not** protect this locator.
 * Rewording that sentence breaks it without any other check failing first.
 */
const folderDeletionConfirmation = () =>
  PageElements.located(By.role('dialog'))
    .where(Text, matches(/پوشه حذف خواهن?د شد/))
    .first()
    .describedAs('folder deletion confirmation');

export const ProductTreePage = {
  tree,

  /** One node, folder or product, named by its own name (not its path). A node inside a closed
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

  /** The toolbar's «پوشه جدید» — a folder at the root. */
  newFolderButton: () =>
    PageElement.located(
      By.role('button', { name: 'پوشه جدید', exact: true }),
    ).describedAs('new folder button'),

  /** A closed folder's «باز کردن <name>» — drawn only when the folder holds something. Confirmed
   * against `products-page.ts`. */
  openFolderButton: (name: string) =>
    PageElement.located(
      By.role('button', { name: `باز کردن ${name}`, exact: true }),
    ).describedAs(`open button of folder "${name}"`),

  /** A node's menu trigger, «گزینه‌های <name>». */
  nodeMenuButton: (name: string) =>
    PageElement.located(
      By.role('button', { name: `${NODE_MENU_PREFIX} ${name}`, exact: true }),
    ).describedAs(`menu button of node "${name}"`),

  /** An item of the open node menu: «پوشه جدید در اینجا», «محصول جدید در اینجا», «ویرایش»,
   * «انتقال», «تعریف محصول مشابه», «حذف». One menu is open at a time. */
  nodeMenuItem: (label: string) =>
    PageElement.located(
      By.role('menuitem', { name: label, exact: true }),
    ).describedAs(`node menu item "${label}"`),

  // -------------------------------------------------------------------------------------------
  // Folder dialog — heading «پوشه جدید» / «ویرایش پوشه», field «نام», submit «ثبت»; «کد» only when
  // editing (issue #148)

  folderDialog,

  folderNameField: () =>
    PageElement.located(By.role('textbox', { name: 'نام', exact: true }))
      .of(folderDialog())
      .describedAs('folder name field'),

  folderCodeField: () =>
    PageElement.located(By.role('textbox', { name: 'کد', exact: true }))
      .of(folderDialog())
      .describedAs('folder code field'),

  folderSubmitButton: () =>
    PageElement.located(By.role('button', { name: 'ثبت', exact: true }))
      .of(folderDialog())
      .describedAs('folder submit button'),

  // -------------------------------------------------------------------------------------------
  // Move dialog — heading «انتقال <name>», combobox «مقصد» (option «ریشه») and nothing else, submit
  // «انتقال»

  moveDialog: (name: string) => dialogNamed(`انتقال ${name}`),

  destinationField: (name: string) =>
    PageElement.located(By.role('combobox', { name: 'مقصد', exact: true }))
      .of(dialogNamed(`انتقال ${name}`))
      .describedAs(`destination field of moving "${name}"`),

  moveSubmitButton: (name: string) =>
    PageElement.located(By.role('button', { name: 'انتقال', exact: true }))
      .of(dialogNamed(`انتقال ${name}`))
      .describedAs(`move button of moving "${name}"`),

  /** An option of whichever picker is open, matched by `name`. The overlay lives outside the
   * dialog. Folder pickers (`folder-options.ts`) offer «ریشه», then each folder by its full name. */
  option: (name: RegExp) =>
    PageElement.located(By.role('option', { name })).describedAs(
      `option matching ${name}`,
    ),

  // -------------------------------------------------------------------------------------------
  // Folder deletion confirmation — «<N> پوشه حذف خواهند شد» (one: «… خواهد شد»), «حذف», «انصراف»

  folderDeletionConfirmation,

  confirmFolderDeletionButton: () =>
    PageElement.located(By.role('button', { name: 'حذف', exact: true }))
      .of(folderDeletionConfirmation())
      .describedAs('confirm folder deletion button'),

  cancelFolderDeletionButton: () =>
    PageElement.located(By.role('button', { name: 'انصراف', exact: true }))
      .of(folderDeletionConfirmation())
      .describedAs('cancel folder deletion button'),
};
