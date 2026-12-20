import {
  Answerable,
  Check,
  d,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  includes,
  isPresent,
  not,
} from '@serenity-js/assertions';
import {
  Attribute,
  Click,
  Enter,
  isVisible,
  PageElement,
  Scroll,
  Text,
  Value,
} from '@serenity-js/web';
import {
  ChooseFromMultipleSelect,
  ChooseFromSelect,
} from '../common/choose-from-select';
import { isGone } from '../common/is-gone';
import { fromRenderedNumber } from '../common/persian-digits';
import { WaitUntil } from '../common/polling';
import { TextsAtOnce } from '../common/texts-at-once';
import { filterLabelShownFor, ProductListPage } from '../ui/product-list-page';
import { pathOf, segmentsOf } from './product-path';

/**
 * The product list beside the tree on `/products` (browsing-products.feature, product-tree.feature's
 * search rule): every product of the chosen branch, searched, filtered and acted on. Everything here
 * happens on the page already open (`products-page-visit.ts`).
 */

// ---------------------------------------------------------------------------------------------
// Searching and filtering

/** «محصولات را با «…» جستجو می کند» — within the chosen branch, unless the scope says otherwise. */
export const SearchTheProducts = (term: string): Task =>
  Task.where(
    d`#actor searches the products for "${term}"`,
    WaitUntil(ProductListPage.searchBox(), isPresent()),
    Enter.theValue(term).into(ProductListPage.searchBox()),
  );

/** «در محدوده «…» محصولات را با «…» جستجو می کند» */
export const SearchTheProductsWithin = (scope: string, term: string): Task =>
  Task.where(
    d`#actor searches "${scope}" for "${term}"`,
    ChooseFromSelect(ProductListPage.scopeSelect(), scope),
    SearchTheProducts(term),
  );

/** One value of one filter: «جنس هادی» = «مس». */
export interface ProductFilter {
  filter: string;
  value: string;
}

const UnfoldTheFilters = (): Task =>
  Task.where(
    '#actor unfolds the product filters',
    WaitUntil(ProductListPage.filtersButton(), isVisible()),
    Check.whether(
      Attribute.called('aria-expanded').of(ProductListPage.filtersButton()),
      equals('true'),
    )
      .andIfSo()
      .otherwise(Click.on(ProductListPage.filtersButton())),
    // Asked again before the page has redrawn, it would be clicked twice, folding them away.
    WaitUntil(
      Attribute.called('aria-expanded').of(ProductListPage.filtersButton()),
      equals('true'),
    ),
  );

/** «محصولات را با «…» برابر «…» (و «…» برابر «…») فیلتر می کند» — each set once its chip shows. */
export const FilterTheProductsBy = (...filters: ProductFilter[]): Task =>
  Task.where(
    d`#actor filters the products by ${filters}`,
    UnfoldTheFilters(),
    ...filters.flatMap(({ filter, value }) => [
      ChooseFromMultipleSelect(ProductListPage.filterSelect(filter), value),
      WaitUntil(
        ProductListPage.removeFilterButton(
          `${filterLabelShownFor(filter)}: ${value}`,
        ),
        isPresent(),
      ),
    ]),
  );

/** «فیلتر «ساختار کابل: UTP» را برمی دارد» */
export const RemoveTheProductFilter = (chip: string): Task =>
  Task.where(
    d`#actor removes the filter "${chip}"`,
    Click.on(ProductListPage.removeFilterButton(chip)),
    WaitUntil(ProductListPage.removeFilterButton(chip), isGone()),
  );

/** «همه فیلترهای محصولات را پاک می کند» */
export const ClearTheProductFilters = (): Task =>
  Task.where(
    '#actor clears every product filter',
    Click.on(ProductListPage.clearAllButton()),
  );

// ---------------------------------------------------------------------------------------------
// The path above the list

/** «در مسیر بالای فهرست روی «…» کلیک می کند» */
export const GoUpThePathTo = (ancestor: string): Task =>
  Task.where(
    d`#actor goes up the path to "${ancestor}"`,
    WaitUntil(ProductListPage.ancestor(ancestor), isVisible()),
    Click.on(ProductListPage.ancestor(ancestor)),
  );

const ThePathAboveTheList = (): QuestionAdapter<string> =>
  Question.about('the path above the product list', async (actor) =>
    pathOf([
      ...(await actor.answer(TextsAtOnce(ProductListPage.ancestors()))),
      ...(await actor.answer(TextsAtOnce(ProductListPage.currentBranch()))),
    ]),
  );

/** «مسیر بالای فهرست «تمام محصولات › شبکه» باشد» */
export const EnsureThePathAboveTheListIs = (path: string): Task =>
  Task.where(
    d`#actor ensures the path above the product list is "${path}"`,
    WaitUntil(ThePathAboveTheList(), equals(pathOf(segmentsOf(path)))),
  );

// ---------------------------------------------------------------------------------------------
// What the list shows

const sorted = (texts: string[]): string[] =>
  [...texts].sort((a, b) => a.localeCompare(b));

/** The number in «<N> محصول», or `undefined` while the page doesn't say it. */
const numberIn = (texts: string[]): number | undefined => {
  const digits = /\d+/.exec(fromRenderedNumber(texts[0] ?? ''));
  return digits ? Number(digits[0]) : undefined;
};

const TheCountOfProductsFound = (): QuestionAdapter<number | undefined> =>
  Question.about('the count of products found', async (actor) =>
    numberIn(await actor.answer(TextsAtOnce(ProductListPage.productCount()))),
  );

/** «تعداد محصولات پیدا شده N باشد» — across every page of the list. */
export const EnsureTheCountOfProductsFoundIs = (count: number): Task =>
  Task.where(
    d`#actor ensures ${count} products were found`,
    WaitUntil(TheCountOfProductsFound(), equals<number | undefined>(count)),
  );

interface ProductsShown {
  names: string[];
  found: number | undefined;
}

/**
 * «فهرست محصولات فقط «…، …» را نشان دهد» — exactly these products, in any order. The page's own count
 * is compared too: the table holds one page of 25, so its rows alone could not say «فقط».
 */
export const EnsureTheListShowsExactly = (fullNames: string[]): Task =>
  Task.where(
    d`#actor ensures the product list shows exactly ${fullNames}`,
    WaitUntil(
      Question.about<ProductsShown>(
        'what the product list shows',
        async (actor) => ({
          names: sorted(
            await actor.answer(TextsAtOnce(ProductListPage.names())),
          ),
          found: await actor.answer(TheCountOfProductsFound()),
        }),
      ),
      equals<ProductsShown>({
        names: sorted(fullNames),
        found: fullNames.length,
      }),
    ),
  );

/** «فقط محصول «X» همراه با پوشه های «A › B» نشان داده شود» — the one product, its path under it. */
export const EnsureOnlyTheProductWithItsPathIsShown = (
  fullName: string,
  path: string,
): Task =>
  Task.where(
    d`#actor ensures only "${fullName}" is shown, with the path "${path}"`,
    EnsureTheListShowsExactly([fullName]),
    WaitUntil(
      TextsAtOnce(ProductListPage.paths()),
      equals([pathOf(segmentsOf(path))]),
    ),
  );

/** What `column` says in the row of product `fullName`; `(missing)` while there is no such row. */
const TheCellOf = (
  fullName: string,
  column: Answerable<PageElement>,
): QuestionAdapter<string> =>
  Question.about(d`a cell of the row of "${fullName}"`, async (actor) => {
    const names = await actor.answer(TextsAtOnce(ProductListPage.names()));
    const cells = await actor.answer(TextsAtOnce(column));
    return cells[names.indexOf(fullName)] ?? '(missing)';
  });

/** «ردیف محصول «…» در فهرست محصولات کد کامل «…» و N روش تولید را نشان دهد» */
export const EnsureTheRowShows = (
  fullName: string,
  expected: { fullCode: string; miCount: number },
): Task =>
  Task.where(
    d`#actor ensures the row of "${fullName}" shows ${expected}`,
    WaitUntil(
      TheCellOf(fullName, ProductListPage.fullCodes()),
      equals(expected.fullCode),
    ),
    WaitUntil(
      Question.about(d`the MI count of "${fullName}"`, async (actor) =>
        fromRenderedNumber(
          await actor.answer(TheCellOf(fullName, ProductListPage.miCounts())),
        ),
      ),
      equals(String(expected.miCount)),
    ),
  );

/** «محصول «…» در فهرست محصولات با نشان طبقه بندی نشده دیده شود» */
export const EnsureTheProductIsMarkedUnclassified = (fullName: string): Task =>
  Task.where(
    d`#actor ensures "${fullName}" is marked unclassified`,
    WaitUntil(
      TheCellOf(fullName, ProductListPage.nameCells()),
      includes('طبقه‌بندی‌نشده'),
    ),
  );

/** «به او گفته شود که محصولی با این شرایط پیدا نشد» — said in place of the table. */
export const EnsureToldNoProductMatches = (): Task =>
  Task.where(
    '#actor ensures they are told no product matches',
    WaitUntil(
      Text.of(ProductListPage.pane()),
      includes('محصولی با این شرایط پیدا نشد'),
    ),
    Ensure.that(ProductListPage.table(), not(isPresent())),
  );

/** «جستجوی «UTP» و فیلتر «جنس هادی: مس» همچنان اعمال شده باشند» */
export const EnsureTheSearchAndFilterAreStillSet = (
  term: string,
  chip: string,
): Task =>
  Task.where(
    d`#actor ensures the search "${term}" and the filter "${chip}" are still set`,
    WaitUntil(Value.of(ProductListPage.searchBox()), equals(term)),
    WaitUntil(ProductListPage.removeFilterButton(chip), isPresent()),
  );

// ---------------------------------------------------------------------------------------------
// Reaching one product

/** Brings product `fullName` into view the way a person finds it in a long list: by searching for
 * its full name. */
export const FindTheProduct = (fullName: string): Task =>
  Task.where(
    d`#actor finds product "${fullName}" in the product list`,
    SearchTheProducts(fullName),
    WaitUntil(ProductListPage.product(fullName), isPresent()),
    Scroll.to(ProductListPage.product(fullName)),
    WaitUntil(ProductListPage.product(fullName), isVisible()),
  );

/** What the visitor sees once a form has saved a product: it, in the list of the page they are on. */
export const EnsureTheProductIsListed = FindTheProduct;

const PRODUCT_MENU_ITEMS = {
  edit: 'ویرایش',
  'create-similar-product': 'تعریف محصول مشابه',
  delete: 'حذف',
};

/** Finds product `fullName` on the open `/products` page and chooses `action` in its row's menu. */
export const ChooseProductAction = (
  fullName: string,
  action: keyof typeof PRODUCT_MENU_ITEMS,
): Task => {
  const item = ProductListPage.menuItem(PRODUCT_MENU_ITEMS[action]);
  return Task.where(
    d`#actor chooses ${action} in the menu of "${fullName}"`,
    FindTheProduct(fullName),
    Click.on(ProductListPage.menuButtonOf(fullName)),
    WaitUntil(item, isVisible()),
    Click.on(item),
  );
};
