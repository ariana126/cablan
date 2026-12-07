import {
  Actor,
  Check,
  d,
  Interaction,
  Question,
  QuestionAdapter,
  Task,
} from '@serenity-js/core';
import { WaitUntil } from '../common/polling';
import { readAsTheSystemAdmin } from '../common/observer';
import { Ensure, equals, isGreaterThan } from '@serenity-js/assertions';
import { LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { Click, Enter, isVisible } from '@serenity-js/web';
import { StandardBomsPage } from '../ui/standard-boms-page';
import {
  FillInTheStandardWeightsOfTheMi,
  OpenNewStandardBomForm,
  SearchAndSelectMi,
  SelectOption,
  WaitForTheStandardBomFormToBeAnswered,
} from './standard-bom-form';
import {
  NewComponentInStandardBom,
  NewStandardBomDetails,
  freshStandardBomDetailsFor,
  freshWeightInGrams,
  rememberAttempt,
  rememberRegisteredStandardBom,
} from './standard-bom-details';
import {
  NewComponentInProduct,
  freshMaterialInComponent,
  freshProductDetails,
  theLastRegisteredProduct,
  theProductRegisteredWithName,
} from './product-details';
import {
  RegisterProductAndRememberIt,
  RegisterProductUnlessRegistered,
} from './register-product';
import { taskDependingOn } from '../common/task-depending-on';
import { SequentiallyDependentTask } from '../common/sequentially-dependent-task';
import {
  asRecipe,
  Catalog,
  findTheMiWithCode,
  isDeclaredWithoutStandardBom,
  liftTheNoStandardBomDeclaration,
  ManufacturingInstructionReadModel,
  readTheCatalog,
  readTheManufacturingInstructions,
  readTheMiWithCode,
  RecipeLine,
  rememberTheMi,
  sameMiCode,
  theIntendedRecipeOf,
} from './manufacturing-instruction-records';
import { asProductComponents, ensureTheMi } from './manufacturing-instruction';
import { RegisterUnderlyingComponentsAndMaterials } from './products-form';
import { StandardBomSummary } from './view-standard-bom-list';
import { theStandardBomWithMiCodeIn } from './standard-boms-of-mi';

/**
 * Registering a standard BOM — since MIs (plan `2026-12-07-manufacturing-information.md`), always
 * under an MI: `POST standard-boms` `{ manufacturingInstructionId, active, description?, weights:
 * [{ componentId, materialId, weight }] }`, a weight for every line of the MI. Every older fixture
 * that said «a standard BOM with MI code X for product P» funnels through `ensureTheMi` here: the MI
 * is registered unless it is (made of the composition the step gave the product), then the
 * standard BOM for it.
 */

/** `POST standard-boms` — the MI's every line with its standard weight. */
export const registerRequestBody = (details: NewStandardBomDetails) => ({
  manufacturingInstructionId: details.manufacturingInstructionId,
  active: details.active,
  ...(details.description !== undefined
    ? { description: details.description }
    : {}),
  weights: details.components.flatMap((component) =>
    component.materials.map((material) => ({
      componentId: component.componentId,
      materialId: material.materialId,
      weight: material.weightInGrams,
    })),
  ),
});

/** An MI's composition with a fresh standard weight per material. */
const compositionOfTheMi = (
  mi: ManufacturingInstructionReadModel,
): NewComponentInStandardBom[] =>
  mi.components.map((component) => ({
    componentId: component.componentId,
    componentName: component.name,
    materials: component.materials.map((material) => ({
      materialId: material.materialId,
      materialName: material.name,
      weightInGrams: freshWeightInGrams(),
    })),
  }));

/** A recipe as standard BOM lines with fresh weights, each name resolved to its catalog id. */
const compositionOfTheRecipe = (
  recipe: RecipeLine[],
  catalog: Catalog,
): NewComponentInStandardBom[] =>
  recipe.map((component) => ({
    componentId: catalog.componentId(component.name),
    componentName: component.name,
    materials: component.materials.map((name) => ({
      materialId: catalog.materialId(name),
      materialName: name,
      weightInGrams: freshWeightInGrams(),
    })),
  }));

/** The selection's weight for each line where it has one, a fresh one elsewhere. */
const weighedLike = (
  composition: NewComponentInStandardBom[],
  selection: NewComponentInStandardBom[],
): NewComponentInStandardBom[] =>
  composition.map((component) => ({
    ...component,
    materials: component.materials.map((material) => ({
      ...material,
      weightInGrams:
        selection
          .find((c) => c.componentName === component.componentName)
          ?.materials.find((m) => m.materialName === material.materialName)
          ?.weightInGrams ?? material.weightInGrams,
    })),
  }));

const recipeOfTheSelection = (
  selection: NewComponentInStandardBom[],
): RecipeLine[] =>
  selection.map((component) => ({
    name: component.componentName,
    materials: component.materials.map((material) => material.materialName),
  }));

export const RegisterStandardBom = {
  /**
   * The «ثبت آنالیز استاندارد جدید» form: the MI chosen, «فعال» (left untouched when `active` is
   * `undefined` — the rule that it must be stated), the description, a weight for every material
   * of the MI, the ones `weights` names at their stated value; then «ثبت آنالیز».
   */
  using: (
    miCode: string,
    details: Pick<NewStandardBomDetails, 'active' | 'description'>,
    weights: Array<{ materialName: string; weight: number }> = [],
  ): Task =>
    Task.where(
      d`#actor registers a new standard BOM for MI "${miCode}"`,
      EnterNewStandardBomDetails(miCode, details, weights),
      SubmitAlreadyOpenStandardBomForm(),
    ),
};

/**
 * Registers a standard BOM via the API — under the MI `overrides.miCode` names (a fresh code when
 * none), registered first unless it is, made of the composition the step gave `product`
 * (`selectComposition` narrows it — bom-reporting's groups share a product yet each need their own
 * subset — and states weights) — and remembers it, for scenarios that go on to act on it.
 */
export const RegisterStandardBomAndRememberIt = (
  product: { id: string; name: string },
  overrides: Partial<
    Omit<NewStandardBomDetails, 'productId' | 'productName' | 'components'>
  > = {},
  selectComposition: (
    composition: NewComponentInStandardBom[],
  ) => NewComponentInStandardBom[] = (composition) => composition,
): Task =>
  RegisterAndRememberAStandardBom(
    d`#actor registers a new standard BOM for product "${product.name}" (via API) and remembers it`,
    product,
    overrides,
    selectComposition,
  );

/** The composition the step gave `product`, or — a product registered without one — a fresh one,
 * registered in the catalog. */
const theRecipeFor = async (
  actor: Parameters<typeof readTheCatalog>[0],
  productId: string,
): Promise<RecipeLine[]> => {
  const intended = theIntendedRecipeOf(productId);
  if (intended) {
    return intended;
  }
  const fresh = asRecipe(freshProductDetails().components);
  await RegisterUnderlyingComponentsAndMaterials(
    asProductComponents(fresh),
  ).performAs(actor as Actor);
  return fresh;
};

const RegisterAndRememberAStandardBom = (
  description: string,
  product: { id: string; name: string },
  overrides: Partial<
    Omit<NewStandardBomDetails, 'productId' | 'productName' | 'components'>
  >,
  selectComposition: (
    composition: NewComponentInStandardBom[],
  ) => NewComponentInStandardBom[],
): Task => {
  let details!: NewStandardBomDetails;
  return Task.where(
    description,
    Interaction.where(
      '#actor makes sure the MI is registered and drafts a standard BOM for it',
      async (actor) => {
        const drafted = freshStandardBomDetailsFor(product, [], overrides);
        const existing = findTheMiWithCode(
          await readTheManufacturingInstructions(actor),
          drafted.miCode,
        );
        if (existing) {
          rememberTheMi(existing);
          const composition = compositionOfTheMi(existing);
          details = {
            ...drafted,
            miCode: existing.miCode,
            manufacturingInstructionId: existing.id,
            components: weighedLike(
              composition,
              selectComposition(composition),
            ),
          };
          return;
        }
        const recipe = await theRecipeFor(actor, product.id);
        const selection = selectComposition(
          compositionOfTheRecipe(recipe, await readTheCatalog(actor)),
        );
        const mi = await ensureTheMi(actor, {
          miCode: drafted.miCode,
          productName: product.name,
          standardLength: Number(drafted.standardLength),
          recipe: recipeOfTheSelection(selection),
        });
        details = {
          ...drafted,
          miCode: mi.miCode,
          manufacturingInstructionId: mi.id,
          components: weighedLike(compositionOfTheMi(mi), selection),
        };
      },
    ),
    Interaction.where(
      '#actor submits the drafted standard BOM',
      async (actor) => {
        await Send.a(
          PostRequest.to('standard-boms').with(registerRequestBody(details)),
        ).performAs(actor);
      },
    ),
    Interaction.where(
      '#actor remembers the registered standard BOM',
      async (actor) => {
        const body = await actor.answer(LastResponse.body<{ id: string }>());
        rememberRegisteredStandardBom({
          id: body.id,
          miCode: details.miCode,
          productId: product.id,
          productName: product.name,
        });
        rememberAttempt<NewStandardBomDetails>(details);
      },
    ),
  );
};

/** A line of the MI with the standard weight a step states for it. */
export interface StatedWeight {
  componentName: string;
  materialName: string;
  weight: number;
}

/**
 * A standard BOM for the MI with `miCode` over the API — the MI must exist — a fresh weight for
 * every line except those `weights` states. Remembered; the actor's last response is the
 * registration's (201 checked).
 */
export const RegisterStandardBomForMi = (
  miCode: string,
  overrides: Partial<
    Pick<NewStandardBomDetails, 'active' | 'description'>
  > = {},
  weights: StatedWeight[] = [],
): Interaction =>
  Interaction.where(
    d`#actor registers a standard BOM for MI "${miCode}" (via API)`,
    async (actor) => {
      const mi = await readTheMiWithCode(actor, miCode);
      const details: NewStandardBomDetails = {
        productId: mi.productId,
        productName: mi.productName,
        miCode: mi.miCode,
        standardLength: String(mi.standardLength),
        active: overrides.active ?? true,
        ...(overrides.description === undefined
          ? {}
          : { description: overrides.description }),
        manufacturingInstructionId: mi.id,
        components: weighedLike(
          compositionOfTheMi(mi),
          weights.map((line) => ({
            componentId: '',
            componentName: line.componentName,
            materials: [
              {
                materialId: '',
                materialName: line.materialName,
                weightInGrams: line.weight,
              },
            ],
          })),
        ),
      };
      await Send.a(
        PostRequest.to('standard-boms').with(registerRequestBody(details)),
      ).performAs(actor);
      await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
      liftTheNoStandardBomDeclaration(miCode);
      const body = await actor.answer(LastResponse.body<{ id: string }>());
      rememberRegisteredStandardBom({
        id: body.id,
        miCode: mi.miCode,
        productId: mi.productId,
        productName: mi.productName,
      });
      rememberAttempt<NewStandardBomDetails>(details);
    },
  );

/**
 * The access-denied «تلاش …» attempt: a standard BOM for the MI with `miCode` (read by the System
 * Admin, since the actor under test may not read it), posted by the actor.
 */
export const AttemptToRegisterStandardBomForMiViaApi = (miCode: string): Task =>
  Task.where(
    d`#actor attempts to register a new standard BOM for MI "${miCode}" (via API)`,
    Interaction.where(
      '#actor posts a standard BOM for the MI',
      async (actor) => {
        const mi = (
          await readAsTheSystemAdmin<{
            items: ManufacturingInstructionReadModel[];
          }>('manufacturing-instructions')
        ).items.find((candidate) => sameMiCode(candidate.miCode, miCode));
        if (!mi) {
          throw new Error(`No MI with code "${miCode}" is registered.`);
        }
        const details: NewStandardBomDetails = {
          productId: mi.productId,
          productName: mi.productName,
          miCode: mi.miCode,
          standardLength: String(mi.standardLength),
          active: true,
          manufacturingInstructionId: mi.id,
          components: compositionOfTheMi(mi),
        };
        rememberAttempt<NewStandardBomDetails>(details);
        await Send.a(
          PostRequest.to('standard-boms').with(registerRequestBody(details)),
        ).performAs(actor);
      },
    ),
  );

/**
 * The precondition «… آنالیز استانداردی با کد MI «…» در سیستم ثبت شده باشد», idempotent within a
 * scenario: the MI with `miCode` (for `product`, or a fresh product — composed of `components` when
 * given), then a standard BOM for it — unless the MI already has one, which is remembered instead.
 * Checked against the system, which is truncated before each scenario (`support/hooks.ts`).
 */
export const RegisterStandardBomWithMiCodeUnlessRegistered = (
  miCode: string,
  product?: { id: string; name: string },
  components?: NewComponentInProduct[],
): Task =>
  Task.where(
    d`#actor makes sure a standard BOM with MI code "${miCode}" is registered`,
    Check.whether(
      Question.about(`whether MI "${miCode}" was declared standard-less`, () =>
        isDeclaredWithoutStandardBom(miCode),
      ),
      equals(true),
    )
      .andIfSo(RememberTheMiAsUnpinned(miCode))
      .otherwise(
        RegisterTheStandardBomOfMiUnlessRegistered(miCode, product, components),
      ),
  );

const RegisterTheStandardBomOfMiUnlessRegistered = (
  miCode: string,
  product?: { id: string; name: string },
  components?: NewComponentInProduct[],
): Task =>
  Task.where(
    d`#actor registers a standard BOM for MI "${miCode}" unless it has one`,
    Check.whether(CountOfStandardBomsOfMi(miCode), isGreaterThan(0))
      .andIfSo(RememberTheCurrentStandardBomOfMi(miCode))
      .otherwise(
        product
          ? RegisterStandardBomAndRememberIt(product, { miCode })
          : new SequentiallyDependentTask(
              d`#actor registers a fresh product and standard BOM "${miCode}" for it (via API)`,
              RegisterProductAndRememberIt(
                freshProductDetails(components ? { components } : {}),
              ),
              () =>
                RegisterStandardBomAndRememberIt(theLastRegisteredProduct(), {
                  miCode,
                }),
            ),
      ),
  );

/**
 * «آنالیز استانداردی با کد MI «…» برای محصول «…» در سیستم ثبت شده باشد» and the «کد MI | محصول»
 * table rows (issue #101) — the product registered unless it is, then the MI and its standard BOM.
 */
export const RegisterStandardBomForProductUnlessRegistered = (
  miCode: string,
  productName: string,
): Task =>
  Task.where(
    d`#actor makes sure standard BOM "${miCode}" of product "${productName}" is registered`,
    RegisterProductUnlessRegistered(freshProductDetails({ name: productName })),
    taskDependingOn(
      `#actor registers standard BOM "${miCode}" for "${productName}" unless registered`,
      Question.about(`product "${productName}"`, () =>
        theProductRegisteredWithName(productName),
      ),
      (product) => [
        RegisterStandardBomWithMiCodeUnlessRegistered(miCode, product),
      ],
    ),
  );

/**
 * An MI the scenario declared to have no standard BOM («برای روش تولید «…» هیچ آنالیز استانداردی ثبت
 * نشده باشد»): remembered under its MI code with an empty standard BOM id, so a daily BOM registered
 * for it (which names only `miCode` on the wire) waits unpinned — the late-pinning rule.
 */
const RememberTheMiAsUnpinned = (miCode: string): Interaction =>
  Interaction.where(
    d`#actor remembers MI "${miCode}" as having no standard BOM`,
    async (actor) => {
      const mi = await readTheMiWithCode(actor, miCode);
      rememberTheMi(mi);
      rememberRegisteredStandardBom({
        id: '',
        miCode: mi.miCode,
        productId: mi.productId,
        productName: mi.productName,
      });
    },
  );

/** How many standard BOMs the MI with `miCode` has — none when there is no such MI. */
const CountOfStandardBomsOfMi = (miCode: string): QuestionAdapter<number> =>
  Question.about(`the standard BOM count of MI "${miCode}"`, async (actor) => {
    const mi = findTheMiWithCode(
      await readTheManufacturingInstructions(actor),
      miCode,
    );
    return mi ? Number(mi.standardBomCount) : 0;
  });

/** Remembers the MI's current standard BOM as «the standard BOM with MI code X». */
const RememberTheCurrentStandardBomOfMi = (miCode: string): Interaction =>
  Interaction.where(
    d`#actor remembers the current standard BOM of MI "${miCode}"`,
    async () => {
      const standardBom = theStandardBomWithMiCodeIn(
        await readAsTheSystemAdmin<StandardBomSummary[]>('standard-boms'),
        miCode,
      );
      const mi = findTheMiWithCode(
        (
          await readAsTheSystemAdmin<{
            items: ManufacturingInstructionReadModel[];
          }>('manufacturing-instructions')
        ).items,
        miCode,
      );
      if (!standardBom || !mi) {
        throw new Error(`MI "${miCode}" has no standard BOM.`);
      }
      rememberTheMi(mi);
      rememberRegisteredStandardBom({
        id: standardBom.id,
        miCode: mi.miCode,
        productId: mi.productId,
        productName: mi.productName,
      });
    },
  );

/** Through the UI: the new standard BOM's MI code in the rendered list. */
export const EnsureStandardBomWasRegistered = (miCode: string): Task =>
  Task.where(
    d`#actor ensures standard BOM "${miCode}" was registered`,
    WaitUntil(StandardBomsPage.standardBomNamed(miCode), isVisible()),
  );

/** The standard BOM count noted before an attempt, for «آنالیز استاندارد جدیدی ثبت نشده باشد». */
let standardBomCountBefore: number | undefined;

/** Notes how many standard BOMs there are — before an attempt judged by the count. */
export const noteTheStandardBomCount = async (): Promise<void> => {
  standardBomCountBefore = (
    await readAsTheSystemAdmin<StandardBomSummary[]>('standard-boms')
  ).length;
};

export const forgetTheStandardBomCount = (): void => {
  standardBomCountBefore = undefined;
};

/**
 * «آنالیز استاندارد جدیدی ثبت نشده باشد» — door-agnostic: as many standard BOMs as were noted before
 * the attempt (`noteTheStandardBomCount`). After an API attempt that already failed (> 399), that
 * failure is the proof, and `LastResponse` is left for «پیغام خطای عدم دسترسی …» to read.
 */
export const EnsureNewStandardBomWasNotRegistered = (): Task =>
  Task.where(
    '#actor ensures a new standard BOM was not registered',
    Check.whether(LastResponse.status(), isGreaterThan(399))
      .andIfSo()
      .otherwise(
        Ensure.that(
          Question.about(
            'the standard BOM count',
            async () =>
              (
                await readAsTheSystemAdmin<StandardBomSummary[]>(
                  'standard-boms',
                )
              ).length,
          ),
          equals(
            Question.about('the standard BOM count before the attempt', () => {
              if (standardBomCountBefore === undefined) {
                throw new Error(
                  'The standard BOMs were not counted before the attempt this step judges.',
                );
              }
              return standardBomCountBefore;
            }),
          ),
        ),
      ),
  );

/**
 * Opens the new standard BOM form, chooses the MI, «فعال» (only when `active` is `true`), the
 * description, and a weight for every material of the MI (the stated ones at their value) —
 * without submitting yet.
 */
export const EnterNewStandardBomDetails = (
  miCode: string,
  details: Pick<NewStandardBomDetails, 'active' | 'description'>,
  weights: Array<{ materialName: string; weight: number }> = [],
): Task =>
  Task.where(
    d`#actor enters new standard BOM details for MI "${miCode}", without submitting yet`,
    OpenNewStandardBomForm(),
    SearchAndSelectMi(miCode),
    ...(details.active === true
      ? [SelectOption(StandardBomsPage.activeToggle(), 'فعال')]
      : details.active === false
        ? [SelectOption(StandardBomsPage.activeToggle(), 'غیرفعال')]
        : []),
    ...(details.description !== undefined
      ? [
          Enter.theValue(details.description).into(
            StandardBomsPage.descriptionField(),
          ),
        ]
      : []),
    FillInTheStandardWeightsOfTheMi(miCode),
    ...weights.map((line) =>
      Enter.theValue(String(line.weight)).into(
        StandardBomsPage.weightField(line.materialName),
      ),
    ),
  );

const SubmitAlreadyOpenStandardBomForm = (): Task =>
  Task.where(
    '#actor submits the already-open standard BOM form',
    Click.on(StandardBomsPage.submitButton()),
    WaitForTheStandardBomFormToBeAnswered(),
  );

/** «اما وضعیت فعال بودن را مشخص نمی کند» — submits without ever touching the toggle. */
export const AttemptToRegisterWithoutSpecifyingActive = (): Task =>
  SubmitAlreadyOpenStandardBomForm();

/** One line of a standard BOM with the standard weight of its material. */
export interface StandardWeightLine {
  componentName: string;
  materialName: string;
  standardWeightInGrams: number;
}

/**
 * «اینکه آنالیز استاندارد زیر با وزن استاندارد مواد اولیه اش در سیستم ثبت شده باشد:» — a fresh
 * product, the MI `miCode` made of exactly the given lines, and a standard BOM weighing each at the
 * given standard weight. All via the API.
 */
export const RegisterStandardBomWithStandardWeights = (
  miCode: string,
  lines: StandardWeightLine[],
  /** A fresh one unless given — exporting-bom's weight totals multiply by it. */
  overrides: Partial<Pick<NewStandardBomDetails, 'standardLength'>> = {},
): Task => {
  const componentNames = [...new Set(lines.map((line) => line.componentName))];
  const standardWeightOf = (componentName: string, materialName: string) => {
    const line = lines.find(
      (l) =>
        l.componentName === componentName && l.materialName === materialName,
    );
    if (!line) {
      throw new Error(
        `No standard weight given for ${componentName} / ${materialName}.`,
      );
    }
    return line.standardWeightInGrams;
  };
  return new SequentiallyDependentTask(
    d`#actor registers standard BOM "${miCode}" with the given standard weights (via API)`,
    RegisterProductAndRememberIt(
      freshProductDetails({
        name: `محصول تست ${miCode}`,
        components: componentNames.map((componentName) => ({
          name: componentName,
          materials: lines
            .filter((line) => line.componentName === componentName)
            .map((line) =>
              freshMaterialInComponent({ name: line.materialName }),
            ),
        })),
      }),
    ),
    () =>
      RegisterStandardBomAndRememberIt(
        theLastRegisteredProduct(),
        { miCode, ...overrides },
        (composition) =>
          composition.map((component) => ({
            ...component,
            materials: component.materials.map((material) => ({
              ...material,
              weightInGrams: standardWeightOf(
                component.componentName,
                material.materialName,
              ),
            })),
          })),
      ),
  );
};
