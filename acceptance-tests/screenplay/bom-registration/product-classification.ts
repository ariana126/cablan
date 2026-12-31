import {
  Activity,
  Actor,
  actorCalled,
  actorInTheSpotlight,
  d,
  Interaction,
  Question,
  Task,
} from '@serenity-js/core';
import { Ensure, equals, isLessThan } from '@serenity-js/assertions';
import {
  DeleteRequest,
  LastResponse,
  PatchRequest,
  PostRequest,
  Send,
} from '@serenity-js/rest';
import {
  behindTheScenesAsTheSystemAdmin,
  performAsTheSystemAdmin,
} from '../common/observer';
import { LogInAsPersonaUnlessLoggedIn } from '../common/personas';
import {
  EnsureProblemDetail,
  ProblemDetailBody,
  problemTypeFor,
} from '../common/problem-detail';
import { triedThrough } from '../common/refusal-door-context';
import { PatchTheMi } from './manufacturing-instruction';
import { withTheCorrectionApplied } from '../common/correction-confirmation';
import {
  AllowedValue,
  AllowedValueList,
  allowedValuesRequest,
  ChosenValue,
  ensureAttribute,
  ensureValues,
  ProductFamilySummary,
  readAttributes,
  readFamilies,
  registerProductRequest,
  theBranchAt,
  theFamilyNamed,
  theListFor,
  theNamed,
} from './product-classification-records';
import { swapped } from './product-classification-form';
import {
  freshProductDetails,
  NewProductDetails,
  ProductNaming,
  theProductRegisteredWithName,
} from './product-details';
import {
  folderAt,
  readFolders,
  Reader,
  readProducts,
} from './product-folder-records';
import { isTheProductNamed, pathOfTheFolder, segmentsOf } from './product-path';
import {
  aimTheAttemptAt,
  byId,
  EnsureTheAttemptWasRefusedWith,
  ensuring,
  NoteTheProductTree,
  speakOfTheNotedProduct,
  theNotedProduct,
  theNotedTree,
} from './product-tree';
import { RegisterProductAndRememberIt } from './register-product';

/**
 * product-classification.feature over the API: the «تلاش …» attempts and every fact it states about
 * families, attributes and allowed values. The plain-voiced changes are
 * `product-classification-form.ts`'s; facts about products and folders are `product-tree.ts`'s.
 */

// ---------------------------------------------------------------------------------------------
// Attempts

/**
 * Every «تلاش …» of the product tree and its classification goes over the API. Everything is noted
 * first, as the System Admin; the actor is logged in unless they are, since product-classification's
 * Background logs nobody in; and the attempt's own step checks the answer is one of `answers`.
 */
export const attemptOnTheProductTree = async (
  actorName: string,
  attempt: Activity,
  // 403 for the role, 409 for a rule of the tree. A 400 is expected only where the attempt is an
  // invalid value; anywhere else it would mean the request itself was wrong.
  answers: number[] = [403, 409],
): Promise<void> => {
  await performAsTheSystemAdmin(NoteTheProductTree());
  triedThrough('api');
  // Provisioning a persona borrows یاشار, so the spotlight is put back on the actor.
  await actorCalled(actorName).attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actorName),
  );
  await actorCalled(actorName).attemptsTo(
    attempt,
    EnsureTheAttemptWasRefusedWith(answers),
  );
};

type ProductTreeRequest =
  | PostRequest
  | PatchRequest
  | DeleteRequest
  | ReturnType<typeof allowedValuesRequest>;

/** The request `prepare` builds from what the System Admin reads — the refused roles may not read
 * the ids — sent by the actor. */
export const sendingAsPrepared = (
  description: string,
  prepare: (admin: Reader) => ProductTreeRequest | Promise<ProductTreeRequest>,
): Interaction =>
  Interaction.where(description, async (actor) => {
    const request = await behindTheScenesAsTheSystemAdmin(async (admin) =>
      prepare(admin),
    );
    await Send.a(request).performAs(actor);
  });

export interface AttemptedProduct {
  family: string;
  /** By attribute name; one left out is not sent. */
  values: Record<string, string>;
  naming: ProductNaming;
  name?: string;
}

/** Exactly the values an attempt states, in the family's tree order. A value no attribute has yet
 * («آلومینیوم») is registered on its attribute first and allowed nowhere, so the refusal is about the
 * branch. */
export const theChoicesStated = async (
  admin: Reader,
  family: ProductFamilySummary,
  values: Record<string, string>,
): Promise<ChosenValue[]> => {
  const chosen: ChosenValue[] = [];
  for (const attribute of family.attributes) {
    const value = values[attribute.name];
    if (value !== undefined) {
      const [valueId] = await ensureValues(admin, attribute.id, [value]);
      chosen.push({
        attributeId: attribute.id,
        attributeName: attribute.name,
        valueId,
        name: value,
        showInName: true,
      });
    }
  }
  if (chosen.length !== Object.keys(values).length) {
    throw new Error(
      `"${family.name}" does not have every attribute of ${Object.keys(values).join('، ')}.`,
    );
  }
  return chosen;
};

/** `POST products` with exactly what the step states. */
export const AttemptToRegisterProductInFamily = ({
  family: familyName,
  values,
  naming,
  name = '',
}: AttemptedProduct): Interaction =>
  sendingAsPrepared(
    d`#actor attempts to register a product in family "${familyName}" with ${values} (via API)`,
    async (admin) => {
      const family = await theFamilyNamed(admin, familyName);
      const chosen = await theChoicesStated(admin, family, values);
      aimTheAttemptAt(
        await theDeepestFolderAlong(admin, [
          familyName,
          ...chosen.map((value) => value.name),
        ]),
      );
      return registerProductRequest({ family, values: chosen, naming }, name);
    },
  );

/** Where a product whose path is `segments` would first need room: in the last of its folders there
 * already is. */
const theDeepestFolderAlong = async (
  admin: Reader,
  segments: string[],
): Promise<string | null> => {
  const folders = await readFolders(admin);
  for (let length = segments.length; length > 0; length -= 1) {
    const folder = folderAt(folders, segments.slice(0, length).join(' › '));
    if (folder) {
      return folder.id;
    }
  }
  return null;
};

/** The list, in whichever family, that allows a value named `value`, and that value in it. */
const theListAllowing = async (
  admin: Reader,
  value: string,
): Promise<{
  family: ProductFamilySummary;
  list: AllowedValueList;
  allowed: AllowedValue;
}> => {
  const matches = (await readFamilies(admin)).flatMap((family) =>
    family.allowedValues.flatMap((list) =>
      list.values
        .filter(({ name }) => name === value)
        .map((allowed) => ({ family, list, allowed })),
    ),
  );
  if (matches.length !== 1) {
    throw new Error(`"${value}" is allowed in ${matches.length} lists, not 1.`);
  }
  return matches[0];
};

/** A change is sent already confirmed: were the rule missing, it would be applied, and the facts
 * that follow would say so. */
const confirmed = { confirmed: true };

export const AttemptToChangeTheClassification = {
  /** «… خانواده «…» را تعریف کند» — of one attribute there is, so that only the name or the role can
   * be refused. */
  defineFamily: (name: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to define product family "${name}" (via API)`,
      async (admin) =>
        PostRequest.to('product-families').with({
          name,
          attributeIds: [(await readAttributes(admin))[0].id],
        }),
    ),

  /** «… ویژگی «…» را تعریف کند» */
  defineAttribute: (name: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to define product attribute "${name}" (via API)`,
      () => PostRequest.to('product-attributes').with({ name }),
    ),

  /** «… مقداری برای ویژگی «…» با نام «…» را تعریف کند» */
  defineValue: (attribute: string, name: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to define value "${name}" of "${attribute}" (via API)`,
      async (admin) => {
        const { id } = theNamed(
          await readAttributes(admin),
          attribute,
          'product attribute',
        );
        return PostRequest.to(`product-attributes/${id}/values`).with({ name });
      },
    ),

  /** «… مقدار «0.60» را به مقادیر «مقطع هادی» در شاخه «کابل شبکه › مس» اضافه کند» */
  allowValue: (
    value: string,
    attribute: string,
    branchPath: string,
  ): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to allow "${value}" in "${branchPath}" (via API)`,
      async (admin) => {
        const { family, valueIds, list } = await theListAt(
          admin,
          branchPath,
          attribute,
        );
        const { id: valueId } = theNamed(
          theNamed(await readAttributes(admin), attribute, 'product attribute')
            .values,
          value,
          `value of "${attribute}"`,
        );
        return allowedValuesRequest(
          family,
          { attributeId: list.attributeId, branch: branchOf(valueIds) },
          [...list.values, { valueId, showInName: true }],
        );
      },
    ),

  /** «… مقدار «0.45» را از شاخه «کابل شبکه › مس» حذف کند» */
  disallowValue: (value: string, branchPath: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to remove "${value}" from "${branchPath}" (via API)`,
      async (admin) => {
        const { family, valueIds, list } = await theListAt(admin, branchPath);
        theNamed(list.values, value, `value allowed in "${branchPath}"`);
        return allowedValuesRequest(
          family,
          { attributeId: list.attributeId, branch: branchOf(valueIds) },
          list.values.filter(({ name }) => name !== value),
          confirmed,
        );
      },
    ),

  /** «… تعیین کند که مقدار «…» در نام نیاید» */
  hideFromNames: (value: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to keep "${value}" out of product names (via API)`,
      async (admin) => {
        const { family, list, allowed } = await theListAllowing(admin, value);
        return allowedValuesRequest(
          family,
          list,
          list.values.map((candidate) =>
            candidate.valueId === allowed.valueId
              ? { ...candidate, showInName: false }
              : candidate,
          ),
          confirmed,
        );
      },
    ),

  /** «… نام مقدار «…» را به «…» تغییر دهد» */
  renameValue: (value: string, newName: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to rename value "${value}" to "${newName}" (via API)`,
      async (admin) => {
        const { list, allowed } = await theListAllowing(admin, value);
        return PatchRequest.to(
          `product-attributes/${list.attributeId}/values/${allowed.valueId}`,
        ).with({ name: newName, ...confirmed });
      },
    ),

  /** «… جای «…» و «…» را در درخت «…» عوض کند» */
  swapInTheTree: (
    first: string,
    second: string,
    familyName: string,
  ): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to swap "${first}" and "${second}" in the tree of "${familyName}" (via API)`,
      async (admin) => {
        const family = await theFamilyNamed(admin, familyName);
        const idOf = (attribute: string) =>
          theNamed(family.attributes, attribute, 'family attribute').id;
        return PatchRequest.to(`product-families/${family.id}`).with({
          treeOrder: swapped(
            family.attributes.map(({ id }) => id),
            idOf(first),
            idOf(second),
          ),
          ...confirmed,
        });
      },
    ),

  /** «… ویژگی «…» را … به «…» اضافه کند», its value given for every product of the family, or for
   * those named `onlyFor`. */
  addAttribute: (
    familyName: string,
    attribute: string,
    value: string,
    onlyFor?: string[],
  ): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to add "${attribute}" to family "${familyName}" (via API)`,
      async (admin) => {
        const family = await theFamilyNamed(admin, familyName);
        const { id: attributeId, values } = theNamed(
          await readAttributes(admin),
          attribute,
          'product attribute',
        );
        const { id: valueId } = theNamed(
          values,
          value,
          `value of "${attribute}"`,
        );
        const products = (await readProducts(admin)).filter(
          (product) =>
            product.familyId === family.id &&
            (onlyFor === undefined ||
              onlyFor.some((name) => isTheProductNamed(product, name))),
        );
        return PostRequest.to(`product-families/${family.id}/attributes`).with({
          attributeId,
          values: [{ valueId, showInName: false }],
          productValues: products.map(({ id }) => ({ productId: id, valueId })),
          ...confirmed,
        });
      },
    ),

  /** «… ویژگی «…» را از «…» بردارد» */
  removeAttribute: (attribute: string, familyName: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to remove "${attribute}" from family "${familyName}" (via API)`,
      async (admin) => {
        const family = await theFamilyNamed(admin, familyName);
        const { id } = theNamed(
          family.attributes,
          attribute,
          'family attribute',
        );
        return DeleteRequest.to(
          `product-families/${family.id}/attributes/${id}`,
        );
      },
    ),
};

const branchOf = (valueIds: string[]): string[] | null =>
  valueIds.length === 0 ? null : valueIds;

/** What the attribute after `branchPath` may be there — `attribute`, where the step names it. */
const theListAt = async (
  actor: Reader,
  branchPath: string,
  attribute?: string,
) => {
  const { family, valueIds, nextAttribute } = await theBranchAt(
    actor,
    branchPath,
  );
  const name = family.attributes[nextAttribute]?.name;
  if (name === undefined || (attribute !== undefined && attribute !== name)) {
    throw new Error(
      `"${branchPath}" is followed by "${name}", not "${attribute}".`,
    );
  }
  const list = theListFor(family, nextAttribute, valueIds);
  if (!list) {
    throw new Error(`"${branchPath}" allows no value of "${name}".`);
  }
  return { family, valueIds, list };
};

/**
 * «ویژگی های محصول ثبت شده تغییر نمی کند» and «هیچ کس پوشه را دستی نمی سازد …»: the doors the
 * classification removed, tried as they were — the one place in the suite that still knows them. A
 * route that is gone answers 404, a body property that is gone 400.
 */
export const AttemptThroughARemovedDoor = {
  /** «… جنس هادی محصول «…» را به «CCA» تغییر دهد» */
  changeTheAttributeOfProduct: (
    fullName: string,
    attribute: string,
    value: string,
  ): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to change "${attribute}" of product "${fullName}" to "${value}" (via API)`,
      async (admin) => {
        speakOfTheNotedProduct(fullName);
        const product = theNotedProduct(fullName);
        const { id: valueId } = theNamed(
          theNamed(await readAttributes(admin), attribute, 'product attribute')
            .values,
          value,
          `value of "${attribute}"`,
        );
        return PatchRequest.to(`products/${product.id}`).with({
          values: product.attributes.map((current) => ({
            attributeId: current.attributeId,
            valueId:
              current.attributeName === attribute ? valueId : current.valueId,
          })),
        });
      },
    ),

  /** «… پوشه «…» را در پوشه «…» بسازد» */
  makeFolder: (name: string, parentPath: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to make folder "${name}" in "${parentPath}" (via API)`,
      () =>
        PostRequest.to('product-folders').with({
          name,
          parentId: theNotedFolderId(parentPath),
        }),
    ),

  /** «… پوشه «…» را به پوشه «…» منتقل کند» */
  moveFolder: (path: string, destinationPath: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to move folder "${path}" to "${destinationPath}" (via API)`,
      () =>
        PostRequest.to(`product-folders/${theNotedFolderId(path)}/move`).with({
          parentId: theNotedFolderId(destinationPath),
        }),
    ),

  /** «… محصول «…» را به پوشه «…» منتقل کند» */
  moveProduct: (fullName: string, destinationPath: string): Interaction =>
    sendingAsPrepared(
      d`#actor attempts to move product "${fullName}" to "${destinationPath}" (via API)`,
      () =>
        PatchRequest.to(`products/${theNotedProduct(fullName).id}`).with({
          folderId: theNotedFolderId(destinationPath),
        }),
    ),
};

const theNotedFolderId = (path: string): string => {
  const folder = folderAt(theNotedTree().folders, path);
  if (!folder) {
    throw new Error(`No folder was at "${path}" before the attempt.`);
  }
  return folder.id;
};

// ---------------------------------------------------------------------------------------------
// Preconditions

/** A folder there is nothing in yet, made by registering a product there — the destination of an
 * attempted move has to exist for the move to be what is refused. */
export const EnsureTheFolderIsThere = (path: string): Interaction =>
  Interaction.where(
    d`#actor makes sure folder "${path}" is in the tree`,
    async (actor) => {
      if (!folderAt(await readFolders(actor), path)) {
        await RegisterProductAndRememberIt(
          freshProductDetails({ name: '', components: [], folder: path }),
        ).performAs(actor as Actor);
      }
    },
  );

/** Attribute `attribute`, with `values` — used by no family yet. */
export const RegisterTheAttribute = (
  attribute: string,
  values: string[],
): Interaction =>
  Interaction.where(
    d`#actor registers product attribute "${attribute}" with values ${values}`,
    async (actor) => {
      await ensureValues(
        actor,
        await ensureAttribute(actor, attribute),
        values,
      );
    },
  );

/** «یاشار محصول روش تولید «…» را به «…» تغییر داده و اعمال آن … را تایید کرده باشد» */
export const GiveTheMiAnotherProduct = (
  miCode: string,
  fullName: string,
): Task =>
  Task.where(
    d`#actor has given MI "${miCode}" product "${fullName}" (via API)`,
    PatchTheMi(miCode, () =>
      withTheCorrectionApplied({
        productId: theProductRegisteredWithName(fullName).id,
      }),
    ),
    Ensure.that(LastResponse.status(), isLessThan(300)),
  );

/** «هیچ محصولی در خانواده «…» (با مقطع هادی «…») ثبت نشده باشد» — checked, not arranged. */
export const EnsureNoProductIsIn = (
  branchPath: string,
  attribute?: { name: string; value: string },
): Interaction =>
  Interaction.where(
    d`#actor ensures no product is in "${branchPath}"`,
    async (actor) => {
      const folders = await readFolders(actor);
      const segments = segmentsOf(branchPath);
      await ensuring(
        actor,
        d`the products in "${branchPath}"`,
        (await readProducts(actor))
          .filter(({ folderId }) => {
            const path = segmentsOf(pathOfTheFolder(folders, folderId));
            return segments.every((name, at) => path[at] === name);
          })
          .filter(
            ({ attributes }) =>
              attribute === undefined ||
              attributes.some(
                ({ attributeName, valueName }) =>
                  attributeName === attribute.name &&
                  valueName === attribute.value,
              ),
          )
          .map(({ fullName }) => fullName),
        [],
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// Facts about the classification

/** «ساختار طبقه بندی محصولات تغییر نکرده باشد» */
export const EnsureTheClassificationIsUnchanged = (): Interaction =>
  Interaction.where(
    '#actor ensures the product classification is unchanged',
    async (actor) => {
      const { families, attributes } = theNotedTree();
      await ensuring(
        actor,
        'every family and attribute, by id',
        {
          families: byId(await readFamilies(actor)),
          attributes: byId(await readAttributes(actor)),
        },
        { families: byId(families), attributes: byId(attributes) },
      );
    },
  );

/** «ساختار خانواده «…» … تغییر نکرده باشد» — its attributes, their order, its allowed values and
 * which show in names. */
export const EnsureTheFamilyIsUnchanged = (name: string): Interaction =>
  Interaction.where(
    d`#actor ensures family "${name}" is unchanged`,
    async (actor) =>
      ensuring(
        actor,
        d`family "${name}"`,
        await theFamilyNamed(actor, name),
        theNamed(theNotedTree().families, name, 'noted product family'),
      ),
  );

/** «خانواده «…» در سیستم ثبت شده باشد» */
export const EnsureTheFamilyIsRegistered = (name: string): Interaction =>
  Interaction.where(
    d`#actor ensures family "${name}" is registered`,
    async (actor) =>
      ensuring(
        actor,
        d`the number of families named "${name}"`,
        (await readFamilies(actor)).filter((family) => family.name === name)
          .length,
        1,
      ),
  );

/** «ویژگی های «…» «…» باشند» — in tree order. */
export const EnsureTheFamilyHasAttributes = (
  family: string,
  attributes: string[],
): Interaction =>
  Interaction.where(
    d`#actor ensures the attributes of "${family}" are ${attributes}`,
    async (actor) =>
      ensuring(
        actor,
        d`the attributes of "${family}"`,
        (await theFamilyNamed(actor, family)).attributes.map(
          ({ name }) => name,
        ),
        attributes,
      ),
  );

/** «… همچنان از ویژگی های «…» باشد» (`is`), «ویژگی «…» به «…» اضافه نشده باشد» (not). */
export const EnsureWhetherTheFamilyHasAttribute = (
  family: string,
  attribute: string,
  is: boolean,
): Interaction =>
  Interaction.where(
    d`#actor ensures whether "${attribute}" is an attribute of "${family}"`,
    async (actor) =>
      ensuring(
        actor,
        d`whether "${family}" has "${attribute}"`,
        (await theFamilyNamed(actor, family)).attributes.some(
          ({ name }) => name === attribute,
        ),
        is,
      ),
  );

/** «مقادیر مجاز «…» در شاخه «…» «…» باشند», as an outcome. */
export const EnsureTheBranchAllowsExactly = (
  attribute: string,
  branchPath: string,
  values: string[],
): Interaction =>
  Interaction.where(
    d`#actor ensures "${branchPath}" allows ${values}`,
    async (actor) =>
      ensuring(
        actor,
        d`the values of "${attribute}" allowed in "${branchPath}"`,
        (await theListAt(actor, branchPath, attribute)).list.values
          .map(({ name }) => name)
          .sort(),
        [...values].sort(),
      ),
  );

/** ««0.45» همچنان از مقادیر مجاز «…» در شاخه «…» باشد» */
export const EnsureTheBranchStillAllows = (
  value: string,
  attribute: string,
  branchPath: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures "${branchPath}" still allows "${value}"`,
    async (actor) =>
      ensuring(
        actor,
        d`whether "${branchPath}" allows "${value}"`,
        (await theListAt(actor, branchPath, attribute)).list.values.some(
          ({ name }) => name === value,
        ),
        true,
      ),
  );

/** «نام مقدار «…» تغییر نکرده باشد» — the value that had that name when noted still has it. */
export const EnsureTheValueKeepsItsName = (name: string): Interaction =>
  Interaction.where(
    d`#actor ensures value "${name}" keeps its name`,
    async (actor) => {
      const valuesOf = (attributes: Array<{ values: AllValues }>) =>
        attributes.flatMap(({ values }) => values);
      const noted = theNamed(
        valuesOf(theNotedTree().attributes),
        name,
        'noted value',
      );
      await ensuring(
        actor,
        d`the name of the value that was "${name}"`,
        valuesOf(await readAttributes(actor)).find(({ id }) => id === noted.id)
          ?.name,
        name,
      );
    },
  );

type AllValues = Array<{ id: string; name: string }>;

/** ««ترکیبی» همچنان در نام محصولات بیاید» — the family still shows it, and no product was renamed. */
export const EnsureTheValueStillShowsInNames = (value: string): Interaction =>
  Interaction.where(
    d`#actor ensures "${value}" still shows in product names`,
    async (actor) => {
      const namesOf = (products: Array<{ id: string; fullName: string }>) =>
        byId(products).map(({ fullName }) => fullName);
      await ensuring(
        actor,
        d`whether "${value}" shows in names, and the products' names`,
        {
          shown: (await theListAllowing(actor, value)).allowed.showInName,
          names: namesOf(await readProducts(actor)),
        },
        { shown: true, names: namesOf(theNotedTree().products) },
      );
    },
  );

/** «مقطع هادی هر دو محصول مقدار «…» از یک ویژگی واحد «…» باشد» — the scenario's two products. */
export const EnsureBothProductsShareTheValue = (
  attribute: string,
  value: string,
): Interaction =>
  Interaction.where(
    d`#actor ensures both products have "${value}" of one attribute "${attribute}"`,
    async (actor) => {
      const { id: attributeId, values } = theNamed(
        await readAttributes(actor),
        attribute,
        'product attribute',
      );
      const { id: valueId } = theNamed(values, value, `value of ${attribute}`);
      await ensuring(
        actor,
        d`the "${attribute}" of every product`,
        (await readProducts(actor)).map(({ attributes }) => {
          const its = attributes.find(
            ({ attributeName }) => attributeName === attribute,
          );
          return { attributeId: its?.attributeId, valueId: its?.valueId };
        }),
        [
          { attributeId, valueId },
          { attributeId, valueId },
        ],
      );
    },
  );

/** ««0.52» در مسیر محصول «کابل شبکه» سطح دوم … زیر خانواده باشد» — `level` folders below the
 * family's. */
export const EnsureTheValueIsAtLevel = (
  value: string,
  familyName: string,
  level: number,
): Interaction =>
  Interaction.where(
    d`#actor ensures "${value}" is at level ${level} below family "${familyName}"`,
    async (actor) => {
      const folders = await readFolders(actor);
      await ensuring(
        actor,
        d`level ${level} of the path of each product of "${familyName}"`,
        (await readProducts(actor))
          .filter((product) => product.familyName === familyName)
          .map(
            ({ folderId }) =>
              segmentsOf(pathOfTheFolder(folders, folderId))[level],
          ),
        [value],
      );
    },
  );

// ---------------------------------------------------------------------------------------------
// What the actor was told

/** The problem's own members, by name. */
const EnsureToldOf = (
  status: number,
  slug: string,
  members: Record<string, unknown>,
): Task =>
  Task.where(
    d`#actor ensures they were told "${slug}" of ${members}`,
    EnsureProblemDetail(status, slug),
    Ensure.that(
      Question.about('what the refusal names', async (actor) => {
        const body = await actor.answer(
          LastResponse.body<ProblemDetailBody & Record<string, unknown>>(),
        );
        return Object.fromEntries(
          Object.keys(members).map((member) => [
            member,
            sortedIfAList(body[member]),
          ]),
        );
      }),
      equals(
        Object.fromEntries(
          Object.entries(members).map(([member, value]) => [
            member,
            sortedIfAList(value),
          ]),
        ),
      ),
    ),
  );

const sortedIfAList = (value: unknown): unknown =>
  Array.isArray(value) ? [...(value as unknown[])].sort() : value;

/** «پیغام خطای مجاز نبودن مقدار «…» در این شاخه نشان داده شود» */
export const EnsureToldTheValueIsNotAllowed = (valueName: string): Task =>
  EnsureToldOf(400, 'product-attribute-value-not-allowed', { valueName });

/** «پیغام خطای خالی بودن ویژگی «…» نشان داده شود» */
export const EnsureToldTheAttributeIsMissing = (attributeName: string): Task =>
  EnsureToldOf(400, 'product-attribute-value-missing', { attributeName });

/** «به او گفته شود که محصولات «…» و «…» هم نام می شوند» */
export const EnsureToldTheProductsWouldShareAName = (
  products: string[],
): Task => EnsureToldOf(409, 'product-full-names-clash', { products });

/** «به او گفته شود که مقدار «…» برای محصول «…» تعیین نشده است» */
export const EnsureToldTheProductLacksAValue = (
  attributeName: string,
  product: string,
): Task =>
  EnsureToldOf(409, 'product-family-attribute-values-missing', {
    attributeName,
    products: [product],
  });

/**
 * «هیچ محصول جدیدی ثبت نشده باشد»: the registration was refused for a rule — the outline whose other
 * row succeeds cannot have its attempt's own step say so. A `validation-error` would mean the
 * request was wrong, not that the product was.
 */
export const EnsureTheRegistrationWasRefused = (): Interaction =>
  Interaction.where(
    '#actor ensures the registration was refused for a rule',
    async (actor) => {
      const status = await actor.answer(LastResponse.status());
      const body = await actor.answer(LastResponse.body<ProblemDetailBody>());
      const refused =
        status === 403 ||
        status === 409 ||
        (status === 400 &&
          [
            'product-attribute-value-missing',
            'product-attribute-value-not-allowed',
          ].some((slug) => body.type === problemTypeFor(slug)));
      await Ensure.that(
        Question.about(
          `whether the answer, ${status} ${body.type}, refuses the product`,
          () => refused,
        ),
        equals(true),
      ).performAs(actor);
    },
  );

/** «محصول «…» ثبت شده باشد» after an attempt: it was accepted. */
export const EnsureTheRegistrationWasAccepted = (): Task =>
  Task.where(
    '#actor ensures the registration was accepted',
    Ensure.that(LastResponse.status(), equals(201)),
  );

/** The details of a registration in the browser, classified as the step says. */
export const theProductToRegister = (
  details: Pick<NewProductDetails, 'name' | 'naming' | 'classification'>,
): NewProductDetails => ({ components: [], ...details });

/** Who the following bare `Then`s speak about — logged in, unless they are. */
export const whoIsLoggedIn = async (actorName: string) => {
  await actorCalled(actorName).attemptsTo(
    LogInAsPersonaUnlessLoggedIn(actorName),
  );
  actorCalled(actorName);
  return actorInTheSpotlight();
};
