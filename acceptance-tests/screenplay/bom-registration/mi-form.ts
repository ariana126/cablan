import {
  Answerable,
  AnswersQuestions,
  d,
  Interaction,
  notes,
  Question,
  QuestionAdapter,
  Task,
  UsesAbilities,
  Wait,
} from '@serenity-js/core';
import { equals } from '@serenity-js/assertions';
import {
  By,
  Click,
  Enter,
  isVisible,
  Navigate,
  PageElement,
  Value,
} from '@serenity-js/web';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { AuthNotes, LogIn } from '../common/login';
import { PersonaCredentialsNotes } from '../common/personas';
import { ChooseRowAction } from '../common/row-actions';
import { ChooseFromSearchableSelect } from '../common/searchable-select';
import { escapedForARegExp } from '../common/text-patterns';
import {
  anyIsVisible,
  theDialogWasNotAnswered,
  theOpenDialogShowsAnAlert,
} from '../common/dialog-answer';
import { ConfirmTheCorrectionIfAsked } from '../common/correction-confirmation';
import { ManufacturingInstructionsPage as MiPage } from '../ui/manufacturing-instructions-page';
import { SelectOption } from './products-form';
import { RecipeLine } from './manufacturing-instruction-records';

/**
 * The MI page's forms (`/manufacturing-instructions`) — the browser door of every active `When` of
 * registring-mi.feature. The composition editor is the one the product form had (plan F2), so these
 * are the product form's composition helpers (`products-form.ts`), moved onto the MI dialog.
 */

/** The "locate task" every UI-driving MI task starts from: a browser session, then the page. */
export const LocateMiPage = (): Task =>
  Task.where(
    '#actor locates the MI page',
    LogIn.using(
      notes<AuthNotes>().get('username'),
      notes<PersonaCredentialsNotes>().get('password'),
    ),
    Navigate.to('/manufacturing-instructions'),
    WaitUntil(MiPage.heading(), isVisible()),
  );

export const OpenNewMiForm = (): Task =>
  Task.where(
    '#actor opens the new MI form',
    LocateMiPage(),
    Click.on(MiPage.addButton()),
    WaitUntil(MiPage.newMiFormHeading(), isVisible()),
  );

/** The edit form of the MI with `miCode`, from its row's menu. */
export const OpenEditMiForm = (miCode: string): Task =>
  Task.where(
    d`#actor opens the edit form of MI "${miCode}"`,
    LocateMiPage(),
    ChooseRowAction(miCode, 'edit'),
    WaitUntil(MiPage.submitButton(), isVisible()),
  );

/** «تعریف روش تولید (MI) مشابه» on the row of `miCode`: the new MI form, filled from it. */
export const OpenSimilarMiForm = (miCode: string): Task =>
  Task.where(
    d`#actor chooses to define an MI similar to "${miCode}"`,
    LocateMiPage(),
    ChooseRowAction(miCode, 'create-similar-mi'),
    WaitUntil(MiPage.newMiFormHeading(), isVisible()),
  );

/** «حذف» on the row of `miCode`, then its confirmation. */
export const OpenMiDeleteConfirmation = (miCode: string): Task =>
  Task.where(
    d`#actor opens the delete confirmation of MI "${miCode}"`,
    LocateMiPage(),
    ChooseRowAction(miCode, 'delete'),
    WaitUntil(MiPage.confirmDeleteButton(), isVisible()),
  );

/** The product picker of the open form: typed, then the option «<full name> — <full code>». */
export const ChooseTheProductOfTheMi = (productName: string): Task =>
  ChooseFromSearchableSelect(
    MiPage.productSelect(),
    productName,
    PageElement.located(
      By.role('option', {
        name: new RegExp(`^${escapedForARegExp(productName)}( — .+)?$`),
      }),
    ),
  );

const nothing = (description: string): Task =>
  Task.where(
    description,
    Interaction.where(description, () => undefined),
  );

/** Adds `materials` to an open component row, one row each. */
export const AddMaterialsToMiComponent = (
  componentRow: Answerable<PageElement>,
  materials: string[],
): Task =>
  materials.length === 0
    ? nothing('#actor adds no materials, as none were given')
    : Task.where(
        '#actor adds materials to a component row of the MI form',
        ...materials.flatMap((material) => [
          Click.on(MiPage.addMaterialButton(componentRow)),
          WaitUntil(
            MiPage.materialNameField(MiPage.materialRows(componentRow).last()),
            isVisible(),
          ),
          SelectOption(
            MiPage.materialNameField(MiPage.materialRows(componentRow).last()),
            material,
          ),
        ]),
      );

/** Appends a component row to the open MI form, names it and adds its materials. */
export const AddComponentToTheMiForm = (component: RecipeLine): Task =>
  Task.where(
    d`#actor adds component "${component.name}" to the open MI form`,
    Click.on(MiPage.addComponentButton()),
    WaitUntil(
      MiPage.componentNameField(MiPage.componentRows().last()),
      isVisible(),
    ),
    SelectOption(
      MiPage.componentNameField(MiPage.componentRows().last()),
      component.name,
    ),
    AddMaterialsToMiComponent(
      MiPage.componentRows().last(),
      component.materials,
    ),
  );

/** Every component of `recipe`, in order. */
export const AddTheRecipeToTheMiForm = (recipe: RecipeLine[]): Task =>
  recipe.length === 0
    ? nothing('#actor adds no components, as none were given')
    : Task.where(
        '#actor adds the composition to the open MI form',
        ...recipe.map(AddComponentToTheMiForm),
      );

/** Removes the component row named `componentName` from the open form. */
export const RemoveTheComponentRow = (componentName: string): Task =>
  Task.where(
    d`#actor removes component "${componentName}" from the open MI form`,
    Click.on(
      MiPage.removeComponentButton(MiPage.componentRowNamed(componentName)),
    ),
  );

/** Removes the material row `materialName` of the component row `componentName` of the open form. */
export const RemoveTheMaterialRow = (
  componentName: string,
  materialName: string,
): Task =>
  Task.where(
    d`#actor removes material "${materialName}" of component "${componentName}" from the open MI form`,
    Click.on(
      MiPage.removeMaterialButton(
        MiPage.materialRowNamed(
          MiPage.componentRowNamed(componentName),
          materialName,
        ),
      ),
    ),
  );

/** Removes every component row of the open form. */
export const RemoveEveryComponentRow = (): Interaction =>
  Interaction.where(
    '#actor removes every component row of the MI form',
    async (actor) => {
      let remaining = await actor.answer(MiPage.componentRows().count());
      while (remaining > 0) {
        const row = await actor.answer(MiPage.componentRows().first());
        await (await actor.answer(MiPage.removeComponentButton(row))).click();
        remaining -= 1;
      }
    },
  );

/** Whether the MI form has had its answer: closed (saved), or showing a field error or its alert. */
const theMiFormHasAnswered = async (
  actor: AnswersQuestions & UsesAbilities,
): Promise<boolean> =>
  !(await (await actor.answer(MiPage.submitButton())).isVisible()) ||
  (await anyIsVisible(await actor.answer(MiPage.fieldErrors()))) ||
  (await theOpenDialogShowsAnAlert(actor));

/**
 * Submitting means clicking *and* waiting for the answer: the dialog closed (saved), or the visitor
 * was told what was wrong (a field error, or the dialog's alert banner).
 */
export const WaitForTheMiFormToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the MI form to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        if (await theMiFormHasAnswered(actor)) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw theDialogWasNotAnswered('MI dialog');
    },
  );

export const SubmitTheMiForm = (): Task =>
  Task.where(
    '#actor submits the MI form',
    Click.on(MiPage.submitButton()),
    WaitForTheMiFormToBeAnswered(),
  );

/**
 * A «تلاش …» that may be the System Admin's correction of an MI in use (issue #147): submitted, the
 * correction confirmation given if the site asks for it (it asks the System Admin only, and the
 * design does not pin whether a duplicate MI code or an emptied composition is refused before or
 * after it asks), then the form's own answer. For any other role it is `SubmitTheMiForm`.
 */
export const SubmitTheMiFormConfirmingTheCorrectionIfAsked = (): Task =>
  Task.where(
    '#actor submits the MI form, confirming the correction if asked',
    Click.on(MiPage.submitButton()),
    ConfirmTheCorrectionIfAsked(theMiFormHasAnswered),
    WaitForTheMiFormToBeAnswered(),
  );

/** The delete confirmation, confirmed and answered. */
export const ConfirmTheMiDeletion = (): Task =>
  Task.where(
    '#actor confirms the MI deletion',
    Click.on(MiPage.confirmDeleteButton()),
    Interaction.where(
      '#actor waits for the delete confirmation to be answered',
      async (actor) => {
        const deadline = Date.now() + 5_000;
        do {
          if (
            !(await (
              await actor.answer(MiPage.confirmDeleteButton())
            ).isVisible())
          ) {
            return;
          }
          if (await theOpenDialogShowsAnAlert(actor)) {
            return;
          }
          await new Promise((resolve) =>
            setTimeout(resolve, POLLING_INTERVAL_MS),
          );
        } while (Date.now() < deadline);
        throw theDialogWasNotAnswered('MI delete confirmation');
      },
    ),
  );

/** The component names of the open MI form, top to bottom, as their pickers show them. */
export const TheComponentOrderInTheMiForm = (): QuestionAdapter<string[]> =>
  Question.about('the component order in the open MI form', async (actor) => {
    const names: string[] = [];
    for (const row of await actor.answer(MiPage.componentRows())) {
      names.push(await actor.answer(Value.of(MiPage.componentNameField(row))));
    }
    return names;
  });

/** The composition of the open MI form, as it reads. */
export const TheCompositionInTheMiForm = (): QuestionAdapter<RecipeLine[]> =>
  Question.about('the composition in the open MI form', async (actor) => {
    const recipe: RecipeLine[] = [];
    for (const row of await actor.answer(MiPage.componentRows())) {
      const materials: string[] = [];
      for (const materialRow of await actor.answer(MiPage.materialRows(row))) {
        materials.push(
          await actor.answer(Value.of(MiPage.materialNameField(materialRow))),
        );
      }
      recipe.push({
        name: await actor.answer(Value.of(MiPage.componentNameField(row))),
        materials,
      });
    }
    return recipe;
  });

const sorted = (names: string[]): string[] =>
  [...names].sort((a, b) => a.localeCompare(b));

/**
 * Brings the open form's component rows into `order` with their «انتقال … به بالا» buttons: for each
 * place from the top, the component that belongs there is moved up until it is there.
 */
export const MoveTheMiComponentsInto = (order: string[]): Task =>
  Task.where(
    d`#actor moves the components of the open MI form into the order ${order}`,
    Wait.until(
      Question.about('the components of the open MI form', async (actor) =>
        sorted(await actor.answer(TheComponentOrderInTheMiForm())),
      ),
      equals(sorted(order)),
    ),
    Interaction.where(
      d`#actor clicks the move-up buttons that give the order ${order}`,
      async (actor) => {
        const current = await actor.answer(TheComponentOrderInTheMiForm());
        for (let place = 0; place < order.length; place++) {
          let at = current.indexOf(order[place]);
          while (at > place) {
            await Click.on(
              MiPage.moveComponentUpButton(order[place]),
            ).performAs(actor);
            [current[at - 1], current[at]] = [current[at], current[at - 1]];
            at -= 1;
          }
        }
      },
    ),
    Wait.until(TheComponentOrderInTheMiForm(), equals(order)),
  );

/** Overwrites the MI code field of the open form. */
export const EnterTheMiCode = (miCode: string): Task =>
  Task.where(
    d`#actor enters MI code "${miCode}"`,
    Enter.theValue(miCode).into(MiPage.miCodeField()),
  );

/** Overwrites the standard length field of the open form. */
export const EnterTheMiStandardLength = (standardLength: string): Task =>
  Task.where(
    d`#actor enters standard length "${standardLength}"`,
    Enter.theValue(standardLength).into(MiPage.standardLengthField()),
  );
