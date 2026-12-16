import { Answerable, d, Interaction, Task } from '@serenity-js/core';
import { equals, isPresent } from '@serenity-js/assertions';
import { By, Click, isVisible, PageElement } from '@serenity-js/web';
import { ChooseFromSelect } from '../common/choose-from-select';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { TextsAtOnce } from '../common/texts-at-once';
import { ProductsPage } from '../ui/products-page';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import {
  anyIsVisible,
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { NewComponentInProduct, ProductNaming } from './product-details';
import { ChooseProductAction } from './product-list';
import { LocateProductsPage } from './products-page-visit';
import { RegisterComponent } from './register-component';
import { RegisterMaterial } from './register-material';

/** «محصول جدید» on the open `/products` page: the form starts from the branch chosen there. */
export const OpenTheNewProductFormFromTheOpenPage = (): Task =>
  Task.where(
    '#actor opens the new product form from the open products page',
    Click.on(ProductsPage.addButton()),
    WaitUntil(ProductsPage.newProductFormHeading(), isVisible()),
    WaitUntil(ProductsPage.familySelect(), isPresent()),
  );

export const OpenNewProductForm = (): Task =>
  Task.where(
    '#actor opens the new product form',
    LocateProductsPage(),
    OpenTheNewProductFormFromTheOpenPage(),
  );

// ---------------------------------------------------------------------------------------------
// The product form's family, attributes and naming

export const ChooseProductFamily = (family: string): Task =>
  ChooseFromSelect(ProductsPage.familySelect(), family);

/** The select of one attribute appears once the family is chosen. */
export const ChooseAttributeValue = (attribute: string, value: string): Task =>
  ChooseFromSelect(ProductsPage.attributeSelect(attribute), value);

/** «در فرم ثبت محصول خانواده «…» و <ویژگی> «…» انتخاب شده باشد» — chosen already, by no step. */
export const EnsureTheProductFormHasChosen = (
  family: string,
  attribute: string,
  value: string,
): Task =>
  Task.where(
    d`#actor ensures the product form has chosen "${family}" and "${attribute}" "${value}"`,
    WaitUntil(TextsAtOnce(ProductsPage.familySelect()), equals([family])),
    WaitUntil(
      TextsAtOnce(ProductsPage.attributeSelect(attribute)),
      equals([value]),
    ),
  );

/** «نام نهایی محصول در فرم «…» و مسیر آن «…» باشد» — what the form says before saving. */
export const EnsureTheProductFormForetells = (
  fullName: string,
  path: string,
): Task =>
  Task.where(
    d`#actor ensures the product form foretells "${fullName}" at "${path}"`,
    WaitUntil(TextsAtOnce(ProductsPage.fullNamePreview()), equals([fullName])),
    WaitUntil(TextsAtOnce(ProductsPage.pathPreview()), equals([path])),
  );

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
