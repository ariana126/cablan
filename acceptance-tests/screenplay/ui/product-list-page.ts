import { By, PageElement } from '@serenity-js/web';
import { SelectsPage } from './selects';

/**
 * Lean Page Object for the list pane of `/products`: the path of the chosen branch, the search, the
 * filters and the product table (markup contract in
 * `docs/superpowers/plans/2026-12-16-product-management-ux.md`). Locates elements and reports what
 * they say — nothing else; the behaviour is `screenplay/bom-registration/product-list.ts`.
 *
 * Every locator is scoped to the region «فهرست محصولات», since the tree pane and the dialogs use
 * some of the same names. ASSUMPTION until a suite run confirms it: everything here follows the
 * contract, not a rendered page. The class anchors (`td.mat-column-*`, `.product-row__path`,
 * `.product-count`) are not protected by the accessibility gate.
 */

/**
 * The label the page shows for a filter the Gherkin names. browsing-products says «روش تولید»
 * (business wording), while the page labels that filter «روش تولید (MI)» since issue #167; every
 * other filter is shown as it is named.
 */
const FILTER_LABEL_SHOWN_FOR: Record<string, string> = {
  'روش تولید': 'روش تولید (MI)',
};

export const filterLabelShownFor = (filter: string): string =>
  FILTER_LABEL_SHOWN_FOR[filter] ?? filter;

const pane = () =>
  PageElement.located(
    By.role('region', { name: 'فهرست محصولات', exact: true }),
  ).describedAs('product list pane');

const table = () =>
  PageElement.located(By.role('table', { name: 'فهرست محصولات', exact: true }))
    .of(pane())
    .describedAs('product table');

const pathBar = () =>
  PageElement.located(
    By.role('navigation', { name: 'مسیر در درخت', exact: true }),
  )
    .of(pane())
    .describedAs('path of the chosen branch');

const nameLink = (fullName: string) =>
  PageElement.located(By.role('link', { name: fullName, exact: true }));

/** Every row's cell of one column, top to bottom: read together, so that the n-th of each column is
 * the same row's. */
const column = (name: string) =>
  PageElement.located(By.css(`td.mat-column-${name}`))
    .of(table())
    .describedAs(`${name} column of the product table`);

export const ProductListPage = {
  /** Holds what the pane says, «محصولی با این شرایط پیدا نشد.» included. */
  pane,
  table,

  // The path

  /** The path's buttons, one per ancestor: read together (`common/texts-at-once.ts`). */
  ancestors: () =>
    PageElement.located(By.role('button'))
      .of(pathBar())
      .describedAs('ancestors of the chosen branch'),

  ancestor: (name: string) =>
    PageElement.located(By.role('button', { name, exact: true }))
      .of(pathBar())
      .describedAs(`ancestor "${name}" of the chosen branch`),

  /** The path's last part, the chosen branch itself. */
  currentBranch: () =>
    PageElement.located(By.css('[aria-current="page"]'))
      .of(pathBar())
      .describedAs('chosen branch'),

  // Search and filters

  /** Wait for it with `isPresent()`, not `isVisible()`: while it is empty and unfocused, its label
   * covers the input's centre and the visibility hit-test never finds it (CLAUDE.md, "Waiting"). */
  searchBox: () =>
    PageElement.located(
      By.role('textbox', { name: 'جستجو در محصولات', exact: true }),
    )
      .of(pane())
      .describedAs('product search box'),

  /** «همین شاخه» / «تمام محصولات», there only while a branch is chosen. */
  scopeSelect: () =>
    SelectsPage.selectNamed('محدوده جستجو')
      .of(pane())
      .describedAs('search scope select'),

  /** Unfolds the filters; its name may go on to say how many are set. */
  filtersButton: () =>
    PageElement.located(By.role('button', { name: /^فیلترها/ }))
      .of(pane())
      .describedAs('filters button'),

  /** «خانواده محصول», «روش تولید (MI)» or an attribute, by its name (`filterLabelShownFor`). */
  filterSelect: (filter: string) =>
    SelectsPage.selectNamed(filterLabelShownFor(filter))
      .of(pane())
      .describedAs(`«${filter}» filter`),

  /** The remove button of the chip «<filter>: <value>» — there exactly while that filter is set. */
  removeFilterButton: (chip: string) =>
    PageElement.located(
      By.role('button', { name: `حذف فیلتر ${chip}`, exact: true }),
    )
      .of(pane())
      .describedAs(`remove filter "${chip}" button`),

  clearAllButton: () =>
    PageElement.located(
      By.role('button', { name: 'پاک کردن همه', exact: true }),
    )
      .of(pane())
      .describedAs('clear every filter button'),

  // The products

  /** «<N> محصول», across pages. */
  productCount: () =>
    PageElement.located(By.css('.product-count'))
      .of(pane())
      .describedAs('count of the products found'),

  /** The name links of every row: read together. */
  names: () =>
    PageElement.located(By.css('.mat-column-fullName a'))
      .of(table())
      .describedAs('names of the products listed'),

  /** The path under each name, none under an unclassified product's: read together. */
  paths: () =>
    PageElement.located(By.css('.product-row__path'))
      .of(table())
      .describedAs('paths of the products listed'),

  /** The product's name, a link to its page. */
  product: (fullName: string) =>
    nameLink(fullName).of(table()).describedAs(`product "${fullName}"`),

  /** The name cells whole: the name, and the path or «طبقه‌بندی‌نشده» under it. */
  nameCells: () => column('fullName'),
  fullCodes: () => column('fullCode'),
  miCounts: () => column('miCount'),

  /** A row's menu trigger, «گزینه‌های <full name>». */
  menuButtonOf: (fullName: string) =>
    PageElement.located(
      By.role('button', { name: `گزینه‌های ${fullName}`, exact: true }),
    )
      .of(table())
      .describedAs(`menu button of product "${fullName}"`),

  /** An item of the open row menu. One menu is open at a time. */
  menuItem: (label: string) =>
    PageElement.located(
      By.role('menuitem', { name: label, exact: true }),
    ).describedAs(`product menu item "${label}"`),
};
