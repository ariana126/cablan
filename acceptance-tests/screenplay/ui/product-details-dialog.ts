import { By, PageElement, PageElements } from '@serenity-js/web';

/**
 * Lean Page Object for issue #139's product details dialog on `/products` (design
 * `docs/superpowers/specs/2026-11-29-product-details-dialog-design.md`): clicking a product's
 * `treeitem` (`product-tree-page.ts#node`) opens it. Locates elements and reports what they say —
 * nothing else; the behaviour that uses them lives in
 * `screenplay/bom-registration/product-details-dialog.ts`.
 *
 * Every locator here is an ASSUMPTION, written against the dispatch's markup contract while the
 * frontend builds the dialog in parallel, until a suite run confirms it.
 */

/** ASSUMPTION: a Material dialog whose title, «جزئیات محصول», is its accessible name. */
const dialog = () =>
  PageElement.located(
    By.role('dialog', { name: 'جزئیات محصول', exact: true }),
  ).describedAs('product details dialog');

const buttonNamed = (name: string) =>
  PageElement.located(By.role('button', { name, exact: true }))
    .of(dialog())
    .describedAs(`product details button "${name}"`);

/** ASSUMPTION: the ordered list «اجزای محصول» (`aria-label`), one `listitem` per component. */
const componentList = () =>
  PageElement.located(By.role('list', { name: 'اجزای محصول', exact: true }))
    .of(dialog())
    .describedAs('product details component list');

export const ProductDetailsDialog = {
  dialog,

  /**
   * ASSUMPTION: the details are a description list — one `<dt>` term («نام کامل», «نام», «کد»,
   * «کد کامل», «پوشه») and one `<dd>` value each, read pairwise in rendered order, as
   * `pm-dashboard-page.ts`'s panels are. Structural, so the accessibility gate does **not** protect
   * these two: a change to the list's markup breaks them with no other check failing first.
   */
  terms: () =>
    PageElements.located(By.css('dl dt'))
      .of(dialog())
      .describedAs('product details terms'),

  values: () =>
    PageElements.located(By.css('dl dd'))
      .of(dialog())
      .describedAs('product details values'),

  /** ASSUMPTION: each item holds the component's name, then «مواد اولیه: <m1>، <m2>…». */
  components: () =>
    PageElements.located(By.role('listitem'))
      .of(componentList())
      .describedAs('product details components'),

  /**
   * ASSUMPTION (MI, plan `2026-12-07-manufacturing-information.md`): the product's MIs, a table
   * named «روش‌های تولید» (`aria-label`) with the column headers «کد MI» and «متراژ استاندارد».
   */
  miTable: () =>
    PageElement.located(
      By.role('table', { name: 'روش‌های تولید', exact: true }),
    )
      .of(dialog())
      .describedAs('product details MI table'),

  /** ASSUMPTION: the MI table's body rows (`role="row"` holding cells, not headers). */
  miRows: () =>
    PageElements.located(By.css('tbody tr, [role="row"]:has([role="cell"])'))
      .of(
        PageElement.located(
          By.role('table', { name: 'روش‌های تولید', exact: true }),
        ).of(dialog()),
      )
      .describedAs('product details MI rows'),

  /** ASSUMPTION: the MI table's header cells, in order. */
  miHeaders: () =>
    PageElements.located(By.role('columnheader'))
      .of(
        PageElement.located(
          By.role('table', { name: 'روش‌های تولید', exact: true }),
        ).of(dialog()),
      )
      .describedAs('product details MI headers'),

  /** ASSUMPTION: where the product has no MI, the dialog's text says «برای این محصول هنوز روش
   * تولیدی تعریف نشده است». Located by that text, so it is ungated. */
  noMiNote: () =>
    PageElement.located(
      By.cssContainingText('p', 'هنوز روش تولیدی تعریف نشده است'),
    )
      .of(dialog())
      .describedAs('product details note that there is no MI'),

  /** ASSUMPTION: «ویرایش» — closes the details and opens the product edit form. */
  editButton: () => buttonNamed('ویرایش'),

  /** ASSUMPTION: «تعریف محصول مشابه» — closes the details and opens the new product form, filled
   * from this product. */
  similarProductButton: () => buttonNamed('تعریف محصول مشابه'),

  /** ASSUMPTION: «بستن». */
  closeButton: () => buttonNamed('بستن'),
};
