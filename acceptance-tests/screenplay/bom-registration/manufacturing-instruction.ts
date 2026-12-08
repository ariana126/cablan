import {
  Actor,
  Check,
  d,
  Duration,
  Interaction,
  notes,
  Question,
  QuestionAdapter,
  Task,
  Wait,
} from '@serenity-js/core';
import {
  contain,
  Ensure,
  equals,
  includes,
  isLessThan,
  isPresent,
  not,
} from '@serenity-js/assertions';
import {
  DeleteRequest,
  LastResponse,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import { Click, isVisible, Text } from '@serenity-js/web';
import { WaitUntil } from '../common/polling';
import { isGone } from '../common/is-gone';
import { readAsTheSystemAdmin } from '../common/observer';
import { personaIdentity } from '../common/personas';
import { withLatinDigits } from '../common/persian-digits';
import {
  ConfirmTheCorrection,
  DeclineTheCorrection,
} from '../common/correction-confirmation';
import { EnsureProblemDetail } from '../common/problem-detail';
import { ManufacturingInstructionsPage as MiPage } from '../ui/manufacturing-instructions-page';
import { StandardBomsPage } from '../ui/standard-boms-page';
import {
  asRecipe,
  componentOrderOf,
  findTheMiWithCode,
  ManufacturingInstructionReadModel,
  MiDraft,
  PostTheMi,
  Reader,
  readTheCatalog,
  readTheManufacturingInstructions,
  readTheMiWithCode,
  RecipeLine,
  recipeOf,
  rememberTheMi,
  RememberTheRegisteredMi,
  theIntendedRecipeOf,
} from './manufacturing-instruction-records';
import {
  AddComponentToTheMiForm,
  AddTheRecipeToTheMiForm,
  ChooseTheProductOfTheMi,
  ConfirmTheMiDeletion,
  EnterTheMiCode,
  EnterTheMiStandardLength,
  MoveTheMiComponentsInto,
  OpenEditMiForm,
  OpenMiDeleteConfirmation,
  OpenNewMiForm,
  OpenSimilarMiForm,
  RemoveEveryComponentRow,
  RemoveTheComponentRow,
  SubmitTheMiForm,
  SubmitTheMiFormConfirmingTheCorrectionIfAsked,
  TheCompositionInTheMiForm,
} from './mi-form';
import { RegisterUnderlyingComponentsAndMaterials } from './products-form';
import {
  freshMaterialInComponent,
  freshProductDetails,
  NewComponentInProduct,
  theLastRegisteredProduct,
  theProductRegisteredWithName,
} from './product-details';
import {
  RegisterProductAndRememberIt,
  RegisterProductUnlessRegistered,
} from './register-product';

/**
 * Registering, editing and deleting an MI («روش تولید») — registring-mi.feature's vocabulary, and
 * the precondition every MI-pointing step of the suite funnels through. Active `When`s drive
 * `/manufacturing-instructions` (`mi-form.ts`); «تلاش …» access attempts, preconditions and facts
 * go over HTTP (plan `2026-12-07-manufacturing-information.md`, Q1).
 */

// ---------------------------------------------------------------------------------------------
// Test data

/** A recipe as the older fixtures write a product's composition. */
export const asProductComponents = (
  recipe: RecipeLine[],
): NewComponentInProduct[] =>
  recipe.map((component) => ({
    name: component.name,
    materials: component.materials.map((name) =>
      freshMaterialInComponent({ name }),
    ),
  }));

/** A recipe no step names: one fresh component of one fresh material. */
const aFreshRecipe = (): RecipeLine[] =>
  asRecipe(freshProductDetails().components);

/** «هادی، عایق، روکش» — names, in order. */
export const namesFrom = (written: string): string[] =>
  written
    .split(/\s*[،,]\s*/)
    .map((name) => name.trim())
    .filter((name) => name.length > 0);

/** What a precondition or a `When` says of an MI; anything unsaid is made up. */
export interface MiSpec {
  miCode: string;
  productName?: string;
  /** The product's code, where the step names it. */
  productCode?: string;
  standardLength?: number;
  recipe?: RecipeLine[];
}

let lastMiSpec: MiSpec | undefined;

/** The MI the last active `When` set out to register. */
export const theMiLastSetOutToRegister = (): MiSpec => {
  if (!lastMiSpec) {
    throw new Error('No MI registration was attempted in this scenario.');
  }
  return lastMiSpec;
};

export const forgetTheMiAttempts = (): void => {
  lastMiSpec = undefined;
  notedMis = undefined;
};

// ---------------------------------------------------------------------------------------------
// The precondition funnel

/**
 * The product an MI is for, registered unless it is: the named one, or a fresh one made of the
 * recipe (so the older «… محصول … با جز …» fixtures keep reading as they did).
 */
const ensureTheProduct = async (
  reader: Reader,
  spec: Pick<MiSpec, 'productName' | 'productCode' | 'recipe'>,
): Promise<{ id: string; name: string }> => {
  // An `Interaction`'s actor is typed without `PerformsActivities`, though it always is an `Actor`.
  const actor = reader as Actor;
  if (spec.productName === undefined) {
    await RegisterProductAndRememberIt(
      freshProductDetails(
        spec.recipe ? { components: asProductComponents(spec.recipe) } : {},
      ),
    ).performAs(actor);
    return theLastRegisteredProduct();
  }
  await RegisterProductUnlessRegistered(
    freshProductDetails({
      name: spec.productName,
      ...(spec.productCode === undefined ? {} : { code: spec.productCode }),
    }),
  ).performAs(actor);
  return theProductRegisteredWithName(spec.productName);
};

/**
 * The MI `spec` describes, registered unless one with its code is (that one is remembered and
 * returned as it stands). Every component and material of the recipe is registered first, unless
 * it is. Idempotent, so a Background line and a Given repeating it can both state it.
 */
export const ensureTheMi = async (
  actor: Reader,
  spec: MiSpec,
): Promise<ManufacturingInstructionReadModel> => {
  const existing = findTheMiWithCode(
    await readTheManufacturingInstructions(actor),
    spec.miCode,
  );
  if (existing) {
    rememberTheMi(existing);
    return existing;
  }
  const product = await ensureTheProduct(actor, spec);
  const recipe =
    spec.recipe ?? theIntendedRecipeOf(product.id) ?? aFreshRecipe();
  await RegisterUnderlyingComponentsAndMaterials(
    asProductComponents(recipe),
  ).performAs(actor as Actor);
  const draft: MiDraft = {
    miCode: withLatinDigits(spec.miCode),
    product,
    standardLength: spec.standardLength ?? 500,
    recipe,
  };
  await PostTheMi(draft).performAs(actor);
  await RememberTheRegisteredMi(draft).performAs(actor);
  return actor.answer(LastResponse.body<ManufacturingInstructionReadModel>());
};

/** `ensureTheMi` as an activity. */
export const RegisterMiUnlessRegistered = (spec: MiSpec): Interaction =>
  Interaction.where(
    d`#actor makes sure MI "${spec.miCode}" is registered`,
    async (actor) => {
      await ensureTheMi(actor, spec);
    },
  );

/** Several MIs for one product, each with the product's composition, or a fresh one. */
export const RegisterMisOfProductUnlessRegistered = (
  productName: string,
  miCodes: string[],
): Task =>
  Task.where(
    d`#actor makes sure MIs ${miCodes} of product "${productName}" are registered`,
    ...miCodes.map((miCode) =>
      RegisterMiUnlessRegistered({ miCode, productName }),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Noting the MIs before a change, for «… ویرایش نشده باشد» and «… جدیدی ثبت نشده باشد»

let notedMis: ManufacturingInstructionReadModel[] | undefined;

/** Notes every MI as it stands — before an attempt whose outcome is judged against it. */
export const noteEveryMi = async (): Promise<void> => {
  notedMis = (
    await readAsTheSystemAdmin<{ items: ManufacturingInstructionReadModel[] }>(
      'manufacturing-instructions',
    )
  ).items;
};

const theNotedMis = (): ManufacturingInstructionReadModel[] => {
  if (!notedMis) {
    throw new Error(
      'The MIs were not noted before the change this step judges — the attempt step should ' +
        'call `noteEveryMi()` first.',
    );
  }
  return notedMis;
};

/** The parts of an MI a change would touch (not `updatedAt`, not its standard BOM count). */
const essentialsOf = (mi: ManufacturingInstructionReadModel) => ({
  miCode: mi.miCode,
  standardLength: Number(mi.standardLength),
  productId: mi.productId,
  composition: recipeOf(mi),
});

// ---------------------------------------------------------------------------------------------
// The browser door

/** The roles that may write MIs — they reach the page; everyone else is tried over HTTP. */
export const mayWriteMis = (personaName: string): boolean =>
  ['مدیر سیستم', 'مدیریت', 'مدیر کارخانه'].includes(
    personaIdentity(personaName).role,
  );

/** The offer the page makes once an MI is registered — declined, unless left open. */
export const DeclineTheStandardBomOfferOfTheMi = (): Task =>
  Task.where(
    '#actor declines the offer to define a standard BOM for the MI',
    WaitUntil(MiPage.declineStandardBomOfferButton(), isVisible()),
    Click.on(MiPage.declineStandardBomOfferButton()),
    WaitUntil(MiPage.acceptStandardBomOfferButton(), isGone()),
  );

/** «پیشنهاد تعریف آنالیز استاندارد را می پذیرد» — «بله», then the standard BOM form it opens. */
export const AcceptTheStandardBomOfferOfTheMi = (): Task =>
  Task.where(
    '#actor accepts the offer to define a standard BOM for the MI',
    WaitUntil(MiPage.acceptStandardBomOfferButton(), isVisible()),
    Click.on(MiPage.acceptStandardBomOfferButton()),
    WaitUntil(StandardBomsPage.newStandardBomFormHeading(), isVisible()),
  );

/** How long «… پیشنهاد نشود» watches for an offer that should never come. */
const NO_OFFER_WATCH = Duration.ofMilliseconds(1_500);

/** «تعریف آنالیز استاندارد به او پیشنهاد نشود». */
export const EnsureNoStandardBomIsOfferedForTheMi = (): Task =>
  Task.where(
    '#actor ensures no standard BOM is offered for the MI',
    Wait.for(NO_OFFER_WATCH),
    Ensure.that(MiPage.acceptStandardBomOfferButton(), not(isPresent())),
  );

const asRead = (text: string): string => text.replace(/\s+/g, ' ').trim();

/** «از او پرسیده شود «…»» after an MI registration. */
export const EnsureTheStandardBomOfferOfTheMiAsks = (question: string): Task =>
  Task.where(
    d`#actor ensures the standard BOM offer asks "${question}"`,
    WaitUntil(MiPage.standardBomOffer(), isVisible()),
    Ensure.that(
      Question.about('what the standard BOM offer says', async (actor) =>
        asRead(await actor.answer(Text.of(MiPage.standardBomOffer()))),
      ),
      includes(asRead(question)),
    ),
  );

/** Fills the open new MI form from `spec` — the product picked unless the form has it locked. */
const FillInTheNewMiForm = (
  spec: MiSpec,
  options: { pickTheProduct: boolean },
): Task =>
  Task.where(
    d`#actor fills in MI "${spec.miCode}"`,
    ...(options.pickTheProduct && spec.productName !== undefined
      ? [ChooseTheProductOfTheMi(spec.productName)]
      : []),
    EnterTheMiCode(spec.miCode),
    EnterTheMiStandardLength(String(spec.standardLength ?? 500)),
    AddTheRecipeToTheMiForm(spec.recipe ?? []),
  );

export const RegisterMi = {
  /**
   * «… روش تولید «…» را با متراژ استاندارد «…» و جز «…» از مواد اولیه «…» برای محصول «…» ثبت می
   * کند» — the components and materials registered first (the pickers are filled when the dialog
   * opens), then the form, then the offer declined.
   */
  using: (spec: MiSpec): Task =>
    Task.where(
      d`#actor registers MI "${spec.miCode}"`,
      RegisterMi.leavingTheOfferOpen(spec),
      Check.whether(MiPage.submitButton(), isVisible())
        .andIfSo()
        .otherwise(DeclineTheStandardBomOfferOfTheMi()),
    ),

  /** The same, the offer left on screen for the next step. */
  leavingTheOfferOpen: (spec: MiSpec): Task => {
    lastMiSpec = spec;
    return Task.where(
      d`#actor registers MI "${spec.miCode}", leaving the standard BOM offer open`,
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents(spec.recipe ?? []),
      ),
      OpenNewMiForm(),
      FillInTheNewMiForm(spec, { pickTheProduct: true }),
      SubmitTheMiForm(),
    );
  },

  /** In a form already open with its product locked — the product's offer. */
  inTheOpenForm: (spec: MiSpec): Task => {
    lastMiSpec = spec;
    return Task.where(
      d`#actor registers MI "${spec.miCode}" in the open form`,
      FillInTheNewMiForm(spec, { pickTheProduct: false }),
      SubmitTheMiForm(),
    );
  },

  /**
   * An attempt the form itself refuses (a field left empty, no component, a component with no
   * material): filled, submitted, answered — never declined, since nothing was saved.
   */
  attempting: (spec: MiSpec, leaveEmpty?: MiField): Task => {
    lastMiSpec = spec;
    return Task.where(
      d`#actor attempts to register MI "${spec.miCode}"`,
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents(spec.recipe ?? []),
      ),
      OpenNewMiForm(),
      ...(leaveEmpty === 'محصول' || spec.productName === undefined
        ? []
        : [ChooseTheProductOfTheMi(spec.productName)]),
      ...(leaveEmpty === 'کد MI' ? [] : [EnterTheMiCode(spec.miCode)]),
      ...(leaveEmpty === 'متراژ استاندارد'
        ? []
        : [EnterTheMiStandardLength(String(spec.standardLength ?? 500))]),
      AddTheRecipeToTheMiForm(spec.recipe ?? []),
      SubmitTheMiForm(),
    );
  },

  /**
   * «تلاش …» by a role that may not register MIs — over HTTP: the attempt as the background states
   * the MI (the product named; a recipe of what is registered), read by the System Admin, then the
   * actor's `POST manufacturing-instructions`.
   */
  viaApiUsing: (spec: MiSpec): Task => {
    lastMiSpec = spec;
    return Task.where(
      d`#actor attempts to register MI "${spec.miCode}" (via API)`,
      Interaction.where(d`#actor posts MI "${spec.miCode}"`, async (actor) => {
        const products =
          await readAsTheSystemAdmin<
            Array<{ id: string; name: string; fullName?: string }>
          >('products');
        const product = products.find(
          (candidate) =>
            (candidate.fullName ?? candidate.name) === spec.productName,
        );
        const components =
          await readAsTheSystemAdmin<Array<{ id: string }>>('components');
        const materials =
          await readAsTheSystemAdmin<Array<{ id: string }>>('materials');
        await Send.a(
          PostRequest.to('manufacturing-instructions').with({
            productId: product?.id ?? '00000000-0000-4000-8000-000000000000',
            miCode: withLatinDigits(spec.miCode),
            standardLength: spec.standardLength ?? 500,
            components: [
              {
                componentId: components[0]?.id,
                materialIds: materials.slice(0, 1).map((m) => m.id),
              },
            ],
          }),
        ).performAs(actor);
      }),
    );
  },
};

/** The three fields «… را خالی می گذارد» can name. */
export type MiField = 'کد MI' | 'متراژ استاندارد' | 'محصول';

/**
 * A recipe naming a component or material that is not registered: the picker cannot offer it, so
 * the attempt is the request a client would send — `POST manufacturing-instructions` with an id
 * nothing holds in its place (400 `manufacturing-instruction-component-not-found` /
 * `…-material-not-found`).
 */
export const AttemptToRegisterMiWithUnregistered = (
  spec: MiSpec,
  unregistered: 'component' | 'material',
): Task => {
  lastMiSpec = spec;
  const nobody = '00000000-0000-4000-8000-000000000000';
  return Task.where(
    d`#actor attempts to register MI "${spec.miCode}" with an unregistered ${unregistered}`,
    Interaction.where(
      d`#actor posts MI "${spec.miCode}" naming an unregistered ${unregistered}`,
      async (actor) => {
        const product = theProductRegisteredWithName(spec.productName ?? '');
        const catalog = await readTheCatalog(actor);
        const [component] = spec.recipe ?? [];
        await Send.a(
          PostRequest.to('manufacturing-instructions').with({
            productId: product.id,
            miCode: withLatinDigits(spec.miCode),
            standardLength: spec.standardLength ?? 500,
            components: [
              {
                componentId:
                  unregistered === 'component'
                    ? nobody
                    : catalog.componentId(component.name),
                materialIds:
                  unregistered === 'material'
                    ? [nobody]
                    : component.materials.map(catalog.materialId),
              },
            ],
          }),
        ).performAs(actor);
      },
    ),
  );
};

/** «پیغام خطای ثبت‌نشده بودن جز / مواد اولیه نشان داده شود» after an MI attempt — a 400 naming
 * which kind of catalog entry is not registered (`backend/docs/openapi.json`; the
 * `…-composition-entry-not-found` type is a different refusal: an edit naming a line the MI does
 * not have). */
export const EnsureToldTheMiNamesAnUnregistered = (
  what: 'component' | 'material',
): Task =>
  EnsureProblemDetail(400, `manufacturing-instruction-${what}-not-found`);

// ---------------------------------------------------------------------------------------------
// A component twice in an MI, or a material twice in one component (issue #146) — the form lets a
// person pick either, and the backend's 400 `mi-composition-duplicate-entry` comes back as the
// dialog's alert, naming the entry. The attempt notes which entry it repeats, for the alert check.

/** The entry an attempt repeats: a component, or a material within one. */
export interface RepeatedMiEntry {
  componentName: string;
  materialName?: string;
}

interface MiRepetitionNotes {
  repeatedEntry: RepeatedMiEntry;
}

export const AttemptToRepeatAnEntryOfTheMi = {
  /** «… تلاش می کند روش تولید «…» را با دو بار جز … / … از مواد اولیه «X» و «X» … ثبت کند». */
  registering: (spec: MiSpec, repeated: RepeatedMiEntry): Task =>
    Task.where(
      d`#actor attempts to register MI "${spec.miCode}" repeating ${repeated}`,
      notes<MiRepetitionNotes>().set('repeatedEntry', repeated),
      RegisterMi.attempting(spec),
    ),

  /** «… تلاش می کند جز «…» را دوباره به روش تولید «…» اضافه کند» — the edit form. */
  addingTheComponentAgain: (miCode: string, component: RecipeLine): Task =>
    Task.where(
      d`#actor attempts to add component "${component.name}" to MI "${miCode}" again`,
      notes<MiRepetitionNotes>().set('repeatedEntry', {
        componentName: component.name,
      }),
      EditMi.addingComponent(miCode, component),
    ),
};

/** Whitespace — ZWNJ included — as one space, so the frontend's «نمی‌تواند» compares plainly. */
const asComparable = (text: string): string =>
  text.replace(/[\s‌]+/g, ' ').trim();

/** The alert of the open MI form, as the visitor reads it. */
const TheMiFormAlert = (): QuestionAdapter<string> =>
  Question.about('the alert of the MI form', async (actor) =>
    asComparable(await actor.answer(Text.of(MiPage.formAlert()))),
  );

/** What the form says of the entry the attempt repeated
 * (`frontend/…/manufacturing-instructions/server-errors.ts`'s wording). */
const TheRepetitionMessage = (
  kind: 'component' | 'material',
): QuestionAdapter<string> =>
  Question.about(d`the message about a repeated ${kind}`, async (actor) => {
    const repeated = await actor.answer(
      notes<MiRepetitionNotes>().get('repeatedEntry'),
    );
    if (kind === 'material' && repeated.materialName === undefined) {
      throw new Error(
        `The attempt repeated component "${repeated.componentName}", not a material in it.`,
      );
    }
    return asComparable(
      kind === 'component'
        ? `جز «${repeated.componentName}» نمی‌تواند دو بار در روش تولید باشد.`
        : `مواد اولیه «${repeated.materialName}» نمی‌تواند دو بار در جز «${repeated.componentName}» باشد.`,
    );
  });

/** «پیغام خطای جز تکراری در روش تولید / مواد اولیه تکراری در جز نشان داده شود». */
export const EnsureToldTheMiRepeatsAn = (
  kind: 'component' | 'material',
): Task =>
  Task.where(
    d`#actor ensures the MI form says the ${kind} is repeated`,
    WaitUntil(MiPage.formAlert(), isVisible()),
    Ensure.that(TheMiFormAlert(), equals(TheRepetitionMessage(kind))),
  );

/** «پیغام خطای …» the MI form shows — a field error or its alert banner. */
export const EnsureTheMiFormShowsAnError = (description: string): Task =>
  Task.where(
    description,
    WaitUntil(
      Question.about('whether the MI form shows an error', async (actor) => {
        const alert = await actor.answer(MiPage.formAlert());
        if (await alert.isVisible()) {
          return true;
        }
        const errors = await actor.answer(MiPage.fieldErrors().count());
        return (
          errors > 0 &&
          (await (await actor.answer(MiPage.fieldErrors().first())).isVisible())
        );
      }),
      equals(true),
    ),
  );

/** «پیغام خطای <فیلد> نشان داده شود» — the field's own error. */
export const EnsureTheMiFieldErrorIsShown = (field: MiField): Task =>
  Task.where(
    d`#actor ensures the error of field «${field}» is shown`,
    WaitUntil(MiPage.fieldErrorOf(field), isVisible()),
  );

export const EditMi = {
  /** «… متراژ استاندارد روش تولید «…» را به «…» تغییر می دهد» — the edit form. */
  standardLength: (miCode: string, standardLength: string): Task =>
    Task.where(
      d`#actor changes the standard length of MI "${miCode}" to ${standardLength}`,
      OpenEditMiForm(miCode),
      EnterTheMiStandardLength(standardLength),
      SubmitTheMiForm(),
    ),

  /** The MI code, in the edit form — a «تلاش …»: the System Admin's correction confirmation (issue
   * #147) given if asked, so a duplicate code is refused whichever comes first. */
  miCode: (miCode: string, newMiCode: string): Task =>
    Task.where(
      d`#actor changes the MI code of "${miCode}" to "${newMiCode}"`,
      OpenEditMiForm(miCode),
      EnterTheMiCode(newMiCode),
      SubmitTheMiFormConfirmingTheCorrectionIfAsked(),
    ),

  /** The product, in the edit form — a «تلاش …», confirmed if asked like the MI code. */
  product: (miCode: string, productName: string): Task =>
    Task.where(
      d`#actor changes the product of MI "${miCode}" to "${productName}"`,
      OpenEditMiForm(miCode),
      ChooseTheProductOfTheMi(productName),
      SubmitTheMiFormConfirmingTheCorrectionIfAsked(),
    ),

  /** A component added at the end, with a fresh material unless one is given. */
  addingComponent: (miCode: string, component: RecipeLine): Task =>
    Task.where(
      d`#actor adds component "${component.name}" to MI "${miCode}"`,
      RegisterUnderlyingComponentsAndMaterials(
        asProductComponents([component]),
      ),
      OpenEditMiForm(miCode),
      AddComponentToTheMiForm(component),
      SubmitTheMiForm(),
    ),

  /** Every component row removed. */
  removingEveryComponent: (miCode: string): Task =>
    Task.where(
      d`#actor removes every component of MI "${miCode}"`,
      OpenEditMiForm(miCode),
      RemoveEveryComponentRow(),
      SubmitTheMiForm(),
    ),

  /** One component row removed. */
  removingComponent: (miCode: string, componentName: string): Task =>
    Task.where(
      d`#actor removes component "${componentName}" of MI "${miCode}"`,
      OpenEditMiForm(miCode),
      RemoveTheComponentRow(componentName),
      SubmitTheMiForm(),
    ),
};

/** The standard length correction of an MI in use (#110): the edit, then the confirmation. */
export const CorrectTheMiStandardLength = {
  confirming: (miCode: string, standardLength: string): Task =>
    Task.where(
      d`#actor corrects the standard length of MI "${miCode}" to ${standardLength}, confirming it`,
      OpenEditMiForm(miCode),
      EnterTheMiStandardLength(standardLength),
      Click.on(MiPage.submitButton()),
      ConfirmTheCorrection(),
      WaitUntil(MiPage.submitButton(), isGone()),
    ),

  withoutConfirming: (miCode: string, standardLength: string): Task =>
    Task.where(
      d`#actor changes the standard length of MI "${miCode}" to ${standardLength} without confirming it`,
      OpenEditMiForm(miCode),
      EnterTheMiStandardLength(standardLength),
      Click.on(MiPage.submitButton()),
      DeclineTheCorrection(),
    ),
};

/** «… روش تولید «…» را حذف می کند / تلاش می کند … حذف کند» — the row menu and its confirmation. */
export const DeleteMi = {
  using: (miCode: string): Task =>
    Task.where(
      d`#actor deletes MI "${miCode}"`,
      OpenMiDeleteConfirmation(miCode),
      ConfirmTheMiDeletion(),
    ),

  viaApiUsing: (miCode: string): Task =>
    Task.where(
      d`#actor deletes MI "${miCode}" (via API)`,
      Interaction.where(
        d`#actor sends the deletion of MI "${miCode}"`,
        async (actor) => {
          const mi = await theMiAsTheSystemAdminReadsIt(miCode);
          await Send.a(
            DeleteRequest.to(`manufacturing-instructions/${mi.id}`),
          ).performAs(actor);
        },
      ),
    ),
};

const theMiAsTheSystemAdminReadsIt = async (
  miCode: string,
): Promise<ManufacturingInstructionReadModel> => {
  const mi = findTheMiWithCode(
    (
      await readAsTheSystemAdmin<{
        items: ManufacturingInstructionReadModel[];
      }>('manufacturing-instructions')
    ).items,
    miCode,
  );
  if (!mi) {
    throw new Error(`No MI with code "${miCode}" is registered.`);
  }
  return mi;
};

/** `PATCH manufacturing-instructions/:id` with `body`, the MI read by the System Admin first. */
export const PatchTheMi = (
  miCode: string,
  body: (mi: ManufacturingInstructionReadModel) => Record<string, unknown>,
): Interaction =>
  Interaction.where(
    d`#actor sends a change of MI "${miCode}"`,
    async (actor) => {
      const mi = await theMiAsTheSystemAdminReadsIt(miCode);
      await Send.a(
        PatchRequest.to(`manufacturing-instructions/${mi.id}`).with(body(mi)),
      ).performAs(actor);
    },
  );

/** The composition of `mi`, in `order`, as `PATCH` takes it — refusing an order that is not one. */
export const compositionInOrder = (
  mi: ManufacturingInstructionReadModel,
  order: string[],
) => {
  if (order.length !== mi.components.length) {
    throw new Error(
      `${order.join('، ')} is not an order of MI "${mi.miCode}"'s components (${componentOrderOf(mi)}).`,
    );
  }
  return order.map((name) => {
    const component = mi.components.find(
      (candidate) => candidate.name === name,
    );
    if (!component) {
      throw new Error(`MI "${mi.miCode}" has no component "${name}".`);
    }
    return {
      componentId: component.componentId,
      materials: component.materials.map(({ materialId }) => ({ materialId })),
    };
  });
};

export const ReorderMiComponents = {
  /** «… ترتیب اجزای روش تولید «…» را به «…» تغییر می دهد» — the edit form's move buttons. */
  using: (miCode: string, order: string[]): Task =>
    Task.where(
      d`#actor puts the components of MI "${miCode}" in the order ${order}`,
      OpenEditMiForm(miCode),
      MoveTheMiComponentsInto(order),
      SubmitTheMiForm(),
    ),

  /** «تلاش …» and the audit log's precondition — `PATCH` with the composition permuted. */
  viaApiUsing: (miCode: string, order: string[]): Task =>
    Task.where(
      d`#actor puts the components of MI "${miCode}" in the order ${order} (via API)`,
      PatchTheMi(miCode, (mi) => ({
        components: compositionInOrder(mi, order),
      })),
    ),
};

/** One edit: the rows moved, then a component added last (#122 with #94). */
export const ReorderAndAddMiComponent = (
  miCode: string,
  order: string[],
  component: RecipeLine,
): Task =>
  Task.where(
    d`#actor puts the components of MI "${miCode}" in the order ${order} and adds "${component.name}"`,
    RegisterUnderlyingComponentsAndMaterials(asProductComponents([component])),
    OpenEditMiForm(miCode),
    MoveTheMiComponentsInto(order),
    AddComponentToTheMiForm(component),
    SubmitTheMiForm(),
  );

// ---------------------------------------------------------------------------------------------
// Create similar («تعریف روش تولید مشابه»)

export const RegisterSimilarMi = {
  /** «… روش تولید مشابه «…» را با کد MI «…» ثبت می کند» — optionally without one component. */
  using: (sourceMiCode: string, miCode: string, without?: string): Task => {
    lastMiSpec = { miCode };
    return Task.where(
      d`#actor registers MI "${miCode}" similar to "${sourceMiCode}"`,
      OpenSimilarMiForm(sourceMiCode),
      EnterTheMiCode(miCode),
      ...(without === undefined ? [] : [RemoveTheComponentRow(without)]),
      SubmitTheMiForm(),
      Check.whether(MiPage.submitButton(), isVisible())
        .andIfSo()
        .otherwise(DeclineTheStandardBomOfferOfTheMi()),
    );
  },

  /** «… تلاش می کند روش تولید مشابه «…» را بدون تغییر کد MI ثبت کند». */
  keepingItsMiCode: (sourceMiCode: string): Task => {
    lastMiSpec = { miCode: sourceMiCode };
    return Task.where(
      d`#actor tries to register an MI similar to "${sourceMiCode}" under its MI code`,
      OpenSimilarMiForm(sourceMiCode),
      SubmitTheMiForm(),
    );
  },
};

/** «… بدون ذخیره از فرم ثبت روش تولید انصراف می دهد». */
export const CancelTheMiForm = (): Task =>
  Task.where(
    '#actor cancels the MI form without saving',
    WaitUntil(MiPage.cancelButton(), isVisible()),
    Click.on(MiPage.cancelButton()),
    WaitUntil(MiPage.newMiFormHeading(), isGone()),
  );

/** «فرم ثبت روش تولید جدید برای محصول «…» با متراژ استاندارد «…» باز شود». */
export const EnsureTheNewMiFormIsFilledWith = (
  productName: string,
  standardLength: string,
): Task =>
  Task.where(
    d`#actor ensures the new MI form is open for "${productName}" with standard length ${standardLength}`,
    WaitUntil(MiPage.newMiFormHeading(), isVisible()),
    Ensure.that(
      Question.about('the product of the open MI form', async (actor) =>
        asRead(
          String(await (await actor.answer(MiPage.productSelect())).value()),
        ),
      ),
      includes(productName),
    ),
    Ensure.that(
      Question.about('the standard length of the open MI form', async (actor) =>
        String(
          await (await actor.answer(MiPage.standardLengthField())).value(),
        ),
      ),
      equals(standardLength),
    ),
  );

/** «اجزای آن فرم به ترتیب «…» از مواد اولیه «…»، … باشند». */
export const EnsureTheMiFormComposition = (recipe: RecipeLine[]): Task =>
  Task.where(
    '#actor ensures the composition of the open MI form',
    Ensure.that(TheCompositionInTheMiForm(), equals(recipe)),
  );

/** «فرم ثبت روش تولید برای محصول «…» باز شود» — the product's offer accepted: the product locked. */
export const EnsureTheMiFormIsOpenForProduct = (productName: string): Task =>
  Task.where(
    d`#actor ensures the new MI form is open for product "${productName}"`,
    WaitUntil(MiPage.newMiFormHeading(), isVisible()),
    WaitUntil(MiPage.lockedProduct(), isVisible()),
    Ensure.that(
      Question.about('the product the MI form shows', async (actor) =>
        asRead(await actor.answer(Text.of(MiPage.lockedProduct()))),
      ),
      equals(`محصول: ${productName}`),
    ),
  );

// ---------------------------------------------------------------------------------------------
// Facts — performed by an observer (`common/observer.ts`)

/** «روش تولید «…» با متراژ استاندارد «…» برای محصول «…» (در سیستم) ثبت شده باشد». */
export const EnsureMiIsRegisteredWith = (
  miCode: string,
  expected: { standardLength?: number; productName?: string },
): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" is registered`,
    Ensure.that(
      Question.about(d`MI "${miCode}"`, async (actor) => {
        const mi = await readTheMiWithCode(actor, miCode);
        return {
          ...(expected.standardLength === undefined
            ? {}
            : { standardLength: Number(mi.standardLength) }),
          ...(expected.productName === undefined
            ? {}
            : { productName: mi.productName }),
        };
      }),
      equals(expected),
    ),
  );

/** «روش تولید «…» (در سیستم) ثبت نشده باشد» / «… از سیستم حذف شده باشد». */
export const EnsureNoMiHasCode = (miCode: string): Task =>
  Task.where(
    d`#actor ensures no MI has code "${miCode}"`,
    Ensure.that(
      Question.about(d`whether an MI has code "${miCode}"`, async (actor) =>
        Boolean(
          findTheMiWithCode(
            await readTheManufacturingInstructions(actor),
            miCode,
          ),
        ),
      ),
      equals(false),
    ),
  );

/** «روش تولید جدیدی ثبت نشده باشد» — exactly the MIs noted before the attempt. */
export const EnsureNoNewMiWasRegistered = (): Task =>
  Task.where(
    '#actor ensures no new MI was registered',
    Ensure.that(
      Question.about('the MI codes now', async (actor) =>
        (await readTheManufacturingInstructions(actor))
          .map((mi) => withLatinDigits(mi.miCode))
          .sort(),
      ),
      equals(
        Question.about('the MI codes noted before the attempt', () =>
          theNotedMis()
            .map((mi) => withLatinDigits(mi.miCode))
            .sort(),
        ),
      ),
    ),
  );

/** «روش تولید «…» ویرایش نشده باشد / ترکیب … تغییر نکرده باشد / بدون تغییر … باشد». */
export const EnsureMiIsAsNoted = (miCode: string): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" is as it was`,
    Ensure.that(
      Question.about(d`MI "${miCode}" now`, async (actor) =>
        essentialsOf(await readTheMiWithCode(actor, miCode)),
      ),
      equals(
        Question.about(d`MI "${miCode}" as it was`, () => {
          const noted = findTheMiWithCode(theNotedMis(), miCode);
          if (!noted) {
            throw new Error(`MI "${miCode}" was not noted before the change.`);
          }
          return essentialsOf(noted);
        }),
      ),
    ),
  );

/** «روش تولید «…» بدون تغییر در سیستم ثبت شده باشد» right after it was registered in the browser:
 * as the registration stated it. */
export const EnsureMiIsAsRegistered = (spec: MiSpec): Task =>
  Task.where(
    d`#actor ensures MI "${spec.miCode}" is as it was registered`,
    Ensure.that(
      Question.about(d`MI "${spec.miCode}" now`, async (actor) => {
        const mi = await readTheMiWithCode(actor, spec.miCode);
        return {
          standardLength: Number(mi.standardLength),
          composition: recipeOf(mi),
        };
      }),
      equals({
        standardLength: spec.standardLength ?? 500,
        composition: spec.recipe ?? [],
      }),
    ),
  );

/** Whether «… بدون تغییر …» follows a change whose MIs were noted. */
export const theMisWereNoted = (): boolean => notedMis !== undefined;

/** «محصول آن فرم قابل تغییر نباشد» — the MI form opened from the product's offer shows its product
 * as text, with no «محصول» picker. */
export const EnsureTheProductOfTheMiFormIsLocked = (): Task =>
  Task.where(
    '#actor ensures the product of the MI form is locked',
    WaitUntil(MiPage.lockedProduct(), isVisible()),
    Ensure.that(MiPage.productSelect(), not(isPresent())),
  );

/** «جز «…» روش تولید «…» از مواد اولیه «…» (و «…») باشد». */
export const EnsureMiComponentIsMadeOf = (
  miCode: string,
  componentName: string,
  materials: string[],
): Task =>
  Task.where(
    d`#actor ensures component "${componentName}" of MI "${miCode}" is made of ${materials}`,
    Ensure.that(
      Question.about(
        d`the materials of component "${componentName}" of MI "${miCode}"`,
        async (actor) =>
          (
            recipeOf(await readTheMiWithCode(actor, miCode)).find(
              (component) => component.name === componentName,
            )?.materials ?? []
          ).sort(),
      ),
      equals([...materials].sort()),
    ),
  );

/** «مواد اولیه «…» در جز «…» … روش تولید «…» باشند» — the component holds the material. */
export const EnsureMiComponentHolds = (
  miCode: string,
  componentName: string,
  materialName: string,
): Task =>
  Task.where(
    d`#actor ensures component "${componentName}" of MI "${miCode}" holds "${materialName}"`,
    Ensure.that(
      Question.about(
        d`the materials of component "${componentName}" of MI "${miCode}"`,
        async (actor) =>
          recipeOf(await readTheMiWithCode(actor, miCode)).find(
            (component) => component.name === componentName,
          )?.materials ?? [],
      ),
      contain(materialName),
    ),
  );

/** «ترتیب اجزای روش تولید «…» «…» باشد». */
export const EnsureMiComponentOrder = (miCode: string, order: string[]): Task =>
  Task.where(
    d`#actor ensures the components of MI "${miCode}" are in the order ${order}`,
    Ensure.that(
      Question.about(d`the component order of MI "${miCode}"`, async (actor) =>
        (await readTheMiWithCode(actor, miCode)).components.map(
          (component) => component.name,
        ),
      ),
      equals(order),
    ),
  );

/** «روش تولید «…» متراژ استاندارد «…» داشته باشد». */
export const EnsureMiStandardLength = (
  miCode: string,
  standardLength: number,
): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" has standard length ${standardLength}`,
    Ensure.that(
      Question.about(d`the standard length of MI "${miCode}"`, async (actor) =>
        Number((await readTheMiWithCode(actor, miCode)).standardLength),
      ),
      equals(standardLength),
    ),
  );

/** «روش تولید «…» (همچنان) برای / مربوط به محصول «…» باشد» — by the product's full name. */
export const EnsureMiBelongsToProduct = (
  miCode: string,
  productName: string,
): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" belongs to product "${productName}"`,
    Ensure.that(
      Question.about(
        d`the product of MI "${miCode}"`,
        async (actor) => (await readTheMiWithCode(actor, miCode)).productName,
      ),
      equals(productName),
    ),
  );

/** «محصول «…» روش های تولید «…» و «…» را داشته باشد». */
export const EnsureProductHasMis = (
  productName: string,
  miCodes: string[],
): Task =>
  Task.where(
    d`#actor ensures product "${productName}" has MIs ${miCodes}`,
    Ensure.that(
      Question.about(d`the MIs of product "${productName}"`, async (actor) =>
        (await readTheManufacturingInstructions(actor))
          .filter((mi) => mi.productName === productName)
          .map((mi) => withLatinDigits(mi.miCode))
          .sort(),
      ),
      equals(miCodes.map(withLatinDigits).sort()),
    ),
  );

/** «برای محصول «…» هیچ روش تولیدی ثبت نشده باشد» — as a fact (a precondition holds trivially). */
export const EnsureProductHasNoMi = (productName: string): Task =>
  EnsureProductHasMis(productName, []);

/** «روش تولید «…» با همان اجزا و مواد اولیه روش تولید «…» در سیستم ثبت شده باشد». */
export const EnsureMiHasTheCompositionOf = (
  miCode: string,
  sourceMiCode: string,
): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" has the composition of "${sourceMiCode}"`,
    Ensure.that(
      Question.about(d`the composition of MI "${miCode}"`, async (actor) =>
        recipeOf(await readTheMiWithCode(actor, miCode)),
      ),
      equals(
        Question.about(
          d`the composition of MI "${sourceMiCode}"`,
          async (actor) =>
            recipeOf(await readTheMiWithCode(actor, sourceMiCode)),
        ),
      ),
    ),
  );

/** «روش تولید «…» فقط یک آنالیز استاندارد داشته باشد». */
export const EnsureMiStandardBomCount = (miCode: string, count: number): Task =>
  Task.where(
    d`#actor ensures MI "${miCode}" has ${count} standard BOMs`,
    Ensure.that(
      Question.about(
        d`the standard BOM count of MI "${miCode}"`,
        async (actor) =>
          Number((await readTheMiWithCode(actor, miCode)).standardBomCount),
      ),
      equals(count),
    ),
  );

/** The last request answered — for a `When` whose outcome must be a success. */
export const EnsureTheLastRequestSucceeded = (): Task =>
  Task.where(
    '#actor ensures the last request succeeded',
    Ensure.that(
      Question.about(
        'whether the last request succeeded',
        async (actor) => (await actor.answer(LastResponse.status())) < 300,
      ),
      equals(true),
    ),
  );

/** «… جز «…» و مواد اولیه «…» همچنان در سیستم ثبت شده باشند» — both still in the catalog. */
export const EnsureComponentAndMaterialAreRegistered = (
  componentName: string,
  materialName: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures component "${componentName}" and material "${materialName}" are registered`,
    async (actor) => {
      const catalog = await readTheCatalog(actor);
      catalog.componentId(componentName);
      catalog.materialId(materialName);
    },
  );

/** ««…» در هیچ روش تولیدی استفاده نشده باشد» — no MI names it as a component or a material. */
export const EnsureNoMiUses = (name: string): Task =>
  Task.where(
    d`#actor ensures no MI uses "${name}"`,
    Ensure.that(
      Question.about(d`the MIs using "${name}"`, async (actor) =>
        (await readTheManufacturingInstructions(actor))
          .filter((mi) =>
            mi.components.some(
              (component) =>
                component.name === name ||
                component.materials.some((material) => material.name === name),
            ),
          )
          .map((mi) => mi.miCode),
      ),
      equals([]),
    ),
  );

/**
 * «مواد اولیه «…» در جز «…» روش تولید «…» با «…» جایگزین شده باشد» — an MI no record uses, edited
 * plainly over HTTP: the composition sent back with the material swapped (the replacement
 * registered first unless it is).
 */
export const ReplaceMaterialOfMi = (
  miCode: string,
  componentName: string,
  materialName: string,
  replacementName: string,
): Task =>
  Task.where(
    d`#actor replaces "${materialName}" of "${componentName}" of MI "${miCode}" with "${replacementName}"`,
    RegisterUnderlyingComponentsAndMaterials(
      asProductComponents([
        { name: componentName, materials: [replacementName] },
      ]),
    ),
    Interaction.where(
      d`#actor sends MI "${miCode}" with "${replacementName}" in place of "${materialName}"`,
      async (actor) => {
        const replacementId = (await readTheCatalog(actor)).materialId(
          replacementName,
        );
        await PatchTheMi(miCode, (mi) => ({
          components: mi.components.map((component) => ({
            componentId: component.componentId,
            materials: component.materials.map((material) => ({
              materialId:
                component.name === componentName &&
                material.name === materialName
                  ? replacementId
                  : material.materialId,
            })),
          })),
        })).performAs(actor);
      },
    ),
    Ensure.that(LastResponse.status(), isLessThan(300)),
  );

/** «روش تولید «…» حذف شده باشد» — deleted over HTTP, as a precondition. */
export const DeleteMiAsAPrecondition = (miCode: string): Task =>
  Task.where(
    d`#actor makes sure MI "${miCode}" is deleted`,
    DeleteMi.viaApiUsing(miCode),
    Ensure.that(LastResponse.status(), isLessThan(300)),
  );
