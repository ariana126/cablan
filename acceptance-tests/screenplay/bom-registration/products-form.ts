import { Answerable, d, Interaction, notes, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import {
  By,
  Click,
  Enter,
  isVisible,
  Navigate,
  PageElement,
  Scroll,
} from '@serenity-js/web';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { ProductsPage } from '../ui/products-page';
import { ProductTreePage } from '../ui/product-tree-page';
import { SelectsPage } from '../ui/selects';
import { AuthNotes, LogIn } from '../common/login';
import { PersonaCredentialsNotes } from '../common/personas';
import { readAsTheSystemAdmin } from '../common/observer';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import {
  anyIsVisible,
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { NewComponentInProduct, ProductNaming } from './product-details';
import {
  folderIdsUnder,
  ProductFolderSummary,
  theFolderAt,
} from './product-folder-records';
import { segmentsOf } from './product-path';
import { RegisterComponent } from './register-component';
import { RegisterMaterial } from './register-material';
import { ProductSummary } from './view-product-list';

/**
 * Establishes a real browser session before the products page is ever navigated to. Mirrors
 * `screenplay/bom-registration/materials-form.ts#EstablishBrowserSession` — see that module's
 * comment for the full reasoning: the scenario's background only authenticates the actor's
 * `CallAnApi` ability, so a UI-driving product task needs its own real `/login` visit first.
 */
const EstablishBrowserSession = (): Task =>
  Task.where(
    '#actor establishes a browser session for the products UI',
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
  );

/**
 * Navigates to the products page and waits for it to have rendered — the "locate task" every
 * UI-driving product task below starts from. Per this suite's waiting convention, the wait belongs
 * here, in the locate task, not in whatever task follows it.
 */
export const LocateProductsPage = (): Task =>
  Task.where(
    '#actor locates the products page',
    EstablishBrowserSession(),
    Navigate.to('/products'),
    WaitUntil(ProductsPage.heading(), isVisible()),
  );

export const OpenNewProductForm = (): Task =>
  Task.where(
    '#actor opens the new product form',
    LocateProductsPage(),
    Click.on(ProductsPage.addButton()),
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
    WaitUntil(ProductsPage.familySelect(), isPresent()),
  );

// ---------------------------------------------------------------------------------------------
// The product form's family, attributes and naming

/**
 * Opens a `mat-select`, picks `option` by its exact text, and waits until the list has closed.
 *
 * The list itself is waited for, since neither of the nearer signs proves it closed: a chosen option
 * may leave the choices at once («افزودن ویژگی»), and `aria-expanded` turns false as the closing
 * animation starts. A select clicked during that animation ends up closed, or offers an option that
 * vanishes under the click.
 */
export const ChooseFromSelect = (
  select: Answerable<PageElement>,
  option: string,
): Task =>
  Task.where(
    d`#actor chooses "${option}"`,
    WaitUntil(select, isPresent()),
    Click.on(select),
    // Present, not visible: a long list scrolls, and `isVisible()` never finds an option outside it.
    WaitUntil(SelectsPage.option(option), isPresent()),
    Click.on(SelectsPage.option(option)),
    WaitUntil(SelectsPage.openList(), isGone()),
  );

export const ChooseProductFamily = (family: string): Task =>
  ChooseFromSelect(ProductsPage.familySelect(), family);

/** The select of one attribute appears once the family is chosen. */
export const ChooseAttributeValue = (attribute: string, value: string): Task =>
  ChooseFromSelect(ProductsPage.attributeSelect(attribute), value);

/** The form's «نحوه نام‌گذاری». Manual naming has a «نام کامل» to fill, which opens holding the
 * automatic name unless there was one; automatic has none. */
export const ChooseProductNaming = (naming: ProductNaming): Task =>
  naming === 'manual'
    ? Task.where(
        '#actor chooses manual naming in the product form',
        Click.on(ProductsPage.namingOption('دستی')),
        // Present, not visible: below a family's selects it is scrolled out of the dialog's view.
        WaitUntil(ProductsPage.nameField(), isPresent()),
      )
    : Task.where(
        '#actor chooses automatic naming in the product form',
        Click.on(ProductsPage.namingOption('خودکار')),
        WaitUntil(ProductsPage.nameField(), isGone()),
      );

// ---------------------------------------------------------------------------------------------
// The product tree (product-tree.feature): every node — folder or product — is reached in the tree,
// and acted on through its menu.

/**
 * Brings product `fullName` into view on the open `/products` page the way a person finds it in a
 * large tree: by searching for its full name, which opens every folder above it. Its node is named by
 * that full name, however the product is named.
 */
export const RevealTheProduct = (fullName: string): Task =>
  Task.where(
    d`#actor finds product "${fullName}" in the product tree`,
    // Present, not visible: the empty, unfocused search box's unfloated label lies over its
    // centre, so `isVisible()`'s hit-test never finds the input (CLAUDE.md, "Waiting").
    WaitUntil(ProductTreePage.searchBox(), isPresent()),
    Enter.theValue(fullName).into(ProductTreePage.searchBox()),
    WaitUntil(ProductTreePage.node(fullName), isPresent()),
    Scroll.to(ProductTreePage.node(fullName)),
    WaitUntil(ProductTreePage.node(fullName), isVisible()),
  );

/** What the visitor sees once a form has saved a product: it, in the tree of the page they are on. */
export const EnsureTheProductIsShownInTheTree = RevealTheProduct;

/** Brings the folder at `path` into view: a folder never matches a search itself, so one of the
 * products below it is searched for — there always is one, or the folder would be gone. */
const RevealTheFolder = (path: string): Interaction =>
  Interaction.where(
    d`#actor finds folder "${path}" in the product tree`,
    async (actor) => {
      const folders =
        await readAsTheSystemAdmin<ProductFolderSummary[]>('product-folders');
      const below = folderIdsUnder(folders, theFolderAt(folders, path).id);
      const product = (
        await readAsTheSystemAdmin<ProductSummary[]>('products')
      ).find(({ folderId }) => folderId !== null && below.includes(folderId));
      if (!product) {
        throw new Error(`No product is below folder "${path}".`);
      }
      await WaitUntil(ProductTreePage.searchBox(), isPresent()).performAs(
        actor,
      );
      await Enter.theValue(product.fullName)
        .into(ProductTreePage.searchBox())
        .performAs(actor);
      await WaitUntil(
        ProductTreePage.node(lastNameOf(path)),
        isPresent(),
      ).performAs(actor);
    },
  );

const lastNameOf = (path: string): string => segmentsOf(path).slice(-1)[0];

const ChooseInTheMenuOf = (nodeName: string, label: string): Task =>
  Task.where(
    d`#actor chooses «${label}» in the menu of "${nodeName}"`,
    WaitUntil(ProductTreePage.nodeMenuButton(nodeName), isPresent()),
    Click.on(ProductTreePage.nodeMenuButton(nodeName)),
    WaitUntil(ProductTreePage.nodeMenuItem(label), isVisible()),
    Click.on(ProductTreePage.nodeMenuItem(label)),
  );

const PRODUCT_MENU_ITEMS = {
  edit: 'ویرایش',
  'create-similar-product': 'تعریف محصول مشابه',
  delete: 'حذف',
};

/** Finds product `fullName` on the open `/products` page and chooses `action` in its menu. */
export const ChooseProductAction = (
  fullName: string,
  action: keyof typeof PRODUCT_MENU_ITEMS,
): Task =>
  Task.where(
    d`#actor chooses ${action} in the menu of "${fullName}"`,
    RevealTheProduct(fullName),
    ChooseInTheMenuOf(fullName, PRODUCT_MENU_ITEMS[action]),
  );

/** The folder's «ویرایش کد», the one thing its menu offers, and to the System Admin only. */
export const OpenTheCodeDialogOfFolder = (path: string): Task =>
  Task.where(
    d`#actor opens the code dialog of folder "${path}"`,
    LocateProductsPage(),
    RevealTheFolder(path),
    ChooseInTheMenuOf(lastNameOf(path), 'ویرایش کد'),
    WaitUntil(ProductTreePage.folderCodeField(), isVisible()),
  );

export const OpenEditProductForm = (fullName: string): Task =>
  Task.where(
    d`#actor opens the edit form for "${fullName}"`,
    LocateProductsPage(),
    ChooseProductAction(fullName, 'edit'),
    WaitUntil(ProductsPage.submitButton(), isVisible()),
  );

export const OpenDeleteConfirmation = (fullName: string): Task =>
  Task.where(
    d`#actor opens the delete confirmation for "${fullName}"`,
    LocateProductsPage(),
    ChooseProductAction(fullName, 'delete'),
    WaitUntil(ProductsPage.confirmDeleteButton(), isVisible()),
  );

/**
 * Submitting a form means clicking *and* waiting for the answer (this suite's waiting convention):
 * polls until either the form is no longer on top — its submit button gone or covered, so it was
 * saved, or a confirmation was asked over it — or the site has told the visitor what was wrong.
 */
export const WaitForTheProductFormToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the product form to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const submitButton = await actor.answer(ProductsPage.submitButton());
        if (!(await submitButton.isVisible())) {
          return;
        }
        if (await theOpenDialogShowsAnAlert(actor)) {
          return;
        }
        if (
          await anyIsVisible(await actor.answer(ProductsPage.fieldErrors()))
        ) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('product dialog');
    },
  );

/** Same idea as `WaitForTheProductFormToBeAnswered`, for the delete confirmation dialog. */
export const WaitForTheDeleteConfirmationToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the delete confirmation to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const confirmButton = await actor.answer(
          ProductsPage.confirmDeleteButton(),
        );
        if (!(await confirmButton.isVisible())) {
          return;
        }
        if (await theOpenDialogShowsAnAlert(actor)) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('product dialog');
    },
  );

/**
 * Searches a component/material picker (a searchable autocomplete combobox) for a name and chooses
 * it — the MI form's rows (`mi-form.ts`). Every name handed to this is registered up front, via
 * `RegisterUnderlyingComponentsAndMaterials` below — the picker cannot offer a name that isn't
 * already registered — so the option always exists once the name is typed.
 */
export const SelectOption = (
  comboBox: Answerable<PageElement>,
  optionText: string,
): Task =>
  ChooseFromSearchableSelect(
    comboBox,
    optionText,
    PageElement.located(By.role('option', { name: optionText, exact: true })),
  );

/**
 * Registers, via API, every component and material a recipe names — what its MI needs to exist. Must
 * run BEFORE the MI form is opened: its pickers list what is registered at that instant.
 */
export const RegisterUnderlyingComponentsAndMaterials = (
  components: NewComponentInProduct[],
): Task => {
  const activities = components.flatMap((component) => [
    RegisterComponent.viaApiUsing({ name: component.name }),
    ...component.materials.map((material) =>
      RegisterMaterial.viaApiUsing(material),
    ),
  ]);
  if (activities.length === 0) {
    return Task.where(
      '#actor registers no underlying components or materials, as the product has none',
      Interaction.where(
        '#actor registers nothing, as no components were given',
        () => undefined,
      ),
    );
  }
  return Task.where(
    '#actor registers the components and materials a product composition references',
    ...activities,
  );
};
