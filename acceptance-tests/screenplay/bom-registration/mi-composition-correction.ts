import { d, Interaction, Task } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { Click, Enter, isVisible, Text } from '@serenity-js/web';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import {
  ConfirmTheCorrection,
  DeclineTheCorrection,
} from '../common/correction-confirmation';
import { CorrectionConfirmationDialog } from '../ui/correction-confirmation-dialog';
import { ManufacturingInstructionsPage as MiPage } from '../ui/manufacturing-instructions-page';
import {
  standardBomLabelOf,
  standardWeightLabel,
  StandardWeightsDialog,
} from '../ui/standard-weights-dialog';
import { SelectOption } from './products-form';
import { RegisterComponent } from './register-component';
import { RegisterUnderlyingComponentsAndMaterials } from './products-form';
import {
  AddComponentToTheMiForm,
  AddMaterialsToMiComponent,
  OpenEditMiForm,
  RemoveTheComponentRow,
  RemoveTheMaterialRow,
  SubmitTheMiFormConfirmingTheCorrectionIfAsked,
} from './mi-form';
import { EnsureProblemDetail } from '../common/problem-detail';
import { asProductComponents, PatchTheMi } from './manufacturing-instruction';
import {
  readTheCatalog,
  RecipeLine,
} from './manufacturing-instruction-records';
import {
  theStandardBomOfMiAsTheSystemAdminReadsIt,
  WhichStandardBom,
} from './standard-boms-of-mi';

/**
 * The System Admin's composition corrections of an MI in use (issue #136, moved from the product to
 * the MI): adding a material or a component — with a standard weight for every standard BOM of the
 * MI, given in the stacked «وزن استاندارد مواد اولیه تازه» dialog — and replacing one, each confirmed
 * (or not) in issue #110's dialog. Driven through the MI's edit form.
 *
 * The dialog names each standard BOM by its registration time (`standardBomLabelOf` — the plan's
 * «… آنالیز استاندارد {registeredAt}»), so a line names its standard BOM as «جاری» or «قبلی» and
 * the label is read off the system when the dialog is filled.
 */

/** One standard weight of the dialog. */
export interface WeightLine {
  componentName: string;
  materialName: string;
  weight: number;
  standardBom: WhichStandardBom;
}

/** The open edit form of `miCode`, drafted with a change but not yet submitted. */
export const DraftTheMiCompositionChange = {
  addingMaterialToComponent: (
    miCode: string,
    componentName: string,
    materialName: string,
  ): Task =>
    Task.where(
      d`#actor adds material "${materialName}" to component "${componentName}" of MI "${miCode}" in its edit form`,
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents([
          { name: componentName, materials: [materialName] },
        ]),
      ),
      OpenEditMiForm(miCode),
      AddMaterialsToMiComponent(MiPage.componentRowNamed(componentName), [
        materialName,
      ]),
    ),

  addingComponent: (miCode: string, component: RecipeLine): Task =>
    Task.where(
      d`#actor adds component "${component.name}" to MI "${miCode}" in its edit form`,
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents([component]),
      ),
      OpenEditMiForm(miCode),
      AddComponentToTheMiForm(component),
    ),

  replacingMaterial: (
    miCode: string,
    componentName: string,
    materialName: string,
    replacementName: string,
  ): Task =>
    Task.where(
      d`#actor sets material "${materialName}" of component "${componentName}" of MI "${miCode}" to "${replacementName}"`,
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents([
          { name: componentName, materials: [replacementName] },
        ]),
      ),
      OpenEditMiForm(miCode),
      SelectOption(
        MiPage.materialNameField(
          MiPage.materialRowNamed(
            MiPage.componentRowNamed(componentName),
            materialName,
          ),
        ),
        replacementName,
      ),
    ),

  replacingComponent: (
    miCode: string,
    componentName: string,
    replacementName: string,
  ): Task =>
    Task.where(
      d`#actor sets component "${componentName}" of MI "${miCode}" to "${replacementName}"`,
      RegisterComponent.viaApiUsing({ name: replacementName }),
      OpenEditMiForm(miCode),
      SelectOption(
        MiPage.componentNameField(MiPage.componentRowNamed(componentName)),
        replacementName,
      ),
    ),

  removingMaterial: (
    miCode: string,
    componentName: string,
    materialName: string,
  ): Task =>
    Task.where(
      d`#actor removes material "${materialName}" of component "${componentName}" of MI "${miCode}"`,
      OpenEditMiForm(miCode),
      RemoveTheMaterialRow(componentName, materialName),
    ),

  removingComponent: (miCode: string, componentName: string): Task =>
    Task.where(
      d`#actor removes component "${componentName}" of MI "${miCode}"`,
      OpenEditMiForm(miCode),
      RemoveTheComponentRow(componentName),
    ),
};

/** The label of `line`'s field, its standard BOM's registration time read as the System Admin. */
const labelOf = async (miCode: string, line: WeightLine): Promise<string> =>
  standardWeightLabel({
    componentName: line.componentName,
    materialName: line.materialName,
    standardBom: standardBomLabelOf(
      (
        await theStandardBomOfMiAsTheSystemAdminReadsIt(
          miCode,
          line.standardBom,
        )
      ).registeredAt,
    ),
  });

/** Fills the stacked dialog with `lines` and continues. */
const GiveTheStandardWeights = (miCode: string, lines: WeightLine[]): Task =>
  Task.where(
    '#actor gives the standard weights of the added materials',
    WaitUntil(StandardWeightsDialog.dialog(), isVisible()),
    Interaction.where('#actor enters each standard weight', async (actor) => {
      for (const line of lines) {
        await Enter.theValue(String(line.weight))
          .into(StandardWeightsDialog.weightField(await labelOf(miCode, line)))
          .performAs(actor);
      }
    }),
    Click.on(StandardWeightsDialog.continueButton()),
  );

const SubmitWithTheStandardWeights = (
  miCode: string,
  lines: WeightLine[],
): Task =>
  Task.where(
    '#actor submits the MI edit',
    Click.on(MiPage.submitButton()),
    ...(lines.length === 0 ? [] : [GiveTheStandardWeights(miCode, lines)]),
  );

export const CorrectMiComposition = {
  /** «… و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند». */
  confirming: (miCode: string, draft: Task, lines: WeightLine[] = []): Task =>
    Task.where(
      d`#actor corrects the composition of MI "${miCode}", confirming it`,
      draft,
      SubmitWithTheStandardWeights(miCode, lines),
      ConfirmTheCorrection(),
      WaitUntil(MiPage.submitButton(), isGone()),
    ),

  /** «… اما اعمال آن در اطلاعات و سوابق مرتبط را تایید نمی کند». */
  withoutConfirming: (
    miCode: string,
    draft: Task,
    lines: WeightLine[] = [],
  ): Task =>
    Task.where(
      d`#actor changes the composition of MI "${miCode}" without confirming it`,
      draft,
      SubmitWithTheStandardWeights(miCode, lines),
      DeclineTheCorrection(),
    ),
};

let lastWeightsAttempt:
  { componentName: string; materialName: string } | undefined;

export const forgetTheLastMiWeightsAttempt = (): void => {
  lastWeightsAttempt = undefined;
};

/** Polls until the dialog shows an error, gives way to the confirmation, or closes. */
const WaitForTheStandardWeightsToBeAnswered = (): Interaction =>
  Interaction.where(
    '#actor waits for the standard weights to be answered',
    async (actor) => {
      const deadline = Date.now() + 5_000;
      do {
        if (
          await (
            await actor.answer(StandardWeightsDialog.anyError())
          ).isVisible()
        ) {
          return;
        }
        if (
          await (
            await actor.answer(CorrectionConfirmationDialog.dialog())
          ).isPresent()
        ) {
          return;
        }
        if (
          !(await (
            await actor.answer(StandardWeightsDialog.dialog())
          ).isPresent())
        ) {
          return;
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw new Error(
        'The standard weights dialog was not answered within 5 s: it is still open and shows no field error.',
      );
    },
  );

/** «… تلاش می کند مواد اولیه «…» را فقط با وزن استاندارد «…» برای آنالیز استاندارد جاری … اضافه کند». */
export const AttemptToAddMaterialWithSomeStandardWeights = (
  miCode: string,
  componentName: string,
  materialName: string,
  lines: WeightLine[],
): Task => {
  lastWeightsAttempt = { componentName, materialName };
  return Task.where(
    d`#actor tries to add "${materialName}" to "${componentName}" of MI "${miCode}" with only some standard weights`,
    DraftTheMiCompositionChange.addingMaterialToComponent(
      miCode,
      componentName,
      materialName,
    ),
    SubmitWithTheStandardWeights(miCode, lines),
    WaitForTheStandardWeightsToBeAnswered(),
  );
};

/**
 * A refused composition change: drafted, submitted, answered — the dialog left open. Refused by
 * issue #94's rule for anyone but the System Admin; the System Admin's own attempt (issue #147's
 * last component or last material) is a correction, so its confirmation is given if asked and the
 * form's refusal judged after it.
 */
export const AttemptTheMiCompositionChange = (draft: Task): Task =>
  Task.where(
    '#actor tries to change the composition of the MI',
    draft,
    SubmitTheMiFormConfirmingTheCorrectionIfAsked(),
  );

/** «پیغام خطای وزن استاندارد برای آنالیز استاندارد قبلی روش تولید «…» نشان داده شود». */
export const EnsureTheStandardWeightErrorIsShownFor = (
  miCode: string,
  standardBom: WhichStandardBom,
): Task => {
  if (!lastWeightsAttempt) {
    throw new Error(
      'No standard weights were attempted in this scenario — expected a preceding «… تلاش می کند ' +
        'مواد اولیه … را فقط با وزن استاندارد … اضافه کند».',
    );
  }
  const attempted = lastWeightsAttempt;
  return Task.where(
    d`#actor ensures the standard weight error for the ${standardBom} standard BOM of MI "${miCode}" is shown`,
    Interaction.where(
      '#actor reads the error of the missing standard weight',
      async (actor) => {
        const label = await labelOf(miCode, {
          ...attempted,
          weight: 0,
          standardBom,
        });
        await WaitUntil(
          StandardWeightsDialog.weightError(label),
          isVisible(),
        ).performAs(actor);
        await Ensure.that(
          Text.of(StandardWeightsDialog.weightError(label)).trim(),
          equals('وزن استاندارد را وارد کنید.'),
        ).performAs(actor);
      },
    ),
  );
};

/**
 * «یاشار تلاش می کند در یک اصلاح مواد اولیه «…» را در جز «…» روش تولید «…» هم با «…» و هم با «…»
 * جایگزین کند» (issue #146) — two entries of one component both replacing the same material, in one
 * confirmed correction. The form can't say it (each row carries only the id it opened with), so it
 * is the request a client would send: `PATCH manufacturing-instructions/:id` with
 * `applyToRelatedRecords: true`, every other line kept as it is. No standard weights: a replacement
 * adds no line, and the System Admin's confirmed edit resolves the composition before the in-use
 * check and the weights check, so the 400 `mi-composition-entry-claimed-twice` is what answers.
 */
export const AttemptToReplaceAMaterialTwiceInOneCorrection = (
  miCode: string,
  componentName: string,
  materialName: string,
  replacementNames: string[],
): Task =>
  Task.where(
    d`#actor attempts to replace "${materialName}" of "${componentName}" of MI "${miCode}" with each of ${replacementNames} in one correction (via API)`,
    Interaction.where(
      d`#actor sends MI "${miCode}" with ${replacementNames} each replacing "${materialName}"`,
      async (actor) => {
        const catalog = await readTheCatalog(actor);
        await PatchTheMi(miCode, (mi) => {
          const component = mi.components.find(
            (candidate) => candidate.name === componentName,
          );
          if (
            !component?.materials.some(
              (material) => material.name === materialName,
            )
          ) {
            throw new Error(
              `Component "${componentName}" of MI "${miCode}" holds no "${materialName}".`,
            );
          }
          return {
            applyToRelatedRecords: true,
            components: mi.components.map((line) => ({
              componentId: line.componentId,
              materials: line.materials.flatMap((material) =>
                line.name === componentName && material.name === materialName
                  ? replacementNames.map((replacement) => ({
                      materialId: catalog.materialId(replacement),
                      replacesMaterialId: material.materialId,
                    }))
                  : [{ materialId: material.materialId }],
              ),
            })),
          };
        }).performAs(actor);
      },
    ),
  );

/** «پیغام خطای جایگزینی دوباره یک مواد اولیه نشان داده شود» — after the request above. */
export const EnsureToldALineWasReplacedTwice = (): Task =>
  EnsureProblemDetail(400, 'mi-composition-entry-claimed-twice');
