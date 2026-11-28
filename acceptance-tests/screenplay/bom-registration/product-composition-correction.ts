import {
  Actor,
  AnswersQuestions,
  d,
  Interaction,
  Question,
  Task,
  UsesAbilities,
} from '@serenity-js/core';
import { contain, Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, Send } from '@serenity-js/rest';
import { Click, Enter, isVisible, Text } from '@serenity-js/web';
import { POLLING_INTERVAL_MS, WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { taskDependingOn } from '../common/task-depending-on';
import { realNameFor } from '../common/personas';
import { withLatinDigits } from '../common/persian-digits';
import {
  ConfirmTheCorrection,
  DeclineTheCorrection,
} from '../common/correction-confirmation';
import { CorrectionConfirmationDialog } from '../ui/correction-confirmation-dialog';
import { ProductsPage } from '../ui/products-page';
import {
  standardWeightLabel,
  StandardWeightsDialog,
} from '../ui/standard-weights-dialog';
import {
  AddComponentWithMaterials,
  AddMaterialsToComponent,
  OpenEditProductForm,
  RegisterUnderlyingComponentsAndMaterials,
  RegisterUnderlyingMaterials,
  SelectOption,
  WaitForTheProductFormToBeAnswered,
} from './products-form';
import { RegisterComponent } from './register-component';
import {
  freshMaterialInComponent,
  freshProductDetails,
  NewComponentInProduct,
} from './product-details';
import { RegisterProductAndRememberIt } from './register-product';
import { RegisterStandardBomAndRememberIt } from './register-standard-bom';
import { RegisterStandardBomWithMiCodeUnlessRegistered } from './register-standard-bom';
import { theStandardBomRegisteredWithMiCode } from './standard-bom-details';
import { RegisterBomAndRememberIt } from './register-bom';
import { freshWeightInGrams } from './bom-details';
import { RegisterStandardBomWithStandardWeight } from './standard-bom-correction';
import { theAuditEntryIdsNotedBeforeTheCorrection } from './standard-bom-correction-effects';
import { ProductSummary } from './view-product-list';
import { StandardBomSummary } from './view-standard-bom-list';
import {
  AuditLogEntry,
  TheAuditLogItems,
  ViewAuditLog,
} from '../audit-logging/view-audit-log';
import { AuditChangeRow } from '../audit-logging/audit-log-details';

/**
 * Issue #136: the System Admin adds components or materials to, and replaces a component or a
 * material of, a product its standard BOMs use — carried into every standard BOM (an added material
 * with the standard weight he gives it per standard BOM) and every daily BOM (an added line
 * unmeasured, `weight: null`; a replaced one keeping its weights). Removing stays refused, for him
 * too.
 *
 * **UI** for his actions and attempts: the product edit dialog on `/products` (rows found by their
 * picker's value, as issue #94's), «ثبت», then — when materials were added — the standard weights
 * dialog (`ui/standard-weights-dialog.ts`), then the correction confirmation
 * (`common/correction-confirmation.ts`). **API** for every precondition and fact, as the System
 * Admin (`common/observer.ts#performAsTheSystemAdmin`) — his browser is what the attempts judge.
 */

/** One standard weight the System Admin gives an added material on one standard BOM. */
export interface AddedMaterialWeight {
  miCode: string;
  weight: number;
}

// ---------------------------------------------------------------------------------------------
// Drafting the change in the open edit dialog (nothing submitted)

/** The edit dialog of `productName`, with what a change brings in registered first
 * (`products-form.ts#RegisterUnderlyingComponentsAndMaterials` says why first). */
export const DraftTheCompositionChange = {
  /** A material row added to component `componentName`, set to `materialName`. */
  addingMaterialToComponent: (
    productName: string,
    componentName: string,
    materialName: string,
  ): Task => {
    const material = freshMaterialInComponent({ name: materialName });
    return Task.where(
      d`#actor adds material "${materialName}" to component "${componentName}" of product "${productName}" in its edit form`,
      RegisterUnderlyingMaterials([material]),
      OpenEditProductForm(productName),
      AddMaterialsToComponent(ProductsPage.componentRowNamed(componentName), [
        material,
      ]),
    );
  },

  /** A component row added last, set to `component.name`, with its materials. */
  addingComponent: (
    productName: string,
    component: NewComponentInProduct,
  ): Task =>
    Task.where(
      d`#actor adds component "${component.name}" to product "${productName}" in its edit form`,
      RegisterUnderlyingComponentsAndMaterials([component]),
      OpenEditProductForm(productName),
      AddComponentWithMaterials(component),
    ),

  /** The material row `materialName` of component `componentName` set to `replacementName`. */
  replacingMaterial: (
    productName: string,
    componentName: string,
    materialName: string,
    replacementName: string,
  ): Task =>
    Task.where(
      d`#actor sets material "${materialName}" of component "${componentName}" of product "${productName}" to "${replacementName}" in its edit form`,
      RegisterUnderlyingMaterials([
        freshMaterialInComponent({ name: replacementName }),
      ]),
      OpenEditProductForm(productName),
      SelectOption(
        ProductsPage.materialNameField(
          ProductsPage.materialRowNamed(
            ProductsPage.componentRowNamed(componentName),
            materialName,
          ),
        ),
        replacementName,
      ),
    ),

  /** The component row `componentName` set to `replacementName`, its materials kept. */
  replacingComponent: (
    productName: string,
    componentName: string,
    replacementName: string,
  ): Task =>
    Task.where(
      d`#actor sets component "${componentName}" of product "${productName}" to "${replacementName}" in its edit form`,
      RegisterComponent.viaApiUsing({ name: replacementName }),
      OpenEditProductForm(productName),
      SelectOption(
        ProductsPage.componentNameField(
          ProductsPage.componentRowNamed(componentName),
        ),
        replacementName,
      ),
    ),

  /** The material row `materialName` of component `componentName` removed («حذف مواد اولیه»). */
  removingMaterial: (
    productName: string,
    componentName: string,
    materialName: string,
  ): Task =>
    Task.where(
      d`#actor removes material "${materialName}" from component "${componentName}" of product "${productName}" in its edit form`,
      OpenEditProductForm(productName),
      Click.on(
        ProductsPage.removeMaterialButton(
          ProductsPage.materialRowNamed(
            ProductsPage.componentRowNamed(componentName),
            materialName,
          ),
        ),
      ),
    ),

  /** The component row `componentName` removed («حذف جز»). */
  removingComponent: (productName: string, componentName: string): Task =>
    Task.where(
      d`#actor removes component "${componentName}" from product "${productName}" in its edit form`,
      OpenEditProductForm(productName),
      Click.on(
        ProductsPage.removeComponentButton(
          ProductsPage.componentRowNamed(componentName),
        ),
      ),
    ),
};

// ---------------------------------------------------------------------------------------------
// The standard weights dialog

export interface WeightLine extends AddedMaterialWeight {
  componentName: string;
  materialName: string;
}

const weightLinesFor = (
  componentName: string,
  materialName: string,
  weights: AddedMaterialWeight[],
): WeightLine[] =>
  weights.map((weight) => ({ ...weight, componentName, materialName }));

/** The weights dialog is up; each given weight typed into its field; «ادامه». */
const GiveTheStandardWeights = (lines: WeightLine[]): Task =>
  Task.where(
    '#actor gives the standard weights of the added materials',
    WaitUntil(StandardWeightsDialog.dialog(), isVisible()),
    ...lines.map((line) =>
      Enter.theValue(String(line.weight)).into(
        StandardWeightsDialog.weightField(standardWeightLabel(line)),
      ),
    ),
    Click.on(StandardWeightsDialog.continueButton()),
  );

/**
 * «ادامه» has been answered: a field shows its error (the dialog stays), or the dialog has gone, or
 * the confirmation is already up. Throws after 5 s of silence, like the forms' own waits.
 */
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
        'The standard weights dialog was not answered within 5 s: it is still open and shows no ' +
          'field error.',
      );
    },
  );

/** The material added by the last weights attempt — what «پیغام خطای وزن استاندارد برای …» names
 * a standard BOM of. */
let lastWeightsAttempt:
  { componentName: string; materialName: string } | undefined;

/** Cleared before every scenario. */
export const forgetTheLastStandardWeightsAttempt = (): void => {
  lastWeightsAttempt = undefined;
};

// ---------------------------------------------------------------------------------------------
// The correction, confirmed or not

/** «ثبت» of the edit dialog, then the weights (when materials were added). */
const SubmitWithTheStandardWeights = (lines: WeightLine[]): Task =>
  Task.where(
    '#actor submits the product edit',
    Click.on(ProductsPage.submitButton()),
    ...(lines.length === 0 ? [] : [GiveTheStandardWeights(lines)]),
  );

export const CorrectProductComposition = {
  /**
   * «… و اعمال آن در اطلاعات و سوابق مرتبط را تایید می کند» — the drafted change submitted, the
   * weights given, the confirmation confirmed, and the edit dialog closed: the correction saved.
   */
  confirming: (draft: Task, lines: WeightLine[] = []): Task =>
    Task.where(
      '#actor corrects the composition of the product, confirming it',
      draft,
      SubmitWithTheStandardWeights(lines),
      ConfirmTheCorrection(),
      WaitUntil(ProductsPage.nameField(), isGone()),
    ),

  /** «… اما اعمال آن … را تایید نمی کند» — the same, with the confirmation declined. */
  withoutConfirming: (draft: Task, lines: WeightLine[] = []): Task =>
    Task.where(
      '#actor changes the composition of the product without confirming it',
      draft,
      SubmitWithTheStandardWeights(lines),
      DeclineTheCorrection(),
    ),
};

/** The weight lines of a material added to a component. */
export const weightsOfAddedMaterial = weightLinesFor;

/**
 * «… تلاش می کند مواد اولیه … را فقط با وزن استاندارد … برای آنالیز استاندارد … اضافه کند» — the
 * weights dialog given only some of the weights it asks for, «ادامه», and its answer awaited.
 */
export const AttemptToAddMaterialWithSomeStandardWeights = (
  productName: string,
  componentName: string,
  materialName: string,
  weights: AddedMaterialWeight[],
): Task => {
  lastWeightsAttempt = { componentName, materialName };
  return Task.where(
    d`#actor tries to add material "${materialName}" to component "${componentName}" of product "${productName}" with only some standard weights`,
    DraftTheCompositionChange.addingMaterialToComponent(
      productName,
      componentName,
      materialName,
    ),
    SubmitWithTheStandardWeights(
      weightLinesFor(componentName, materialName, weights),
    ),
    WaitForTheStandardWeightsToBeAnswered(),
  );
};

/** An attempt the site refuses outright (a removal): submitted, and the dialog's answer awaited. */
export const AttemptTheCompositionChange = (draft: Task): Task =>
  Task.where(
    '#actor tries to change the composition of the product',
    draft,
    Click.on(ProductsPage.submitButton()),
    WaitForTheProductFormToBeAnswered(),
  );

/** «پیغام خطای وزن استاندارد برای آنالیز استاندارد «…» نشان داده شود» */
export const EnsureTheStandardWeightErrorIsShownFor = (
  miCode: string,
): Task => {
  if (!lastWeightsAttempt) {
    throw new Error(
      'No standard weights were attempted in this scenario — expected a preceding «… تلاش می کند ' +
        'مواد اولیه … را فقط با وزن استاندارد … اضافه کند».',
    );
  }
  const label = standardWeightLabel({ ...lastWeightsAttempt, miCode });
  return Task.where(
    d`#actor ensures the standard weight error for standard BOM "${miCode}" is shown`,
    WaitUntil(StandardWeightsDialog.weightError(label), isVisible()),
    Ensure.that(
      Text.of(StandardWeightsDialog.weightError(label)).trim(),
      equals('وزن استاندارد را وارد کنید.'),
    ),
  );
};

// ---------------------------------------------------------------------------------------------
// Reads

/** A Question's actor is typed narrower than an Interaction's; every reader here is an `Actor`. */
type Reader = UsesAbilities & AnswersQuestions;

const read = async <T>(reader: Reader, resource: string): Promise<T> => {
  const actor = reader as Actor;
  await Send.a(GetRequest.to(resource)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(actor);
  return actor.answer(LastResponse.body<T>());
};

const theOne = <T>(matches: T[], what: string): T => {
  if (matches.length !== 1) {
    throw new Error(`Expected exactly one ${what}, found ${matches.length}.`);
  }
  return matches[0];
};

const theProductNamed = async (
  actor: Reader,
  name: string,
): Promise<ProductSummary> =>
  theOne(
    (await read<ProductSummary[]>(actor, 'products')).filter(
      (product) => product.name === name,
    ),
    `product named "${name}"`,
  );

const theStandardBomWithMiCode = async (
  actor: Reader,
  miCode: string,
): Promise<StandardBomSummary> =>
  theOne(
    (await read<StandardBomSummary[]>(actor, 'standard-boms')).filter(
      (standardBom) =>
        withLatinDigits(standardBom.miCode) === withLatinDigits(miCode),
    ),
    `standard BOM with MI code "${miCode}"`,
  );

/** `GET boms/:id`, an unmeasured line's `weight` being `null` (issue #136). */
interface DailyBomDetail {
  id: string;
  orderNumber: string;
  standardBomId: string;
  components: Array<{
    id: string;
    name: string;
    materials: Array<{ id: string; name: string; weight: number | null }>;
  }>;
}

const theDailyBomWithOrderNumber = async (
  actor: Reader,
  orderNumber: string,
): Promise<DailyBomDetail> => {
  const { id } = theOne(
    (
      await read<Array<{ id: string; orderNumber: string }>>(actor, 'boms')
    ).filter((bom) => bom.orderNumber === orderNumber),
    `daily BOM with order number "${orderNumber}"`,
  );
  return read<DailyBomDetail>(actor, `boms/${id}`);
};

const theLineOf = <M extends { name: string }>(
  composition: Array<{ name: string; materials: M[] }>,
  componentName: string,
  materialName: string,
  where: string,
): M => {
  const line = composition
    .find((component) => component.name === componentName)
    ?.materials.find((material) => material.name === materialName);
  if (!line) {
    throw new Error(
      `${where} has no material "${materialName}" in component "${componentName}".`,
    );
  }
  return line;
};

// ---------------------------------------------------------------------------------------------
// Preconditions

/** «اینکه محصول «…» با جز «…» از مواد اولیه «…» و «…» و جز «…» از مواد اولیه «…» …» */
export const RegisterProductOfComponents = (
  productName: string,
  components: Array<{ name: string; materials: string[] }>,
): Task =>
  Task.where(
    d`#actor registers product "${productName}" of ${components.length} components`,
    RegisterProductAndRememberIt(
      freshProductDetails({
        name: productName,
        components: components.map((component) => ({
          name: component.name,
          materials: component.materials.map((name) =>
            freshMaterialInComponent({ name }),
          ),
        })),
      }),
    ),
    Ensure.that(LastResponse.status(), equals(201)),
  );

/**
 * «و وزن استاندارد مواد اولیه «…» جز «…» آنالیز استاندارد «…» برابر «…» باشد» as a precondition —
 * the standard BOM registered for the scenario's product holding that line (the Gherkin names the
 * product only in the step before), with that standard weight; for a fresh product of that one line
 * when none holds it (issue #126's precondition).
 */
export const RegisterStandardBomWeighing = (
  miCode: string,
  line: { componentName: string; materialName: string; weight: number },
): Task =>
  taskDependingOn(
    `#actor registers standard BOM "${miCode}" weighing "${line.materialName}" of "${line.componentName}" at ${line.weight}`,
    Question.about(
      d`the product holding "${line.materialName}" in "${line.componentName}"`,
      async (actor) =>
        (await read<ProductSummary[]>(actor, 'products')).filter((product) =>
          product.components.some(
            (component) =>
              component.name === line.componentName &&
              component.materials.some(
                (material) => material.name === line.materialName,
              ),
          ),
        ),
    ),
    (products) => {
      if (products.length === 0) {
        return [RegisterStandardBomWithStandardWeight(miCode, line)];
      }
      const product = theOne(
        products,
        `product holding "${line.materialName}" in "${line.componentName}"`,
      );
      return [
        RegisterStandardBomAndRememberIt(product, { miCode }, (composition) =>
          composition.map((component) => ({
            ...component,
            materials: component.materials.map((material) =>
              component.componentName === line.componentName &&
              material.materialName === line.materialName
                ? { ...material, weightInGrams: line.weight }
                : material,
            ),
          })),
        ),
        Ensure.that(LastResponse.status(), equals(201)),
      ];
    },
  );

/** «آنالیز روزانه «…» بر اساس آنالیز استاندارد «…» با وزن مواد اولیه «…» جز «…» برابر «…» ثبت شده
 * باشد» — that line measured at that weight, every other a fresh weight. */
export const RegisterDailyBomWeighing = (
  orderNumber: string,
  miCode: string,
  line: { componentName: string; materialName: string; weight: number },
): Task =>
  Task.where(
    d`#actor registers daily BOM "${orderNumber}" on standard BOM "${miCode}" weighing "${line.materialName}" of "${line.componentName}" at ${line.weight}`,
    RegisterStandardBomWithMiCodeUnlessRegistered(miCode),
    taskDependingOn(
      `#actor registers daily BOM "${orderNumber}"`,
      Question.about(`standard BOM "${miCode}"`, () =>
        theStandardBomRegisteredWithMiCode(miCode),
      ),
      (standardBom) => [
        RegisterBomAndRememberIt(
          standardBom,
          { orderNumber },
          (componentName, materialName) =>
            componentName === line.componentName &&
            materialName === line.materialName
              ? line.weight
              : freshWeightInGrams(),
        ),
        Ensure.that(LastResponse.status(), equals(201)),
      ],
    ),
  );

// ---------------------------------------------------------------------------------------------
// What a correction is measured against

/** Every daily BOM as `GET boms/:id` read it just before the change, by order number. */
let dailyBomsBeforeTheChange = new Map<string, unknown>();

/** Cleared before every scenario. */
export const forgetTheNotedDailyBomDetails = (): void => {
  dailyBomsBeforeTheChange = new Map();
};

/** Notes every daily BOM, for «آنالیز روزانه «…» ویرایش نشده باشد». */
export const NoteEveryDailyBom = (): Interaction =>
  Interaction.where('#actor notes every daily BOM', async (actor) => {
    const noted = new Map<string, unknown>();
    for (const { id, orderNumber } of await read<
      Array<{ id: string; orderNumber: string }>
    >(actor, 'boms')) {
      noted.set(orderNumber, await read<unknown>(actor, `boms/${id}`));
    }
    dailyBomsBeforeTheChange = noted;
  });

/** «آنالیز روزانه «…» ویرایش نشده باشد» — `GET boms/:id` exactly as noted before the change. */
export const EnsureDailyBomIsUnchanged = (orderNumber: string): Task =>
  Task.where(
    d`#actor ensures daily BOM "${orderNumber}" is unchanged`,
    Ensure.that(
      Question.about(d`daily BOM "${orderNumber}"`, async (actor) =>
        theDailyBomWithOrderNumber(actor, orderNumber),
      ),
      equals(
        Question.about(d`daily BOM "${orderNumber}" as noted`, () => {
          const noted = dailyBomsBeforeTheChange.get(orderNumber);
          if (noted === undefined) {
            throw new Error(
              `Daily BOM "${orderNumber}" was not noted before the change this step judges.`,
            );
          }
          return noted as DailyBomDetail;
        }),
      ),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Facts

/** «جز «…» محصول «…» از مواد اولیه «…» (و «…») باشد» — exactly those materials, in any order. */
export const EnsureComponentOfProductIsMadeOf = (
  productName: string,
  componentName: string,
  materialNames: string[],
): Task =>
  Task.where(
    d`#actor ensures component "${componentName}" of product "${productName}" is made of ${materialNames}`,
    Ensure.that(
      Question.about(
        d`the materials of component "${componentName}" of product "${productName}"`,
        async (actor) => {
          const component = (
            await theProductNamed(actor, productName)
          ).components.find((candidate) => candidate.name === componentName);
          if (!component) {
            throw new Error(
              `Product "${productName}" has no component "${componentName}".`,
            );
          }
          return component.materials.map((material) => material.name).sort();
        },
      ),
      equals([...materialNames].sort()),
    ),
  );

/** «وزن استاندارد مواد اولیه «…» جز «…» آنالیز استاندارد «…» برابر «…» باشد» as an outcome. */
export const EnsureStandardWeightIs = (
  miCode: string,
  componentName: string,
  materialName: string,
  weight: number,
): Task =>
  Task.where(
    d`#actor ensures the standard weight of "${materialName}" of "${componentName}" on standard BOM "${miCode}" is ${weight}`,
    Ensure.that(
      Question.about(
        d`the standard weight of "${materialName}" of "${componentName}" on standard BOM "${miCode}"`,
        async (actor) =>
          Number(
            theLineOf(
              (await theStandardBomWithMiCode(actor, miCode)).components,
              componentName,
              materialName,
              `Standard BOM "${miCode}"`,
            ).weight,
          ),
      ),
      equals(weight),
    ),
  );

const TheMeasuredWeightOf = (
  orderNumber: string,
  componentName: string,
  materialName: string,
) =>
  Question.about(
    d`the weight of "${materialName}" of "${componentName}" on daily BOM "${orderNumber}"`,
    async (actor) => {
      const weight = theLineOf(
        (await theDailyBomWithOrderNumber(actor, orderNumber)).components,
        componentName,
        materialName,
        `Daily BOM "${orderNumber}"`,
      ).weight;
      return weight === null ? null : Number(weight);
    },
  );

/** «وزن مواد اولیه «…» جز «…» آنالیز روزانه «…» (همچنان / برابر) «…» باشد» */
export const EnsureDailyBomWeightIs = (
  orderNumber: string,
  componentName: string,
  materialName: string,
  weight: number,
): Task =>
  Task.where(
    d`#actor ensures the weight of "${materialName}" of "${componentName}" on daily BOM "${orderNumber}" is ${weight}`,
    Ensure.that(
      TheMeasuredWeightOf(orderNumber, componentName, materialName),
      equals<number | null>(weight),
    ),
  );

/** «مواد اولیه «…» جز «…» آنالیز روزانه «…» بدون وزن اندازه گیری شده باشد» — the line is there,
 * with `weight: null`. */
export const EnsureDailyBomLineIsUnmeasured = (
  orderNumber: string,
  componentName: string,
  materialName: string,
): Task =>
  Task.where(
    d`#actor ensures "${materialName}" of "${componentName}" on daily BOM "${orderNumber}" has no measured weight`,
    Ensure.that(
      TheMeasuredWeightOf(orderNumber, componentName, materialName),
      equals<number | null>(null),
    ),
  );

// ---------------------------------------------------------------------------------------------
// The audit log

const AUDIT_PAGE_SIZE = 100;
/** Projection is fire-and-forget, so an absent entry is watched for a moment. */
const AUDIT_SETTLE_MILLISECONDS = 1_500;

const theEntriesOfRecord = async (
  actor: Actor,
  recordId: string,
): Promise<AuditLogEntry[]> => {
  await ViewAuditLog.viaApiUsing({
    recordId,
    page: 1,
    pageSize: AUDIT_PAGE_SIZE,
  }).performAs(actor);
  return actor.answer(TheAuditLogItems());
};

const changesOf = async (
  actor: Actor,
  entryId: string,
): Promise<AuditChangeRow[]> =>
  (
    await read<{ changes: AuditChangeRow[] }>(
      actor,
      `audit-log/${entryId}/changes`,
    )
  ).changes;

/** The product's own new `Edited` entry — one not noted before the correction, polled for. */
const TheCompositionCorrectionEntryOf = (productName: string) =>
  Question.about(
    d`the audit entry of the composition correction of product "${productName}"`,
    async (actor) => {
      const product = await theProductNamed(actor, productName);
      const known = theAuditEntryIdsNotedBeforeTheCorrection();
      const deadline = Date.now() + 5_000;
      do {
        const entry = (
          await theEntriesOfRecord(actor as Actor, product.id)
        ).find(
          (candidate) =>
            candidate.action === 'Edited' && !known.includes(candidate.id),
        );
        if (entry) {
          return {
            actorName: entry.actorName,
            changes: await changesOf(actor as Actor, entry.id),
          };
        }
        await new Promise((resolve) =>
          setTimeout(resolve, POLLING_INTERVAL_MS),
        );
      } while (Date.now() < deadline);
      throw new Error(
        `No new "Edited" audit entry for product "${productName}" within 5 s.`,
      );
    },
  );

/** «رویداد ویرایش محصول «…» توسط {persona} با ترکیب قبلی «…» و ترکیب جدید «…» ثبت شده باشد» —
 * the entry by that persona, with that `component` line. */
export const EnsureTheCompositionCorrectionWasLogged = (
  productName: string,
  personaName: string,
  composition: { previous: string; current: string },
): Task =>
  taskDependingOn(
    `#actor ensures the composition correction of product "${productName}" by ${personaName} was logged`,
    TheCompositionCorrectionEntryOf(productName),
    (entry) => [
      Ensure.that(entry.actorName, equals(realNameFor(personaName))),
      Ensure.that(
        entry.changes.map(({ field, previousValue, newValue }) => ({
          field,
          previousValue,
          newValue,
        })),
        contain<AuditChangeRow>({
          field: 'component',
          previousValue: composition.previous,
          newValue: composition.current,
        }),
      ),
    ],
  );

/** «هیچ رویداد ویرایشی برای آنالیز استاندارد «…» و آنالیز روزانه «…» ثبت نشده باشد» — watched for
 * a moment: no `Edited` entry on either that was not there before the correction. */
export const EnsureNoEditWasLoggedFor = (
  miCode: string,
  orderNumber: string,
): Task =>
  Task.where(
    d`#actor ensures no edit of standard BOM "${miCode}" or daily BOM "${orderNumber}" was logged`,
    Ensure.that(
      Question.about(
        d`the new edit entries of standard BOM "${miCode}" and daily BOM "${orderNumber}"`,
        async (actor) => {
          const recordIds = [
            (await theStandardBomWithMiCode(actor, miCode)).id,
            (await theDailyBomWithOrderNumber(actor, orderNumber)).id,
          ];
          const known = theAuditEntryIdsNotedBeforeTheCorrection();
          const deadline = Date.now() + AUDIT_SETTLE_MILLISECONDS;
          let edits: string[] = [];
          do {
            edits = [];
            for (const recordId of recordIds) {
              edits.push(
                ...(await theEntriesOfRecord(actor as Actor, recordId))
                  .filter(
                    (entry) =>
                      entry.action === 'Edited' && !known.includes(entry.id),
                  )
                  .map((entry) => `${entry.recordType} ${entry.id}`),
              );
            }
            await new Promise((resolve) =>
              setTimeout(resolve, POLLING_INTERVAL_MS),
            );
          } while (edits.length === 0 && Date.now() < deadline);
          return edits;
        },
      ),
      equals<string[]>([]),
    ),
  );
