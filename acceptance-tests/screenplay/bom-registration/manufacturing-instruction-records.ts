import {
  AnswersQuestions,
  CollectsArtifacts,
  d,
  Interaction,
  UsesAbilities,
} from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import { GetRequest, LastResponse, PostRequest, Send } from '@serenity-js/rest';
import { withLatinDigits } from '../common/persian-digits';
import { NewComponentInProduct } from './product-details';

/**
 * The MI, «روش تولید» (design `docs/superpowers/specs/2026-12-07-manufacturing-information-design.md`,
 * contract pinned in `docs/superpowers/plans/2026-12-07-manufacturing-information.md`): one product,
 * a unique MI code, a standard length and the ordered composition — components, each with its
 * materials. Standard BOMs, orders and daily BOMs point at it; a product has none of its own
 * composition any more.
 *
 * `GET manufacturing-instructions` answers `{ items }`, sorted by MI code; `GET …/:id` one read model;
 * `POST` `{ productId, miCode, standardLength, components: [{ componentId, materialIds }] }` → 201
 * read model; `PATCH …/:id` every field optional; `DELETE …/:id` → 204.
 */

export interface MiMaterialLine {
  materialId: string;
  name: string;
}

export interface MiComponentLine {
  componentId: string;
  name: string;
  materials: MiMaterialLine[];
}

export interface ManufacturingInstructionReadModel {
  id: string;
  miCode: string;
  standardLength: number;
  productId: string;
  /** The product's full name. */
  productName: string;
  productCode: string | null;
  /** In stored order. */
  components: MiComponentLine[];
  standardBomCount: number;
  currentStandardBomId: string | null;
  createdAt: string;
  updatedAt: string;
}

/** A recipe as a step states it: components by name, in order, each with its materials by name. */
export interface RecipeLine {
  name: string;
  materials: string[];
}

export type Reader = UsesAbilities & AnswersQuestions & CollectsArtifacts;

/** `GET resource` as `reader`, which must answer 200. */
const read = async <T>(reader: Reader, resource: string): Promise<T> => {
  await Send.a(GetRequest.to(resource)).performAs(reader);
  await Ensure.that(LastResponse.status(), equals(200)).performAs(reader);
  return reader.answer(LastResponse.body<T>());
};

/** «۱۲۳۴» and «1234» are one MI code. */
export const sameMiCode = (a: string, b: string): boolean =>
  withLatinDigits(a) === withLatinDigits(b);

/** Every MI, as `reader` reads them now. */
export const readTheManufacturingInstructions = async (
  reader: UsesAbilities & AnswersQuestions,
): Promise<ManufacturingInstructionReadModel[]> =>
  (
    await read<{ items: ManufacturingInstructionReadModel[] }>(
      reader as Reader,
      'manufacturing-instructions',
    )
  ).items;

/** The MI with `miCode`, or `undefined`. */
export const findTheMiWithCode = (
  mis: ManufacturingInstructionReadModel[],
  miCode: string,
): ManufacturingInstructionReadModel | undefined =>
  mis.find((mi) => sameMiCode(mi.miCode, miCode));

/** The MI with `miCode`, as `reader` reads it now — failing when there is none. */
export const readTheMiWithCode = async (
  reader: UsesAbilities & AnswersQuestions,
  miCode: string,
): Promise<ManufacturingInstructionReadModel> => {
  const mi = findTheMiWithCode(
    await readTheManufacturingInstructions(reader),
    miCode,
  );
  if (!mi) {
    throw new Error(`No MI with code "${miCode}" is registered.`);
  }
  return mi;
};

/** An MI's composition written the way the Gherkin writes it. */
export const recipeOf = (
  mi: Pick<ManufacturingInstructionReadModel, 'components'>,
): RecipeLine[] =>
  mi.components.map((component) => ({
    name: component.name,
    materials: component.materials.map((material) => material.name),
  }));

/** The component order of an MI, «، »-separated, as the Gherkin writes it. */
export const componentOrderOf = (
  mi: Pick<ManufacturingInstructionReadModel, 'components'>,
): string => mi.components.map((component) => component.name).join('، ');

// ---------------------------------------------------------------------------------------------
// The catalog: names a step states resolved to the ids the API takes

interface CatalogEntry {
  id: string;
  name: string;
}

export interface Catalog {
  componentId: (name: string) => string;
  materialId: (name: string) => string;
}

/** The components and materials as `reader` reads them now, looked up by exact name. */
export const readTheCatalog = async (reader: Reader): Promise<Catalog> => {
  const components = await read<CatalogEntry[]>(reader, 'components');
  const materials = await read<CatalogEntry[]>(reader, 'materials');
  const idOf =
    (entries: CatalogEntry[], what: string) =>
    (name: string): string => {
      const found = entries.find((entry) => entry.name === name);
      if (!found) {
        throw new Error(`No ${what} named "${name}" is registered.`);
      }
      return found.id;
    };
  return {
    componentId: idOf(components, 'component'),
    materialId: idOf(materials, 'material'),
  };
};

/** The `components` of an MI request body. */
export const compositionBody = (
  recipe: RecipeLine[],
  catalog: Catalog,
): Array<{ componentId: string; materialIds: string[] }> =>
  recipe.map((component) => ({
    componentId: catalog.componentId(component.name),
    materialIds: component.materials.map((name) => catalog.materialId(name)),
  }));

/** A product's composition as the suite's older steps state it (`NewComponentInProduct`), as a
 * recipe. */
export const asRecipe = (components: NewComponentInProduct[]): RecipeLine[] =>
  components.map((component) => ({
    name: component.name,
    materials: component.materials.map((material) => material.name),
  }));

// ---------------------------------------------------------------------------------------------
// Fresh test data

let sequence = 0;
const nextSequence = (): number => (sequence += 1);

/** A standard length no step names — for an MI registered without one. */
export const freshMiStandardLength = (): number => 300 + nextSequence();

/** An MI code no Gherkin of the suite uses. */
export const freshMiCodeForAnMi = (): string => `MI-X${nextSequence()}`;

// ---------------------------------------------------------------------------------------------
// The registry

export interface RegisteredMi {
  id: string;
  miCode: string;
  productId: string;
  productName: string;
}

/**
 * MIs the suite registered in this scenario, by MI code — so a different actor than the one who
 * registered one can still address it. Keyed by the Latin-digit code. Plain module state, like the
 * product and standard BOM registries; the database is truncated between scenarios, so a stale
 * entry is simply overwritten before it is read.
 */
const registeredMis = new Map<string, RegisteredMi>();
let lastRegisteredMi: RegisteredMi | undefined;

export const rememberRegisteredMi = (mi: RegisteredMi): void => {
  registeredMis.set(withLatinDigits(mi.miCode), mi);
  lastRegisteredMi = mi;
};

export const theMiRegisteredWithCode = (miCode: string): RegisteredMi => {
  const mi = registeredMis.get(withLatinDigits(miCode));
  if (!mi) {
    throw new Error(
      `No MI with code "${miCode}" has been registered yet in this scenario.`,
    );
  }
  return mi;
};

export const theLastRegisteredMi = (): RegisteredMi => {
  if (!lastRegisteredMi) {
    throw new Error('No MI has been registered yet in this scenario.');
  }
  return lastRegisteredMi;
};

/**
 * The composition a step gave a product before products lost theirs: the suite's older fixtures
 * still say «محصول … با جز … از مواد اولیه …», and the MI registered for that product later (the
 * standard BOM funnel, `register-standard-bom.ts`) is made of it. Keyed by product id, which never
 * repeats, so nothing needs resetting.
 */
const intendedRecipes = new Map<string, RecipeLine[]>();

export const rememberTheIntendedRecipeOf = (
  productId: string,
  recipe: RecipeLine[],
): void => {
  if (recipe.length > 0) {
    intendedRecipes.set(productId, recipe);
  }
};

export const theIntendedRecipeOf = (
  productId: string,
): RecipeLine[] | undefined => intendedRecipes.get(productId);

// ---------------------------------------------------------------------------------------------
// Registering over the API

export interface MiDraft {
  miCode: string;
  product: { id: string; name: string };
  standardLength: number;
  recipe: RecipeLine[];
}

/** `POST manufacturing-instructions` for `draft`, the names resolved first; no expectation on the
 * answer. */
export const PostTheMi = (draft: MiDraft): Interaction =>
  Interaction.where(
    d`#actor posts MI "${draft.miCode}" for product "${draft.product.name}"`,
    async (actor) => {
      const catalog = await readTheCatalog(actor);
      await Send.a(
        PostRequest.to('manufacturing-instructions').with({
          productId: draft.product.id,
          miCode: draft.miCode,
          standardLength: draft.standardLength,
          components: compositionBody(draft.recipe, catalog),
        }),
      ).performAs(actor);
    },
  );

/** The MI the last `POST manufacturing-instructions` registered (201 checked), remembered. */
export const RememberTheRegisteredMi = (draft: MiDraft): Interaction =>
  Interaction.where(d`#actor remembers MI "${draft.miCode}"`, async (actor) => {
    await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
    const body = await actor.answer(
      LastResponse.body<ManufacturingInstructionReadModel>(),
    );
    rememberRegisteredMi({
      id: body.id,
      miCode: body.miCode ?? withLatinDigits(draft.miCode),
      productId: draft.product.id,
      productName: draft.product.name,
    });
  });

/** An MI already registered, remembered under its code. */
export const rememberTheMi = (
  mi: ManufacturingInstructionReadModel,
): RegisteredMi => {
  const registered = {
    id: mi.id,
    miCode: mi.miCode,
    productId: mi.productId,
    productName: mi.productName,
  };
  rememberRegisteredMi(registered);
  return registered;
};

// ---------------------------------------------------------------------------------------------
// MIs a scenario declares to have no standard BOM

/**
 * The MI codes a scenario said have no standard BOM («برای روش تولید «…» هیچ آنالیز استانداردی ثبت
 * نشده باشد», «آنالیز استاندارد «…» ثبت و سپس حذف شده باشد»). Every older precondition that needs an
 * MI code usable by an order or a daily BOM registers a standard BOM for it unless the MI has one
 * (`register-standard-bom.ts#RegisterStandardBomWithMiCodeUnlessRegistered`) — except for these,
 * whose daily BOMs must stay unpinned. Reset before every scenario (`support/hooks.ts`).
 */
const declaredWithoutStandardBom = new Set<string>();

export const declareTheMiHasNoStandardBom = (miCode: string): void => {
  declaredWithoutStandardBom.add(withLatinDigits(miCode));
};

export const isDeclaredWithoutStandardBom = (miCode: string): boolean =>
  declaredWithoutStandardBom.has(withLatinDigits(miCode));

/** A standard BOM a scenario registers for the MI later lifts the declaration. */
export const liftTheNoStandardBomDeclaration = (miCode: string): void => {
  declaredWithoutStandardBom.delete(withLatinDigits(miCode));
};

export const forgetTheMiDeclarations = (): void => {
  declaredWithoutStandardBom.clear();
};
