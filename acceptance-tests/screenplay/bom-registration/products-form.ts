import { Answerable, d, Interaction, notes, Task } from '@serenity-js/core';
import { isPresent } from '@serenity-js/assertions';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import {
  By,
  Click,
  Enter,
  isVisible,
  Navigate,
  PageElement,
} from '@serenity-js/web';
import { ProductsPage } from '../ui/products-page';
import { ProductTreePage } from '../ui/product-tree-page';
import { AuthNotes, LogIn } from '../common/login';
import { PersonaCredentialsNotes } from '../common/personas';
import {
  fullNameOf,
  ownNameOf,
  parentPathOf,
  pathOf,
  segmentsOf,
} from './product-path';
import { escapedForARegExp } from '../common/text-patterns';
import { readAsTheSystemAdmin } from '../common/observer';
import {
  NewComponentInProduct,
  NewMaterialInComponent,
  ProductNaming,
} from './product-details';
import {
  folderAt,
  folderIdAt,
  foldersBelow,
  ProductFolderSummary,
} from './product-folder-records';
import { ProductSummary } from './view-product-list';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import { RegisterComponent } from './register-component';
import { RegisterMaterial } from './register-material';
import {
  anyIsVisible,
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';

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
    WaitUntil(ProductsPage.nameField(), isVisible()),
  );

// ---------------------------------------------------------------------------------------------
// The product tree (product-tree.feature): every node — folder or product — is reached in the tree,
// and acted on through its menu.

/**
 * Brings the node at `path` («شبکه › UTP › LEGRAND», or a bare root name) into view on the open
 * `/products` page. A root node is always shown. A deeper one is found the way a person finds it
 * in a large tree, by searching for its full name. A product matches itself, and a folder shows as
 * the ancestor of the products below it. The search opens every folder above a match
 * (`filterProductTree`). A folder with no product beneath it never matches a search, so it is reached
 * by opening the folders above it, one after the other.
 */
export const RevealTheTreeNode = (path: string): Task =>
  segmentsOf(path).length <= 1
    ? Task.where(
        d`#actor finds "${path}" at the root of the product tree`,
        WaitUntil(ProductTreePage.node(ownNameOf(path)), isVisible()),
      )
    : Task.where(
        d`#actor finds "${path}" in the product tree`,
        // Present, not visible: the empty, unfocused search box's unfloated label lies over its
        // centre, so `isVisible()`'s hit-test never finds the input (CLAUDE.md, "Waiting").
        WaitUntil(ProductTreePage.searchBox(), isPresent()),
        BringTheNodeIntoTheOpenTree(path),
        WaitUntil(ProductTreePage.node(ownNameOf(path)), isVisible()),
      );

/**
 * Opens the tree down to the node at `path`: the folders above a folder holding no product, or else a
 * search. What is typed into the search is usually its path's names joined by
 * a space — a product's full name, or part of the full name of every product below a folder. A
 * manually named product (issue #141) breaks that: its full name is not its path's. So the term
 * comes from the system, read as یاشار: a product's own full name; for a folder, the joined names
 * while a product below it still carries them, otherwise the folder's full code, which every
 * product below it begins its full code with (the search matches full codes too).
 */
const BringTheNodeIntoTheOpenTree = (path: string): Interaction =>
  Interaction.where(
    d`#actor brings "${path}" into view in the tree`,
    async (actor) => {
      const term = await theSearchTermFor(path);
      if (term !== undefined) {
        await Enter.theValue(term)
          .into(ProductTreePage.searchBox())
          .performAs(actor);
        return;
      }
      for (const name of segmentsOf(path).slice(0, -1)) {
        const openTheFolder = ProductTreePage.openFolderButton(name);
        await WaitUntil(openTheFolder, isVisible()).performAs(actor);
        await Click.on(openTheFolder).performAs(actor);
      }
    },
  );

/** What finds the node at `path` in the tree's search; `undefined` for a folder no product is below. */
const theSearchTermFor = async (path: string): Promise<string | undefined> => {
  const joined = fullNameOf(path);
  const folders =
    await readAsTheSystemAdmin<ProductFolderSummary[]>('product-folders');
  const products = await readAsTheSystemAdmin<ProductSummary[]>('products');
  const parentId = folderIdAt(folders, parentPathOf(path));
  const product = products.find(
    (candidate) =>
      parentId !== undefined &&
      (candidate.folderId ?? null) === parentId &&
      candidate.name === ownNameOf(path),
  );
  if (product) {
    return product.fullName;
  }
  const folder = folderAt(folders, path);
  if (folder !== undefined) {
    const subtree = new Set(
      [folder, ...foldersBelow(folders, folder.id)].map(({ id }) => id),
    );
    if (
      !products.some(
        ({ folderId }) => folderId !== null && subtree.has(folderId),
      )
    ) {
      return undefined;
    }
  }
  if (
    folder === undefined ||
    products.some((candidate) => candidate.fullName.includes(joined))
  ) {
    return joined;
  }
  return folder.fullCode;
};

/** Issue #141: the product form's «نحوه نام‌گذاری» set to `naming`, then its name field waited for
 * under that mode's label. */
export const ChooseProductNaming = (naming: ProductNaming): Task =>
  naming === 'manual'
    ? Task.where(
        '#actor chooses manual naming in the product form',
        Click.on(ProductsPage.namingOption('دستی')),
        WaitUntil(ProductsPage.manualNameField(), isVisible()),
      )
    : Task.where(
        '#actor chooses path naming in the product form',
        Click.on(ProductsPage.namingOption('بر اساس مسیر')),
        WaitUntil(ProductsPage.closingPhraseField(), isVisible()),
      );

export type TreeNodeAction =
  | 'new-folder-here'
  | 'new-product-here'
  | 'edit'
  | 'move'
  | 'create-similar-product'
  | 'delete';

const NODE_MENU_ITEMS: Record<TreeNodeAction, string> = {
  'new-folder-here': 'پوشه جدید در اینجا',
  'new-product-here': 'محصول جدید در اینجا',
  edit: 'ویرایش',
  move: 'انتقال',
  'create-similar-product': 'تعریف محصول مشابه',
  delete: 'حذف',
};

/** Finds the node at `path` on the open `/products` page and chooses `action` in its menu. */
export const ChooseTreeNodeAction = (
  path: string,
  action: TreeNodeAction,
): Task => {
  const name = ownNameOf(path);
  const item = ProductTreePage.nodeMenuItem(NODE_MENU_ITEMS[action]);
  return Task.where(
    d`#actor chooses ${action} in the menu of "${path}"`,
    RevealTheTreeNode(path),
    WaitUntil(ProductTreePage.nodeMenuButton(name), isVisible()),
    Click.on(ProductTreePage.nodeMenuButton(name)),
    WaitUntil(item, isVisible()),
    Click.on(item),
  );
};

/**
 * The option of a folder picker that names the folder at `path`. The frontend writes it as the
 * folder's full name («شبکه UTP مس», `folder-options.ts`). The pattern also accepts the path form
 * and a trailing « — <full code>». Those two alternatives are harmless and match nothing today.
 */
export const folderOptionNamePattern = (path: string): RegExp =>
  new RegExp(
    `^(${escapedForARegExp(fullNameOf(path))}|${escapedForARegExp(
      pathOf(segmentsOf(path)),
    )})( — .+)?$`,
  );

/** Picks the folder at `path` in a folder picker (the product form's «پوشه», the move dialog's
 * «مقصد»), searching it by the folder's full name. The empty path is «ریشه». */
export const ChooseTheFolderIn = (
  picker: Answerable<PageElement>,
  path: string,
): Task =>
  segmentsOf(path).length === 0
    ? ChooseFromSearchableSelect(
        picker,
        'ریشه',
        ProductTreePage.option(/^ریشه$/),
      )
    : ChooseFromSearchableSelect(
        picker,
        fullNameOf(path),
        ProductTreePage.option(folderOptionNamePattern(path)),
      );

/** The product at `path` (or a root product's bare name): its node's «ویرایش». */
export const OpenEditProductForm = (currentName: string): Task =>
  Task.where(
    d`#actor opens the edit form for "${currentName}"`,
    LocateProductsPage(),
    ChooseTreeNodeAction(currentName, 'edit'),
    WaitUntil(ProductsPage.nameField(), isVisible()),
  );

export const OpenDeleteConfirmation = (name: string): Task =>
  Task.where(
    d`#actor opens the delete confirmation for "${name}"`,
    LocateProductsPage(),
    ChooseTreeNodeAction(name, 'delete'),
    WaitUntil(ProductsPage.confirmDeleteButton(), isVisible()),
  );

/**
 * Submitting a form means clicking *and* waiting for the answer (this suite's waiting convention):
 * polls until either the dialog has closed — the name field is no longer visible, meaning the
 * request succeeded — or the site has told the visitor what was wrong (the form's root-level error
 * banner became visible). Mirrors
 * `screenplay/bom-registration/materials-form.ts#WaitForTheMaterialFormToBeAnswered`.
 */
export const WaitForTheProductFormToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the product form to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        const nameField = await actor.answer(ProductsPage.nameField());
        if (!(await nameField.isVisible())) {
          return;
        }
        const error = await actor.answer(ProductsPage.formError());
        if (await error.isVisible()) {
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
 * it. Every name handed to this is registered up front, via
 * `RegisterUnderlyingComponentsAndMaterials`/`RegisterUnderlyingMaterials` below — the picker
 * structurally cannot offer a name that isn't already registered (see
 * `frontend/src/app/features/products/product-form-dialog.ts`'s own class-level comment) — so the
 * option always exists once the name is typed.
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
 * Registers, via API, every material a component references — the master `Material` rows
 * `ProductCompositionFactory` now requires to already exist before a product/component can be
 * registered or edited (`backend/src/modules/products/CLAUDE.md`'s "The one place this module
 * crosses another module's boundary"). This feature's own test data
 * (`product-details.ts#freshMaterialInComponent`) invents a brand-new name on every call, so nothing
 * here is ever already registered — this always registers every material it's handed, rather than
 * checking first.
 *
 * Guarded the same way `AddMaterialsToComponent` below guards its own empty case: a `Task.where`
 * with zero activities is Serenity/JS's own convention for an *unimplemented* task, which would
 * misreport "a component with no materials" as a gap in this suite's automation rather than the
 * deliberate shape "قانون: هر جز حداقل یک مواد اولیه دارد"'s negative scenarios need.
 */
export const RegisterUnderlyingMaterials = (
  materials: NewMaterialInComponent[],
): Task => {
  if (materials.length === 0) {
    return Task.where(
      '#actor registers no underlying materials, as none were given',
      Interaction.where(
        '#actor registers nothing, as no materials were given',
        () => undefined,
      ),
    );
  }
  return Task.where(
    '#actor registers the materials a component references',
    ...materials.map((material) => RegisterMaterial.viaApiUsing(material)),
  );
};

/**
 * Registers, via API, every component (and each of its materials) a product's composition
 * references — the same requirement as `RegisterUnderlyingMaterials` above, one level up. Must run
 * BEFORE the product form is ever opened: the dialog's `mat-select`s are populated from a snapshot
 * of `/components`/`/materials` taken the instant it opens
 * (`product-form-dialog.ts`'s own class-level comment), so a component/material registered only
 * *after* the dialog is already open would never appear as an option.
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

/**
 * Adds materials to an already-open component row, one row per material — the shared building
 * block behind both a brand-new component's materials (`AddComponentWithMaterials` below) and
 * adding further materials to an already-registered component
 * (`edit-product.ts#RegisterMultipleMaterialsForComponent`). An empty `materials` array is a no-op,
 * which is exactly the shape "قانون: هر جز حداقل یک مواد اولیه دارد"'s negative scenario needs.
 *
 * That empty case is handled as its own branch rather than falling through to
 * `Task.where(description, ...materials.flatMap(...))`: with zero materials the `flatMap` produces
 * zero activities, and `Task.where` with zero activities is Serenity/JS's own convention for an
 * *unimplemented* task — it always rejects with `ImplementationPendingError`, which would misreport
 * a deliberate no-op as a gap in this suite's automation. The branch instead returns a `Task.where`
 * guarded by one real (no-op) `Interaction`, so it always has at least one activity.
 */
export const AddMaterialsToComponent = (
  componentRow: Answerable<PageElement>,
  materials: NewMaterialInComponent[],
): Task => {
  if (materials.length === 0) {
    return Task.where(
      '#actor adds materials to a component row',
      Interaction.where(
        '#actor adds no materials, as none were given',
        () => undefined,
      ),
    );
  }
  return Task.where(
    '#actor adds materials to a component row',
    ...materials.flatMap((material) => [
      Click.on(ProductsPage.addMaterialButton(componentRow)),
      WaitUntil(
        ProductsPage.materialNameField(
          ProductsPage.materialRows(componentRow).last(),
        ),
        isVisible(),
      ),
      SelectOption(
        ProductsPage.materialNameField(
          ProductsPage.materialRows(componentRow).last(),
        ),
        material.name,
      ),
    ]),
  );
};

/**
 * Appends a new component row to the currently-open product form, names it, and adds each of its
 * materials — used both for a brand-new product's components (`register-product.ts#RegisterProduct`)
 * and for adding further components to an already-registered one
 * (`edit-product.ts#RegisterMultipleComponentsForProduct`/`RegisterComponentForProduct`).
 * `details.materials` may be empty, which is exactly the shape "قانون: هر جز حداقل یک مواد اولیه
 * دارد"'s negative scenario needs: a named row with none of its own, submitted deliberately.
 */
export const AddComponentWithMaterials = (
  details: NewComponentInProduct,
): Task =>
  Task.where(
    d`#actor adds component "${details.name}" with its materials to the open product form`,
    Click.on(ProductsPage.addComponentButton()),
    WaitUntil(
      ProductsPage.componentNameField(ProductsPage.componentRows().last()),
      isVisible(),
    ),
    SelectOption(
      ProductsPage.componentNameField(ProductsPage.componentRows().last()),
      details.name,
    ),
    AddMaterialsToComponent(
      ProductsPage.componentRows().last(),
      details.materials,
    ),
  );

/**
 * Removes every component row currently on the open form, one at a time — "قانون: هر محصول حداقل
 * یک جز دارد"'s negative scenario ("حذف تمام اجزای محصول") drives the form into this deliberately
 * invalid state to prove the backend refuses it.
 */
export const RemoveAllComponentRows = (): Interaction =>
  Interaction.where('#actor removes all component rows', async (actor) => {
    let remaining = await actor.answer(ProductsPage.componentRows().count());
    while (remaining > 0) {
      const row = await actor.answer(ProductsPage.componentRows().first());
      const removeButton = await actor.answer(
        ProductsPage.removeComponentButton(row),
      );
      await removeButton.click();
      remaining -= 1;
    }
  });

/**
 * Removes every material row of a given component row currently on the open form — the same idea
 * as `RemoveAllComponentRows`, one level down, for "قانون: هر جز حداقل یک مواد اولیه دارد"'s
 * negative scenario ("حذف تمام مواد اولیه جز").
 */
export const RemoveAllMaterialRowsOf = (
  componentRow: Answerable<PageElement>,
): Interaction =>
  Interaction.where(
    '#actor removes all material rows of a component',
    async (actor) => {
      let remaining = await actor.answer(
        ProductsPage.materialRows(componentRow).count(),
      );
      while (remaining > 0) {
        const row = await actor.answer(
          ProductsPage.materialRows(componentRow).first(),
        );
        const removeButton = await actor.answer(
          ProductsPage.removeMaterialButton(row),
        );
        await removeButton.click();
        remaining -= 1;
      }
    },
  );

const EnsureProductsFormErrorShown = (description: string): Task =>
  Task.where(description, WaitUntil(ProductsPage.formError(), isVisible()));

/** "پیغام خطای حداقل یک جز برای محصول نشان داده شود" — a product submitted/edited with zero components. */
export const EnsureAtLeastOneComponentErrorShown = (): Task =>
  EnsureProductsFormErrorShown(
    '#actor ensures the at-least-one-component error was shown',
  );

/** "پیغام خطای حداقل یک مواد اولیه برای جز نشان داده شود" — a component submitted/edited with zero materials. */
export const EnsureAtLeastOneMaterialErrorShown = (): Task =>
  EnsureProductsFormErrorShown(
    '#actor ensures the at-least-one-material error was shown',
  );
