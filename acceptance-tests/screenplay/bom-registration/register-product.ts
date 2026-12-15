import {
  Check,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import {
  contain,
  Ensure,
  equals,
  isGreaterThan,
  isLessThan,
  isPresent,
  not,
} from '@serenity-js/assertions';
import {
  LastResponse,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { Click, Enter, isVisible, Key, Press, Text } from '@serenity-js/web';
import { ProductsPage } from '../ui/products-page';
import {
  ChooseProductNaming,
  ChooseTheFolderIn,
  OpenNewProductForm,
  RegisterUnderlyingComponentsAndMaterials,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import {
  NewProductDetails,
  rememberRegisteredProduct,
  theAttempt,
  theLastRegisteredProduct,
} from './product-details';
import {
  isTwoDigitCode,
  ownNameOf,
  parentPathOf,
  pathOf,
  segmentsOf,
} from './product-path';
import {
  ensureFolderPath,
  productsNamed,
  read,
} from './product-folder-records';
import { rememberRegisteredComponent } from './component-details';
import { DeclineTheMiOffer } from './mi-offer';
import { ProductSummary, ViewProductList } from './view-product-list';
import { readAsTheSystemAdmin } from '../common/observer';
import {
  asRecipe,
  rememberTheIntendedRecipeOf,
} from './manufacturing-instruction-records';
import {
  EnsureProblemDetail,
  ProblemDetailBody,
} from '../common/problem-detail';

/**
 * Where `details` puts the product in the product tree: its own name and its folder's path. A
 * `folder` given explicitly wins; otherwise a `name` written as a path («شبکه › UTP › LEGRAND»)
 * carries both. Every product outside product-tree.feature is a bare name at the root.
 */
export const placementOf = (
  details: Pick<NewProductDetails, 'name' | 'folder'>,
): { name: string; folder: string } =>
  details.folder !== undefined
    ? { name: details.name, folder: details.folder }
    : { name: ownNameOf(details.name), folder: parentPathOf(details.name) };

/** The full path `details` names the product by — the key it is remembered under. At the root,
 * the bare name. */
export const productPathOf = (
  details: Pick<NewProductDetails, 'name' | 'folder'>,
): string => {
  const { name, folder } = placementOf(details);
  return pathOf([...segmentsOf(folder), name]);
};

const registerRequestBody = (
  details: NewProductDetails,
  folderId: string | null = null,
) => ({
  name: placementOf(details).name,
  ...(folderId === null ? {} : { folderId }),
  // Issue #141: sent only when the step says how the product is named, so a product registered
  // without saying is path-named by the backend's default — as one from before manual naming was.
  ...(details.naming === undefined ? {} : { naming: details.naming }),
});

export const RegisterProduct = {
  /**
   * Registers a product — with all of its components and their materials — through the real "new
   * product" form: the UI door this feature's top-level "ثبت می کند" scenario drives, mirroring
   * `screenplay/bom-registration/register-component.ts#RegisterComponent.using`. A successful
   * registration is followed by the offer to define the product's standard BOM (issue #128), which
   * this declines («خیر»): scenarios that aren't about the offer must not be left behind its
   * overlay. A refused one keeps the form open and makes no offer.
   */
  using: (details: NewProductDetails): Task =>
    Task.where(
      d`#actor registers a new product "${details.name}"`,
      RegisterProduct.leavingTheMiOfferOpen(details),
      Check.whether(ProductsPage.nameField(), isVisible())
        .andIfSo()
        .otherwise(DeclineTheMiOffer()),
    ),

  /**
   * The same registration, stopping where the offer to define the product's standard BOM appears
   * (issue #128) — for the scenarios about that offer, whose next step answers it.
   */
  leavingTheMiOfferOpen: (details: NewProductDetails): Task =>
    Task.where(
      d`#actor registers a new product "${details.name}", leaving the MI offer open`,
      OpenNewProductForm(),
      ...(details.naming === 'manual' ? [ChooseProductNaming('manual')] : []),
      // An empty closing phrase (issue #141's path naming) is the field left as it opened.
      ...(placementOf(details).name === ''
        ? []
        : [
            Enter.theValue(placementOf(details).name).into(
              ProductsPage.nameField(),
            ),
          ]),
      ...(placementOf(details).folder === ''
        ? []
        : [
            ChooseTheFolderIn(
              ProductsPage.folderField(),
              placementOf(details).folder,
            ),
          ]),
      Click.on(ProductsPage.submitButton()),
      WaitForTheProductFormToBeAnswered(),
    ),

  /**
   * The API door — used for background test-data setup and the access-denied "تلاش می کند" rule.
   * Also registers the composition's underlying components/materials first, for the same reason
   * `using` above does: `POST /products` now rejects a component/material name that doesn't already
   * resolve to a registered master row (`component-not-registered`/`material-not-registered` — see
   * `backend/src/modules/products/CLAUDE.md`), and every `Given` precondition that composes a
   * product (`RegisterProductAndRememberIt` below) goes through this door.
   */
  viaApiUsing: (details: NewProductDetails): Task =>
    Task.where(
      d`#actor registers a new product "${details.name}" (via API)`,
      RegisterUnderlyingComponentsAndMaterials(details.components),
      placementOf(details).folder === ''
        ? Send.a(PostRequest.to('products').with(registerRequestBody(details)))
        : PostTheProductIntoItsFolder(details),
    ),
};

/** A product filed in a folder: the folder path made true first (as the actor), then posted with
 * its `folderId`. */
const PostTheProductIntoItsFolder = (details: NewProductDetails): Interaction =>
  Interaction.where(
    d`#actor registers "${details.name}" in its folder (via API)`,
    async (actor) => {
      const folderId = await ensureFolderPath(
        actor,
        segmentsOf(placementOf(details).folder),
      );
      await Send.a(
        PostRequest.to('products').with(registerRequestBody(details, folderId)),
      ).performAs(actor);
    },
  );

/**
 * The two "اجزا و مواد اولیه استفاده‌شده در محصول باید از قبل در سیستم ثبت شده باشند" examples'
 * shared shape: posts a product straight to the API with EXACTLY the composition it's given,
 * deliberately skipping `RegisterUnderlyingComponentsAndMaterials` — the whole point of both
 * examples is that one name in that composition was never separately registered.
 */
export const AttemptToRegisterProductWithUnregisteredComposition = (
  details: NewProductDetails,
): Task =>
  Task.where(
    d`#actor attempts to register a new product "${details.name}" referencing an unregistered name`,
    Send.a(PostRequest.to('products').with(registerRequestBody(details))),
  );

/**
 * "پیغام خطای ثبت‌نشده بودن جز نشان داده شود" — `400 component-not-registered`, distinguished by
 * the attempted `componentName` extension member
 * (`backend/src/modules/products/infrastructure/http/exception.mapper.ts`). Builds on
 * `EnsureProblemDetail` for the shared envelope, then adds only what makes this problem type
 * different, per this suite's assertion convention — this is its own dedicated problem type, not a
 * `validation-error`, so `EnsureValidationErrorFor` doesn't apply here.
 */
export const EnsureComponentNotRegisteredErrorShown = (): Task => {
  const attemptedComponentName =
    theAttempt<NewProductDetails>().components[0].name;
  return Task.where(
    '#actor ensures the component-not-registered error was shown',
    EnsureProblemDetail(400, 'component-not-registered'),
    Ensure.that(
      LastResponse.body<ProblemDetailBody & { componentName: string }>()
        .componentName,
      equals(attemptedComponentName),
    ),
  );
};

/** Same idea as `EnsureComponentNotRegisteredErrorShown`, for "پیغام خطای ثبت‌نشده بودن مواد اولیه
 * نشان داده شود" — `400 material-not-registered`, distinguished by `materialName`. */
export const EnsureMaterialNotRegisteredErrorShown = (): Task => {
  const attemptedMaterialName =
    theAttempt<NewProductDetails>().components[0].materials[0].name;
  return Task.where(
    '#actor ensures the material-not-registered error was shown',
    EnsureProblemDetail(400, 'material-not-registered'),
    Ensure.that(
      LastResponse.body<ProblemDetailBody & { materialName: string }>()
        .materialName,
      equals(attemptedMaterialName),
    ),
  );
};

/**
 * "وقتی مصطفی فرم ثبت محصول جدید را باز می کند" — opens the new product form far enough to reveal
 * both pickers the following scenario's `Then` inspects. A freshly opened "create" form starts with
 * NO component rows at all (`product-form-dialog.ts`'s own class-level comment), so a جز row has to
 * be added before its `mat-select` exists, and likewise a مواد اولیه row within it. Neither picker
 * is given a value here — this scenario is about what's OFFERED, not what's chosen.
 */
export const OpenNewProductFormRevealingComponentAndMaterialPickers =
  (): Task =>
    Task.where(
      '#actor opens the new product form, revealing its component and material pickers',
      OpenNewProductForm(),
      Click.on(ProductsPage.addComponentButton()),
      WaitUntil(
        ProductsPage.componentNameField(ProductsPage.componentRows().last()),
        isVisible(),
      ),
      Click.on(
        ProductsPage.addMaterialButton(ProductsPage.componentRows().last()),
      ),
      WaitUntil(
        ProductsPage.materialNameField(
          ProductsPage.materialRows(ProductsPage.componentRows().last()).last(),
        ),
        isVisible(),
      ),
    );

/**
 * "انتظار می رود آن جز و آن مواد اولیه در فهرست انتخاب نشان داده شوند" — opens each picker in turn
 * and reads what it actually offers (`Text.ofAll`, not mere presence in the DOM): "shown in the
 * selection list" means visibly offered as a choice. Closes the component picker again (`Key.Escape`,
 * Angular Material's own way to dismiss a `mat-select` without choosing) before opening the material
 * one, since an open combobox's transparent backdrop would otherwise intercept the click meant for
 * the next field.
 */
export const EnsureComponentAndMaterialAreShownInSelectionLists = (
  componentName: string,
  materialName: string,
): Task => {
  const componentField = ProductsPage.componentNameField(
    ProductsPage.componentRows().last(),
  );
  const materialField = ProductsPage.materialNameField(
    ProductsPage.materialRows(ProductsPage.componentRows().last()).last(),
  );
  return Task.where(
    d`#actor ensures "${componentName}" and "${materialName}" are shown in the selection lists`,
    Enter.theValue(componentName).into(componentField),
    WaitUntil(ProductsPage.openComboBoxOptions().first(), isVisible()),
    Ensure.that(
      Text.ofAll(ProductsPage.openComboBoxOptions()),
      contain(componentName),
    ),
    Press.the(Key.Escape).in(componentField),
    Enter.theValue(materialName).into(materialField),
    WaitUntil(ProductsPage.openComboBoxOptions().first(), isVisible()),
    Ensure.that(
      Text.ofAll(ProductsPage.openComboBoxOptions()),
      contain(materialName),
    ),
  );
};

interface RegisteredProductResponseBody {
  id: string;
}

/**
 * Remembers the product the last `POST products` registered, and the composition the step gave it
 * — products hold none since MIs (`manufacturing-instruction-records.ts#rememberTheIntendedRecipeOf`),
 * so an MI registered for it later is made of that. The components it names are remembered too, by
 * their catalog ids (read by the System Admin, so the actor's last response stays the product's).
 */
const RememberTheRegisteredProductAndItsComponents = (
  details: NewProductDetails,
): Interaction =>
  Interaction.where(
    d`#actor remembers "${details.name}" and its components as targets`,
    async (actor) => {
      const body = await actor.answer(
        LastResponse.body<RegisteredProductResponseBody>(),
      );
      if (body?.id === undefined) {
        return;
      }
      rememberRegisteredProduct({ id: body.id, name: productPathOf(details) });
      rememberTheIntendedRecipeOf(body.id, asRecipe(details.components));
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
          rememberRegisteredComponent({
            id: component.id,
            name: attempted.name,
          });
        }
      }
    },
  );

/**
 * Registers the product and remembers it. Where `details` states a code, the product carries it
 * afterwards: the one the system gave is changed if it is another (issue #148), before anything
 * references the product. A code no product can be given today («7», «tmp-1», «CAT6-01») is stored as
 * written through the legacy door.
 */
export const RegisterProductAndRememberIt = (
  details: NewProductDetails,
): Task =>
  Task.where(
    d`#actor registers "${details.name}" and remembers it (and its components) as targets`,
    ...(details.code === undefined || isTwoDigitCode(details.code)
      ? [RegisterProduct.viaApiUsing(details)]
      : [
          RegisterUnderlyingComponentsAndMaterials(details.components),
          PostTheLegacyProduct(details, details.code),
        ]),
    // A refused registration would leave the previously remembered product to be recoded below.
    ...(details.code === undefined
      ? []
      : [Ensure.that(LastResponse.status(), equals(201))]),
    RememberTheRegisteredProductAndItsComponents(details),
    ...GiveTheProductItsStatedCode(details),
  );

/** A product as it stood before the automatic codes, its code stored as written — the test stack's
 * `POST testing/products/legacy-products`. */
const PostTheLegacyProduct = (
  details: NewProductDetails,
  code: string,
): Interaction =>
  Interaction.where(
    d`#actor registers "${details.name}" with the legacy code "${code}" (via the testing API)`,
    async (actor) => {
      const { name, folder } = placementOf(details);
      const folderId = await ensureFolderPath(actor, segmentsOf(folder));
      await Send.a(
        PostRequest.to('testing/products/legacy-products').with({
          name,
          code,
          ...(folderId === null ? {} : { folderId }),
        }),
      ).performAs(actor);
      await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
    },
  );

/** The code `details` states made that of the product last remembered: nothing to do when it states
 * none, or the product already has it. A sibling holding it is refused, and fails here. */
const GiveTheProductItsStatedCode = ({
  name,
  code,
}: NewProductDetails): Interaction[] =>
  code === undefined
    ? []
    : [
        Interaction.where(
          d`#actor makes sure "${name}" has code "${code}"`,
          async (actor) => {
            const { id } = theLastRegisteredProduct();
            const product = (
              await read<ProductSummary[]>(actor, 'products')
            ).find((candidate) => candidate.id === id);
            if (product?.code === code) {
              return;
            }
            await Send.a(
              PatchRequest.to(`products/${id}`).with({ code }),
            ).performAs(actor);
            await Ensure.that(LastResponse.status(), equals(204)).performAs(
              actor,
            );
          },
        ),
      ];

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
    ViewProductList(),
    Check.whether(
      CountOfProductsNamed(productPathOf(details)),
      isGreaterThan(0),
    )
      .andIfSo(
        RememberTheRegisteredProductNamed(productPathOf(details)),
        ...GiveTheProductItsStatedCode(details),
      )
      .otherwise(RegisterProductAndRememberIt(details)),
  );

/** Remembers the product named `name`, read afresh with the folders, so a manually named product
 * is found by its folder and own name (`product-folder-records.ts#productsNamed`). */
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
    ViewProductList(),
    Ensure.that(CountOfProductsNamed(name), equals(1)),
  );

/** Through the UI, assert what the visitor sees: the new product's name in the rendered list. */
export const EnsureProductWasRegistered = (details: NewProductDetails): Task =>
  Task.where(
    d`#actor ensures "${details.name}" was registered`,
    WaitUntil(ProductsPage.productNamed(details.name), isVisible()),
  );

const CountOfProductsNamed = (name: string): QuestionAdapter<number> =>
  Question.about(
    `the count of products named "${name}"`,
    async (actor) => (await productsNamed(actor, name)).length,
  );

/**
 * Door-agnostic on purpose, mirroring
 * `screenplay/bom-registration/register-component.ts#EnsureNewComponentWasNotRegistered`: this
 * feature's "محصول جدیدی ثبت نشده باشد" step follows both a UI-driven attempt (registered with no
 * components) and an API-driven one (access-denied), so rather than reading `LastResponse` — which
 * the UI-driven caller never populates — this re-queries the system and checks the invariant that
 * actually matters: never more than one product sharing the attempted name.
 *
 * The re-query is skipped when `LastResponse` already reports an error (> 399): that's the
 * access-denied rule's API-driven attempt, whose failed response is the proof the re-query would
 * otherwise reconfirm — skipping it also avoids overwriting `LastResponse` with a GET's 200 before
 * the shared "پیغام خطای عدم دسترسی نشان داده شود" step reads the original attempt's 403 off it.
 */
export const EnsureNewProductWasNotRegistered = (): Task => {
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
 * Opens the "new product" form and drafts the product's own name — without registering any
 * component yet — the "ثبت محصول بدون جز" example's first step, mirroring
 * `screenplay/bom-registration/register-component.ts#EnterNewComponentDetails`.
 */
export const EnterNewProductDetails = (details: NewProductDetails): Task =>
  Task.where(
    '#actor enters new product details, without registering any components yet',
    OpenNewProductForm(),
    Enter.theValue(details.name).into(ProductsPage.nameField()),
  );

/** The "اما هیچ جزئی برای محصول ثبت نمی کند" step: submits the already-open, component-less form. */
export const AttemptToRegisterProductWithNoComponents = (): Task =>
  Task.where(
    '#actor attempts to register a new product with no components',
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
  );

/**
 * «… تلاش می کند محصول جدید «…» را بدون نام ثبت کند» — the new product form at the tree's root,
 * its name (path naming's closing phrase) left empty, submitted; a refusal keeps the form open, with
 * no offer.
 */
export const AttemptToRegisterProductWithoutAName = (): Task =>
  Task.where(
    '#actor attempts to register a new product without a name',
    OpenNewProductForm(),
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
  );

/**
 * «فرم ثبت محصول از او اجزا و مواد اولیه نخواسته باشد» (MI: a product has no composition) — the
 * new product form, opened again once the registration's offer is declined, holds no component
 * row and no «افزودن جز»; it is cancelled afterwards.
 */
export const EnsureTheProductFormAsksForNoComposition = (): Task =>
  Task.where(
    '#actor ensures the product form asks for no components or materials',
    Check.whether(ProductsPage.declineMiOfferButton(), isVisible()).andIfSo(
      DeclineTheMiOffer(),
    ),
    OpenNewProductForm(),
    Ensure.that(ProductsPage.addComponentButton(), not(isPresent())),
    Ensure.that(ProductsPage.componentRows().count(), equals(0)),
    Click.on(ProductsPage.cancelButton()),
  );
