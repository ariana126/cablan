import {
  Activity,
  Check,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import {
  Ensure,
  equals,
  isGreaterThan,
  isLessThan,
  isPresent,
  not,
} from '@serenity-js/assertions';
import { LastResponse, Send } from '@serenity-js/rest';
import { Clear, Click, Enter, isVisible } from '@serenity-js/web';
import { isGone } from '../common/is-gone';
import { WaitUntil } from '../common/polling';
import { readAsTheSystemAdmin } from '../common/observer';
import { taskDependingOn } from '../common/task-depending-on';
import { ProductsPage } from '../ui/products-page';
import {
  ChooseAttributeValue,
  ChooseProductFamily,
  ChooseProductNaming,
  OpenNewProductForm,
  RegisterUnderlyingComponentsAndMaterials,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { EnsureTheProductIsListed } from './product-list';
import {
  NewProductDetails,
  noteTheProductIds,
  rememberRegisteredProduct,
  theAttempt,
  theNotedProductIds,
} from './product-details';
import {
  Classification,
  registerProductRequest,
  theClassificationOf,
} from './product-classification-records';
import { productsNamed, registerLegacyProduct } from './product-folder-records';
import { sameTreeText } from './product-path';
import { rememberRegisteredComponent } from './component-details';
import { DeclineTheMiOffer } from './mi-offer';
import { ProductSummary, ViewProductList } from './view-product-list';
import {
  asRecipe,
  rememberTheIntendedRecipeOf,
} from './manufacturing-instruction-records';

/** `activitiesFor` the family and values `details` is registered with, all defined beforehand
 * (`product-classification-records.ts#theClassificationOf`). */
const knowingTheClassificationOf = (
  details: NewProductDetails,
  description: string,
  activitiesFor: (classification: Classification) => Activity[],
): Task =>
  taskDependingOn(
    description,
    Question.about(`the classification of product "${details.name}"`, () =>
      theClassificationOf(details),
    ),
    activitiesFor,
  );

export const RegisterProduct = {
  /**
   * Registers a product through the real "new product" form: its family, a value for each of its
   * attributes, its naming. A successful registration closes the form and is followed by the offer
   * to define the product's MI (issue #128), which this declines («خیر»): scenarios that aren't
   * about the offer must not be left behind its overlay. A refused one makes no offer, and fails
   * here.
   */
  using: (details: NewProductDetails): Task =>
    Task.where(
      d`#actor registers a new product "${details.name}"`,
      RegisterProduct.leavingTheMiOfferOpen(details),
      DeclineTheMiOffer(),
      WaitUntil(ProductsPage.newProductFormHeading(), isGone()),
    ),

  /**
   * The same registration, stopping where the offer to define the product's MI appears (issue
   * #128) — for the scenarios about that offer, whose next step answers it.
   */
  leavingTheMiOfferOpen: (details: NewProductDetails): Task =>
    knowingTheClassificationOf(
      details,
      `#actor registers a new product "${details.name}", leaving the MI offer open`,
      (classification) => [
        // The family and its values exist by now: the form lists what there is when it opens.
        OpenNewProductForm(),
        FillInTheClassification(classification),
        ChooseProductNaming(classification.naming),
        ...(classification.naming === 'manual'
          ? [Enter.theValue(details.name).into(ProductsPage.nameField())]
          : []),
        Click.on(ProductsPage.submitButton()),
        WaitForTheProductFormToBeAnswered(),
        WaitUntil(ProductsPage.acceptMiOfferButton(), isVisible()),
      ],
    ),

  /**
   * The API door — used for background test-data setup and the access-denied "تلاش می کند" rule.
   * Also registers the components and materials the step gives the product, which its MI will be
   * made of (`RememberTheRegisteredProductAndItsComponents`).
   */
  viaApiUsing: (details: NewProductDetails): Task =>
    Task.where(
      d`#actor registers a new product "${details.name}" (via API)`,
      RegisterUnderlyingComponentsAndMaterials(details.components),
      knowingTheClassificationOf(
        details,
        `#actor sends the new product "${details.name}"`,
        (classification) => [
          Send.a(registerProductRequest(classification, details.name)),
        ],
      ),
    ),
};

/** The open form's «خانواده محصول», then its attributes one by one in tree order — each offers only
 * what the values before it allow. */
const FillInTheClassification = ({ family, values }: Classification): Task =>
  Task.where(
    d`#actor classifies the product in family "${family.name}"`,
    ChooseProductFamily(family.name),
    ...values.map(({ attributeName, name }) =>
      ChooseAttributeValue(attributeName, name),
    ),
  );

/**
 * Remembers the product just registered, and the composition the step gave it — products hold none
 * since MIs (`manufacturing-instruction-records.ts#rememberTheIntendedRecipeOf`), so an MI
 * registered for it later is made of that. The components it names are remembered too, by their
 * catalog ids (read by the System Admin, so the actor's last response stays the product's).
 */
const rememberTheProductAndItsComponents = async (
  id: string,
  name: string,
  details: NewProductDetails,
): Promise<void> => {
  rememberRegisteredProduct({ id, name });
  rememberTheIntendedRecipeOf(id, asRecipe(details.components));
  if (details.components.length === 0) {
    return;
  }
  const components =
    await readAsTheSystemAdmin<Array<{ id: string; name: string }>>(
      'components',
    );
  for (const attempted of details.components) {
    const component = components.find((c) => c.name === attempted.name);
    if (component) {
      rememberRegisteredComponent({ id: component.id, name: attempted.name });
    }
  }
};

/** The product the last `POST products` registered, remembered — once it is checked to be the one
 * `details` names. */
const RememberTheRegisteredProductAndItsComponents = (
  details: NewProductDetails,
): Interaction =>
  Interaction.where(
    d`#actor remembers "${details.name}" and its components as targets`,
    async (actor) => {
      await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
      const { id, fullName } = await actor.answer(
        LastResponse.body<Pick<ProductSummary, 'id' | 'fullName'>>(),
      );
      if (
        details.naming !== 'manual' &&
        details.name !== '' &&
        (details.classification ?? details.folder) !== undefined &&
        !sameTreeText(fullName, details.name)
      ) {
        throw new Error(
          `The step names the product "${details.name}", but the system named it "${fullName}".`,
        );
      }
      await rememberTheProductAndItsComponents(
        id,
        details.name || fullName,
        details,
      );
    },
  );

/** Registers the product and remembers it — through the legacy door where the step gives it a code
 * nobody can be given any more. */
export const RegisterProductAndRememberIt = (
  details: NewProductDetails,
): Task =>
  Task.where(
    d`#actor registers "${details.name}" and remembers it (and its components) as targets`,
    ...(details.legacyCode === undefined
      ? [
          RegisterProduct.viaApiUsing(details),
          RememberTheRegisteredProductAndItsComponents(details),
        ]
      : [
          RegisterUnderlyingComponentsAndMaterials(details.components),
          RegisterTheLegacyProduct(details, details.legacyCode),
        ]),
  );

const RegisterTheLegacyProduct = (
  details: NewProductDetails,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor registers "${details.name}" with the legacy code "${code}" (via the testing API)`,
    async (actor) => {
      const { name } = details;
      const id = await registerLegacyProduct(actor, { name, code });
      await rememberTheProductAndItsComponents(id, name, details);
    },
  );

/**
 * «اینکه محصول «…» در سیستم ثبت شده باشد», idempotent within a scenario: registers `details` (via
 * the API) and remembers it — unless the system already holds a product with that name, in which
 * case that one is remembered and nothing is registered. Product names are unique, and the
 * Persian-digit examples of `registring-standard-bom.feature` repeat the background line verbatim.
 * Checked against the system rather than this suite's registry, which outlives a scenario where the
 * database does not (`support/hooks.ts`).
 */
export const RegisterProductUnlessRegistered = (
  details: NewProductDetails,
): Task =>
  Task.where(
    d`#actor makes sure product "${details.name}" is registered`,
    Check.whether(CountOfProductsNamed(details.name), isGreaterThan(0))
      .andIfSo(RememberTheRegisteredProductNamed(details.name))
      .otherwise(RegisterProductAndRememberIt(details)),
  );

const RememberTheRegisteredProductNamed = (name: string): Interaction =>
  Interaction.where(
    d`#actor remembers the already registered product "${name}"`,
    async (actor) => {
      const [product] = await productsNamed(actor, name);
      rememberRegisteredProduct({ id: product.id, name });
    },
  );

/**
 * «محصول جدیدی با نام «…» در سیستم ثبت شده باشد» — reads the products back from `GET products`
 * and looks for one stored under exactly `name`: the name the system should have kept, with Latin
 * digits even where the visitor typed Persian ones.
 */
export const EnsureProductWasStoredWithName = (name: string): Task =>
  Task.where(
    d`#actor ensures a product was stored with the name "${name}"`,
    Ensure.that(CountOfProductsNamed(name), equals(1)),
  );

/** Through the UI, assert what the visitor sees: the new product in the list. */
export const EnsureProductWasRegistered = (details: NewProductDetails): Task =>
  Task.where(
    d`#actor ensures "${details.name}" was registered`,
    EnsureTheProductIsListed(details.name),
  );

const CountOfProductsNamed = (name: string): QuestionAdapter<number> =>
  Question.about(
    `the count of products named "${name}"`,
    async (actor) => (await productsNamed(actor, name)).length,
  );

/** Every product's id, sorted — read as the system admin. */
const everyProductId = async (): Promise<string[]> =>
  (await readAsTheSystemAdmin<ProductSummary[]>('products'))
    .map(({ id }) => id)
    .sort();

/** Notes every product as it stands — before a form is opened whose outcome
 * «محصول جدیدی ثبت نشده باشد» judges, though no attempt names a product. */
export const noteEveryProduct = async (): Promise<void> => {
  noteTheProductIds(await everyProductId());
};

const TheProductIds = (): QuestionAdapter<string[]> =>
  Question.about('the ids of every product', () => everyProductId());

/**
 * Door-agnostic on purpose, mirroring
 * `screenplay/bom-registration/register-component.ts#EnsureNewComponentWasNotRegistered`: this
 * feature's "محصول جدیدی ثبت نشده باشد" step follows both a UI-driven attempt (a form refused or
 * cancelled) and an API-driven one (access-denied), so rather than reading `LastResponse` — which
 * the UI-driven caller never populates — this re-queries the system.
 *
 * When the products were noted first (`noteEveryProduct` — a form only opened, then cancelled or
 * closed, names no product), the products' ids must equal the noted ones. Otherwise it checks the
 * invariant that matters for a remembered attempt: never more than one product sharing the
 * attempted name. That re-query is skipped when `LastResponse` already reports an error (> 399):
 * that's the access-denied rule's API-driven attempt, whose failed response is the proof the
 * re-query would otherwise reconfirm — skipping it also avoids overwriting `LastResponse` with a
 * GET's 200 before the shared "پیغام خطای عدم دسترسی نشان داده شود" step reads the original
 * attempt's 403 off it.
 */
export const EnsureNewProductWasNotRegistered = (): Task => {
  const notedIds = theNotedProductIds();
  if (notedIds) {
    return Task.where(
      '#actor ensures a new product was not registered',
      Ensure.that(TheProductIds(), equals([...notedIds].sort())),
    );
  }
  const attempted = theAttempt<NewProductDetails>();
  return Task.where(
    '#actor ensures a new product was not registered',
    Check.whether(LastResponse.status(), isGreaterThan(399))
      .andIfSo()
      .otherwise(
        ViewProductList(),
        Ensure.that(CountOfProductsNamed(attempted.name), isLessThan(2)),
      ),
  );
};

/**
 * «… تلاش می کند محصول جدید «…» را بدون نام ثبت کند» — the new product form fully classified and
 * on manual naming, the «نام کامل» it opens with cleared, submitted: the form stays open, saying so.
 */
export const AttemptToRegisterProductWithoutAName = (
  details: NewProductDetails,
): Task =>
  knowingTheClassificationOf(
    details,
    '#actor attempts to register a new product without a name',
    (classification) => [
      OpenNewProductForm(),
      FillInTheClassification(classification),
      ChooseProductNaming('manual'),
      // It opens holding the automatic name.
      Clear.theValueOf(ProductsPage.nameField()),
      Click.on(ProductsPage.submitButton()),
      WaitForTheProductFormToBeAnswered(),
      Ensure.that(ProductsPage.newProductFormHeading(), isPresent()),
      Ensure.that(ProductsPage.fieldErrors().count(), isGreaterThan(0)),
    ],
  );

/**
 * «فرم ثبت محصول از او اجزا و مواد اولیه نخواسته باشد» (MI: a product has no composition) — the
 * new product form, opened again once the registration's offer is declined, holds no «افزودن جز»;
 * it is cancelled afterwards.
 */
export const EnsureTheProductFormAsksForNoComposition = (): Task =>
  Task.where(
    '#actor ensures the product form asks for no components or materials',
    Check.whether(ProductsPage.declineMiOfferButton(), isVisible()).andIfSo(
      DeclineTheMiOffer(),
    ),
    OpenNewProductForm(),
    Ensure.that(ProductsPage.addComponentButton(), not(isPresent())),
    Click.on(ProductsPage.cancelButton()),
  );
