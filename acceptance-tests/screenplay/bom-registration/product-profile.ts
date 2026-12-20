import { Check, d, Question, QuestionAdapter, Task } from '@serenity-js/core';
import { equals, includes, isPresent } from '@serenity-js/assertions';
import {
  Attribute,
  Click,
  Enter,
  isVisible,
  Text,
  Value,
} from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { isGone } from '../common/is-gone';
import { fromRenderedNumber, withLatinDigits } from '../common/persian-digits';
import { WaitUntil } from '../common/polling';
import { TextsAtOnce } from '../common/texts-at-once';
import { ManufacturingInstructionsPage as MiPage } from '../ui/manufacturing-instructions-page';
import { ProductListPage } from '../ui/product-list-page';
import {
  ProductProfilePage,
  ProductProfileTab,
} from '../ui/product-profile-page';
import { ProductsPage } from '../ui/products-page';
import {
  EnsureTheMiFormIsOpenForProduct,
  EnsureTheProductOfTheMiFormIsLocked,
  MiSpec,
  RegisterMi,
} from './manufacturing-instruction';
import { FindTheProduct } from './product-list';
import { pathOf, segmentsOf } from './product-path';
import { WaitForTheProductFormToBeAnswered } from './products-form';
import { LocateProductsPage } from './products-page-visit';
import {
  EnsureTheMiOfTheStandardBomFormIsLocked,
  EnsureTheStandardBomFormIsOpenForMi,
  RegisterStandardBomInTheOpenForm,
} from './standard-bom-offer';

/**
 * A product's own page, «پرونده محصول» (`/products/:id`): its specifications, MIs and standard BOMs,
 * and the forms opened from it, with the product or the MI already fixed (browsing-products.feature,
 * registring-product.feature's «جزئیات محصول»). Browser throughout: the page is what a person reads.
 */

// ---------------------------------------------------------------------------------------------
// Opening it

/** Clicks product `name` in the list as it stands, and waits for its page. */
const FollowTheProductInTheList = (name: string): Task =>
  Task.where(
    d`#actor follows "${name}" to its page`,
    WaitUntil(ProductListPage.product(name), isVisible()),
    Click.on(ProductListPage.product(name)),
    WaitUntil(ProductProfilePage.heading(name), isVisible()),
  );

/** «پرونده محصول «…» را باز می کند» / «روی محصول «…» در فهرست محصولات کلیک می کند» — found in the
 * list of a freshly opened page, then followed. */
export const OpenTheProductProfile = (name: string): Task =>
  Task.where(
    d`#actor opens the page of product "${name}"`,
    LocateProductsPage(),
    FindTheProduct(name),
    FollowTheProductInTheList(name),
  );

/** «پرونده محصول «…» را از فهرست باز می کند و به فهرست محصولات برمی گردد» — by the page's own link,
 * the list left exactly as the earlier steps made it. */
export const VisitTheProductProfileAndComeBack = (name: string): Task =>
  Task.where(
    d`#actor visits the page of product "${name}" and comes back`,
    FollowTheProductInTheList(name),
    Click.on(ProductProfilePage.backLink()),
    WaitUntil(ProductsPage.heading(), isVisible()),
  );

const OpenTheTab = (tab: ProductProfileTab): Task =>
  Task.where(
    d`#actor opens the tab «${tab}»`,
    WaitUntil(ProductProfilePage.tab(tab), isVisible()),
    Click.on(ProductProfilePage.tab(tab)),
    WaitUntil(
      Attribute.called('aria-selected').of(ProductProfilePage.tab(tab)),
      equals('true'),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Specifications

/** What the page gives for each of `terms`; `(missing)` where it has no such term. */
const TheSpecificationsOf = (
  terms: string[],
): QuestionAdapter<Record<string, string>> =>
  Question.about(d`the product's ${terms}`, async (actor) => {
    const shown = await actor.answer(TextsAtOnce(ProductProfilePage.terms()));
    const values = await actor.answer(TextsAtOnce(ProductProfilePage.values()));
    return Object.fromEntries(
      terms.map((term) => [term, values[shown.indexOf(term)] ?? '(missing)']),
    );
  });

/** «مشخصات محصول به صورت زیر باشد:» — the terms stated; the page may show more. */
export const EnsureTheSpecificationsAre = (
  expected: Record<string, string>,
): Task =>
  Task.where(
    d`#actor ensures the product's specifications are ${expected}`,
    WaitUntil(TheSpecificationsOf(Object.keys(expected)), equals(expected)),
  );

/** «در جزئیات محصول نام «…» نمایش داده شود» */
export const EnsureTheProductProfileShowsTheName = (name: string): Task =>
  EnsureTheSpecificationsAre({ 'نام کامل': name });

/** «پوشه محصول در جزئیات آن «A › B» باشد» — «ریشه» for the empty path. */
export const EnsureTheProductProfileShowsThePath = (path: string): Task =>
  EnsureTheSpecificationsAre({
    'مسیر در درخت': pathOf(segmentsOf(path)) || 'ریشه',
  });

/** «ویرایش و تعریف محصول مشابه در جزئیات محصول به او پیشنهاد شود» */
export const EnsureTheProductProfileOffersEditAndSimilarProduct = (): Task =>
  Task.where(
    '#actor ensures the product page offers editing and a similar product',
    WaitUntil(ProductProfilePage.editButton(), isVisible()),
    WaitUntil(ProductProfilePage.similarProductButton(), isVisible()),
  );

// ---------------------------------------------------------------------------------------------
// The product form, opened from the page

/** «از جزئیات محصول «…» نام آن را به «…» تغییر می دهد» — the edit form, waited for until it holds the
 * name so that typing is not overwritten; saved, so it closes. */
export const RenameProductFromItsProfile = (
  name: string,
  newName: string,
): Task =>
  Task.where(
    d`#actor renames product "${name}" to "${newName}" from its page`,
    OpenTheProductProfile(name),
    Click.on(ProductProfilePage.editButton()),
    WaitUntil(ProductsPage.nameField(), isPresent()),
    WaitUntil(Value.of(ProductsPage.nameField()), equals(name)),
    Enter.theValue(newName).into(ProductsPage.nameField()),
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
    WaitUntil(ProductsPage.submitButton(), isGone()),
  );

/** «تعریف محصول مشابه» on the page: the new product form. Filling it in is `similar-product.ts`'s. */
export const OpenTheSimilarProductFormFromTheProfileOf = (name: string): Task =>
  Task.where(
    d`#actor opens the similar product form of "${name}" from its page`,
    OpenTheProductProfile(name),
    Click.on(ProductProfilePage.similarProductButton()),
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
  );

// ---------------------------------------------------------------------------------------------
// MIs

/** One MI as the page lists it. */
export interface ProfileMi {
  miCode: string;
  standardLength: string;
}

const byMiCode = (mis: ProfileMi[]): ProfileMi[] =>
  [...mis].sort((a, b) => a.miCode.localeCompare(b.miCode));

/** «MI-100 … متراژ استاندارد: ۱٬۰۰۰ متر …» */
const miFrom = (header: string): ProfileMi => {
  const read = /^([A-Za-z0-9-]+).*?متراژ استاندارد:\s*([\d.]+)/.exec(
    fromRenderedNumber(header),
  );
  return {
    miCode: read?.[1] ?? `(unreadable: ${header})`,
    standardLength: read ? String(Number(read[2])) : '',
  };
};

/** «روش های تولید جزئیات محصول به صورت زیر باشند:» — exactly those MIs, in any order. */
export const EnsureTheProductProfileListsTheMis = (
  expected: ProfileMi[],
): Task =>
  Task.where(
    d`#actor ensures the product page lists the MIs ${expected}`,
    OpenTheTab('روش‌های تولید (MI)'),
    WaitUntil(
      Question.about("the product page's MIs", async (actor) =>
        byMiCode(
          (await actor.answer(TextsAtOnce(ProductProfilePage.miHeaders()))).map(
            miFrom,
          ),
        ),
      ),
      equals(
        byMiCode(
          expected.map(({ miCode, standardLength }) => ({
            miCode: withLatinDigits(miCode),
            standardLength: String(Number(withLatinDigits(standardLength))),
          })),
        ),
      ),
    ),
  );

/** «در جزئیات محصول گفته شود که برای این محصول هنوز روش تولیدی تعریف نشده است» */
export const EnsureTheProductProfileSaysThereIsNoMi = (): Task =>
  Task.where(
    '#actor ensures the product page says the product has no MI yet',
    OpenTheTab('روش‌های تولید (MI)'),
    WaitUntil(
      Text.of(ProductProfilePage.tabContent('روش‌های تولید (MI)')),
      includes('برای این محصول هنوز روش تولیدی تعریف نشده است'),
    ),
  );

/** «در پرونده محصول «…» روش تولید «…» را باز می کند» — its panel, in the MI tab. */
export const OpenMiInTheProductProfile = (
  productName: string,
  miCode: string,
): Task =>
  Task.where(
    d`#actor opens MI "${miCode}" in the page of product "${productName}"`,
    OpenTheProductProfile(productName),
    OpenTheTab('روش‌های تولید (MI)'),
    WaitUntil(ProductProfilePage.miHeader(miCode), isPresent()),
    Check.whether(
      Attribute.called('aria-expanded').of(ProductProfilePage.miHeader(miCode)),
      equals('true'),
    )
      .andIfSo()
      .otherwise(Click.on(ProductProfilePage.miHeader(miCode))),
    WaitUntil(ProductProfilePage.compositionOf(miCode), isPresent()),
  );

/** One line of an MI's composition: a component and its materials, «، »-separated and in order. */
export interface CompositionRow {
  component: string;
  materials: string;
}

const TheCompositionShownFor = (
  miCode: string,
): QuestionAdapter<CompositionRow[]> =>
  Question.about(d`the composition shown for "${miCode}"`, async (actor) => {
    const table = ProductProfilePage.compositionOf(miCode);
    const headers = await actor.answer(
      TextsAtOnce(ProductProfilePage.columnHeadersOf(table)),
    );
    const rows: CompositionRow[] = [];
    for (const row of await actor.answer(ProductProfilePage.rowsOf(table))) {
      const cells = await actor.answer(
        TextsAtOnce(ProductProfilePage.cellsOf(row)),
      );
      // The header row holds no cell.
      if (cells.length > 0) {
        rows.push({
          component: cells[headers.indexOf('جز')] ?? '(missing)',
          materials: cells[headers.indexOf('مواد اولیه')] ?? '(missing)',
        });
      }
    }
    return rows;
  });

/** «اجزای روش تولید «…» در پرونده محصول به ترتیب زیر باشند:» — exactly, in that order. */
export const EnsureTheProductProfileShowsTheComposition = (
  miCode: string,
  expected: CompositionRow[],
): Task =>
  Task.where(
    d`#actor ensures the product page shows "${miCode}" made of ${expected}`,
    WaitUntil(TheCompositionShownFor(miCode), equals(expected)),
  );

/** «از پرونده محصول «…» روش تولید «…» را با متراژ استاندارد … ثبت می کند» — the MI form, the product
 * shown and not asked for; saved, so it closes. */
export const RegisterMiFromTheProductProfile = (
  productName: string,
  spec: Omit<MiSpec, 'productName'>,
): Task =>
  Task.where(
    d`#actor registers MI "${spec.miCode}" from the page of product "${productName}"`,
    OpenTheProductProfile(productName),
    OpenTheTab('روش‌های تولید (MI)'),
    WaitUntil(ProductProfilePage.defineMiButton(), isPresent()),
    Click.on(ProductProfilePage.defineMiButton()),
    EnsureTheMiFormIsOpenForProduct(productName),
    EnsureTheProductOfTheMiFormIsLocked(),
    RegisterMi.inTheOpenForm(spec),
    WaitUntil(MiPage.newMiFormHeading(), isGone()),
  );

// ---------------------------------------------------------------------------------------------
// Standard BOMs

/** «از پرونده محصول «…» برای روش تولید «…» آنالیز استانداردی با وزن … ثبت می کند» — from the MI's own
 * panel, so the MI is fixed too. */
export const RegisterStandardBomFromTheProductProfile = (
  productName: string,
  miCode: string,
  line: { componentName: string; materialName: string; weight: number },
): Task =>
  Task.where(
    d`#actor registers a standard BOM of MI "${miCode}" from the page of product "${productName}"`,
    OpenMiInTheProductProfile(productName, miCode),
    Click.on(ProductProfilePage.defineStandardBomButton()),
    EnsureTheStandardBomFormIsOpenForMi(miCode),
    EnsureTheMiOfTheStandardBomFormIsLocked(),
    RegisterStandardBomInTheOpenForm(miCode, line),
  );

/** «آنالیزهای استاندارد پرونده محصول «…» را باز می کند» */
export const OpenTheStandardBomsOfTheProductProfile = (
  productName: string,
): Task =>
  Task.where(
    d`#actor opens the standard BOMs in the page of product "${productName}"`,
    OpenTheProductProfile(productName),
    OpenTheTab('آنالیزهای استاندارد'),
  );

/** «آنالیزهای استاندارد پرونده محصول «…» را با کد MI «…» فیلتر می کند» */
export const FilterTheStandardBomsOfTheProductProfile = (
  productName: string,
  miCode: string,
): Task =>
  Task.where(
    d`#actor filters the standard BOMs of product "${productName}" by MI "${miCode}"`,
    OpenTheStandardBomsOfTheProductProfile(productName),
    ChooseFromSelect(ProductProfilePage.miFilter(), miCode),
  );

/** One standard BOM as the page lists it. */
export interface ProfileStandardBom {
  miCode: string;
  current: boolean;
  active: string;
}

const TheStandardBomsShown = (): QuestionAdapter<ProfileStandardBom[]> =>
  Question.about("the product page's standard BOMs", async (actor) => {
    const standardBoms: ProfileStandardBom[] = [];
    for (const header of await actor.answer(
      ProductProfilePage.standardBomHeaders(),
    )) {
      const [miCode] = await actor.answer(
        TextsAtOnce(ProductProfilePage.standardBomMiCode(header)),
      );
      const current = await actor.answer(
        TextsAtOnce(ProductProfilePage.standardBomCurrent(header)),
      );
      const [active] = await actor.answer(
        TextsAtOnce(ProductProfilePage.standardBomActive(header)),
      );
      standardBoms.push({
        miCode: miCode ?? '(missing)',
        current: current.length > 0,
        active: active ?? '(missing)',
      });
    }
    return standardBoms;
  });

/** «آنالیزهای استاندارد پرونده محصول به صورت زیر باشند:» — exactly, in that order: by MI code, then
 * oldest first. */
export const EnsureTheProductProfileListsTheStandardBoms = (
  expected: ProfileStandardBom[],
): Task =>
  Task.where(
    d`#actor ensures the product page lists the standard BOMs ${expected}`,
    WaitUntil(TheStandardBomsShown(), equals(expected)),
  );
