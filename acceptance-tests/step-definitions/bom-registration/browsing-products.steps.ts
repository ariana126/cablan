import { DataTable, Given, Then, When } from '@cucumber/cucumber';
import { Activity, Actor, actorInTheSpotlight } from '@serenity-js/core';
import { itemsOf } from '../../screenplay/bom-registration/product-path';
import {
  ClearTheProductFilters,
  EnsureTheCountOfProductsFoundIs,
  EnsureTheListShowsExactly,
  EnsureThePathAboveTheListIs,
  EnsureTheProductIsMarkedUnclassified,
  EnsureTheRowShows,
  EnsureTheSearchAndFilterAreStillSet,
  EnsureToldNoProductMatches,
  FilterTheProductsBy,
  GoUpThePathTo,
  RemoveTheProductFilter,
  SearchTheProducts,
  SearchTheProductsWithin,
} from '../../screenplay/bom-registration/product-list';
import {
  EnsureTheProductProfileListsTheStandardBoms,
  EnsureTheProductProfileShowsTheComposition,
  EnsureTheSpecificationsAre,
  FilterTheStandardBomsOfTheProductProfile,
  OpenMiInTheProductProfile,
  OpenTheProductProfile,
  OpenTheStandardBomsOfTheProductProfile,
  RegisterMiFromTheProductProfile,
  RegisterStandardBomFromTheProductProfile,
  VisitTheProductProfileAndComeBack,
} from '../../screenplay/bom-registration/product-profile';
import {
  ChooseTheBranch,
  ChooseTheUnclassifiedProducts,
  EnsureTheTreeHoldsFoldersOnly,
  EnsureTheTreeShowsTheFolders,
  EnsureTheUnclassifiedCountIs,
} from '../../screenplay/bom-registration/product-tree-browsing';
import {
  ChooseAttributeValue,
  EnsureTheProductFormForetells,
  EnsureTheProductFormHasChosen,
  OpenTheNewProductFormFromTheOpenPage,
} from '../../screenplay/bom-registration/products-form';
import { EnsureAProductFamilyIsDefined } from '../../screenplay/bom-registration/product-classification-records';
import { noteEveryProduct } from '../../screenplay/bom-registration/register-product';
import { performAsTheSystemAdmin } from '../../screenplay/common/observer';
import {
  LocateProductsPage,
  OpenTheProductsPageUnlessOpen,
} from '../../screenplay/bom-registration/products-page-visit';

/**
 * browsing-products.feature — the products page (folder tree beside the product list) and each
 * product's own page (design `docs/superpowers/specs/2026-12-16-product-management-ux-design.md`).
 *
 * Doors: **UI** for every `When`, every outcome said of the page, and the preconditions about what
 * the actor chose on it («انتخاب کرده باشد», «فیلتر کرده باشد», «جستجو کرده باشد»), which live in
 * the page's memory and nowhere else. A step acting on the products page therefore stays on the one
 * already open. Records are preconditions over the API, and the two registrations' facts are read
 * there: product-tree, product-classification, registring-mi and registring-standard-bom's steps.
 */

/** On the products page, as the scenario's earlier steps left it. */
const onTheProductsPage = (actor: Actor, ...activities: Activity[]) =>
  actor.attemptsTo(OpenTheProductsPageUnlessOpen(), ...activities);

const ensure = (...activities: Activity[]) =>
  actorInTheSpotlight().attemptsTo(...activities);

// ---------------------------------------------------------------------------------------------
// The tree

When('{actor} صفحه محصولات را باز می کند', (actor: Actor) =>
  actor.attemptsTo(LocateProductsPage()),
);

Then('درخت محصولات پوشه های زیر را نشان دهد:', (table: DataTable) =>
  ensure(
    EnsureTheTreeShowsTheFolders(
      table.hashes().map((row) => ({
        path: row['پوشه'],
        productCount: Number(row['تعداد محصولات']),
      })),
    ),
  ),
);

Then('هیچ محصولی در درخت محصولات نباشد', () =>
  ensure(EnsureTheTreeHoldsFoldersOnly()),
);

const choosesTheBranch = (actor: Actor, path: string) =>
  onTheProductsPage(actor, ChooseTheBranch(path));

When(
  '{actor} شاخه {string} را در درخت محصولات انتخاب می کند',
  choosesTheBranch,
);

Given(
  'اینکه {actor} شاخه {string} را در درخت محصولات انتخاب کرده باشد',
  choosesTheBranch,
);

When('{actor} بخش محصولات طبقه بندی نشده را باز می کند', (actor: Actor) =>
  onTheProductsPage(actor, ChooseTheUnclassifiedProducts()),
);

Then('تعداد محصولات طبقه بندی نشده {int} باشد', (count: number) =>
  ensure(EnsureTheUnclassifiedCountIs(count)),
);

// ---------------------------------------------------------------------------------------------
// The list, and the path above it

Then('فهرست محصولات فقط {string} را نشان دهد', (fullNames: string) =>
  ensure(EnsureTheListShowsExactly(itemsOf(fullNames))),
);

Then(
  'ردیف محصول {string} در فهرست محصولات کد کامل {string} و {int} روش تولید را نشان دهد',
  (fullName: string, fullCode: string, miCount: number) =>
    ensure(EnsureTheRowShows(fullName, { fullCode, miCount })),
);

Then(
  'محصول {string} در فهرست محصولات با نشان طبقه بندی نشده دیده شود',
  (fullName: string) => ensure(EnsureTheProductIsMarkedUnclassified(fullName)),
);

When(
  '{actor} در مسیر بالای فهرست روی {string} کلیک می کند',
  (actor: Actor, ancestor: string) =>
    onTheProductsPage(actor, GoUpThePathTo(ancestor)),
);

Then('مسیر بالای فهرست {string} باشد', (path: string) =>
  ensure(EnsureThePathAboveTheListIs(path)),
);

// ---------------------------------------------------------------------------------------------
// Searching and filtering

const searches = (actor: Actor, term: string) =>
  onTheProductsPage(actor, SearchTheProducts(term));

// Also product-tree.feature's.
When('{actor} محصولات را با {string} جستجو می کند', searches);

Given('{actor} محصولات را با {string} جستجو کرده باشد', searches);

When(
  '{actor} در محدوده {string} محصولات را با {string} جستجو می کند',
  (actor: Actor, scope: string, term: string) =>
    onTheProductsPage(actor, SearchTheProductsWithin(scope, term)),
);

Then('تعداد محصولات پیدا شده {int} باشد', (count: number) =>
  ensure(EnsureTheCountOfProductsFoundIs(count)),
);

Then('به او گفته شود که محصولی با این شرایط پیدا نشد', () =>
  ensure(EnsureToldNoProductMatches()),
);

const filtersByOne = (actor: Actor, filter: string, value: string) =>
  onTheProductsPage(actor, FilterTheProductsBy({ filter, value }));

const filtersByTwo = (
  actor: Actor,
  firstFilter: string,
  firstValue: string,
  secondFilter: string,
  secondValue: string,
) =>
  onTheProductsPage(
    actor,
    FilterTheProductsBy(
      { filter: firstFilter, value: firstValue },
      { filter: secondFilter, value: secondValue },
    ),
  );

When(
  '{actor} محصولات را با {string} برابر {string} فیلتر می کند',
  filtersByOne,
);

Given(
  '{actor} محصولات را با {string} برابر {string} فیلتر کرده باشد',
  filtersByOne,
);

When(
  '{actor} محصولات را با {string} برابر {string} و {string} برابر {string} فیلتر می کند',
  filtersByTwo,
);

Given(
  'اینکه {actor} محصولات را با {string} برابر {string} و {string} برابر {string} فیلتر کرده باشد',
  filtersByTwo,
);

When('{actor} فیلتر {string} را برمی دارد', (actor: Actor, chip: string) =>
  onTheProductsPage(actor, RemoveTheProductFilter(chip)),
);

When('{actor} همه فیلترهای محصولات را پاک می کند', (actor: Actor) =>
  onTheProductsPage(actor, ClearTheProductFilters()),
);

// ---------------------------------------------------------------------------------------------
// A product's page

When(
  '{actor} پرونده محصول {string} را باز می کند',
  (actor: Actor, name: string) => actor.attemptsTo(OpenTheProductProfile(name)),
);

Then('مشخصات محصول به صورت زیر باشد:', (table: DataTable) =>
  ensure(
    EnsureTheSpecificationsAre(
      Object.fromEntries(
        table.hashes().map((row) => [row['مشخصه'], row['مقدار']]),
      ),
    ),
  ),
);

When(
  '{actor} در پرونده محصول {string} روش تولید {string} را باز می کند',
  (actor: Actor, productName: string, miCode: string) =>
    actor.attemptsTo(OpenMiInTheProductProfile(productName, miCode)),
);

Then(
  'اجزای روش تولید {string} در پرونده محصول به ترتیب زیر باشند:',
  (miCode: string, table: DataTable) =>
    ensure(
      EnsureTheProductProfileShowsTheComposition(
        miCode,
        table.hashes().map((row) => ({
          component: row['جز'],
          materials: row['مواد اولیه'],
        })),
      ),
    ),
);

When(
  '{actor} آنالیزهای استاندارد پرونده محصول {string} را باز می کند',
  (actor: Actor, productName: string) =>
    actor.attemptsTo(OpenTheStandardBomsOfTheProductProfile(productName)),
);

When(
  '{actor} آنالیزهای استاندارد پرونده محصول {string} را با کد MI {string} فیلتر می کند',
  (actor: Actor, productName: string, miCode: string) =>
    actor.attemptsTo(
      FilterTheStandardBomsOfTheProductProfile(productName, miCode),
    ),
);

Then(
  'آنالیزهای استاندارد پرونده محصول به صورت زیر باشند:',
  (table: DataTable) =>
    ensure(
      EnsureTheProductProfileListsTheStandardBoms(
        table.hashes().map((row) => ({
          miCode: row['کد MI'],
          current: row['جاری'] === 'بله',
          active: row['وضعیت'],
        })),
      ),
    ),
);

When(
  '{actor} از پرونده محصول {string} روش تولید {string} را با متراژ استاندارد {string} و جز {string} از مواد اولیه {string} ثبت می کند',
  (
    actor: Actor,
    productName: string,
    miCode: string,
    standardLength: string,
    componentName: string,
    materialName: string,
  ) =>
    actor.attemptsTo(
      RegisterMiFromTheProductProfile(productName, {
        miCode,
        standardLength: Number(standardLength),
        recipe: [{ name: componentName, materials: [materialName] }],
      }),
    ),
);

When(
  '{actor} از پرونده محصول {string} برای روش تولید {string} آنالیز استانداردی با وزن استاندارد مواد اولیه {string} جز {string} برابر {string} ثبت می کند',
  (
    actor: Actor,
    productName: string,
    miCode: string,
    materialName: string,
    componentName: string,
    weight: string,
  ) =>
    actor.attemptsTo(
      RegisterStandardBomFromTheProductProfile(productName, miCode, {
        componentName,
        materialName,
        weight: Number(weight),
      }),
    ),
);

When(
  '{actor} پرونده محصول {string} را از فهرست باز می کند و به فهرست محصولات برمی گردد',
  (actor: Actor, name: string) =>
    onTheProductsPage(actor, VisitTheProductProfileAndComeBack(name)),
);

Then(
  'جستجوی {string} و فیلتر {string} همچنان اعمال شده باشند',
  (term: string, chip: string) =>
    ensure(EnsureTheSearchAndFilterAreStillSet(term, chip)),
);

// ---------------------------------------------------------------------------------------------
// The product form, opened inside a branch

// Also registring-product's: there no background defines a family, and «محصول جدیدی ثبت نشده باشد»
// compares with the products noted here.
When('{actor} فرم ثبت محصول جدید را باز می کند', async (actor: Actor) => {
  await performAsTheSystemAdmin(EnsureAProductFamilyIsDefined());
  await noteEveryProduct();
  return onTheProductsPage(actor, OpenTheNewProductFormFromTheOpenPage());
});

Then(
  /^در فرم ثبت محصول خانواده "([^"]*)" و ([^"]+) "([^"]*)" انتخاب شده باشد$/,
  (family: string, attribute: string, value: string) =>
    ensure(EnsureTheProductFormHasChosen(family, attribute, value)),
);

When(
  /^([^"]+) "([^"]*)" را در فرم ثبت محصول انتخاب می کند$/,
  (attribute: string, value: string) =>
    ensure(ChooseAttributeValue(attribute, value)),
);

Then(
  'نام نهایی محصول در فرم {string} و مسیر آن {string} باشد',
  (fullName: string, path: string) =>
    ensure(EnsureTheProductFormForetells(fullName, path)),
);
