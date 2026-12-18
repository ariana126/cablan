import { d, Interaction } from '@serenity-js/core';
import { Ensure, equals } from '@serenity-js/assertions';
import {
  LastResponse,
  PatchRequest,
  PostRequest,
  PutRequest,
  Send,
} from '@serenity-js/rest';
import { behindTheScenesAsTheSystemAdmin } from '../common/observer';
import { withLatinDigits } from '../common/persian-digits';
import { NewProductDetails, ProductNaming } from './product-details';
import { read, Reader } from './product-folder-records';
import { sameTreeText, segmentsOf } from './product-path';

/**
 * Product families, their attributes and the values each branch allows, as the API keeps them
 * (`docs/superpowers/plans/2026-12-15-product-classification.md`, Contract) — and the one place that
 * works out which family and values a fixture's product takes (`theClassificationOf`).
 *
 * Everything here looks at the system, never at what an earlier step remembered: the database is
 * emptied before every scenario, this module is not.
 */

export interface ProductAttributeSummary {
  id: string;
  name: string;
  values: Array<{ id: string; name: string }>;
}

export interface AllowedValue {
  valueId: string;
  name: string;
  showInName: boolean;
}

export interface AllowedValueList {
  attributeId: string;
  /** The value ids of every earlier attribute; null for a list that holds in every branch. */
  branch: string[] | null;
  values: AllowedValue[];
}

export interface ProductFamilySummary {
  id: string;
  name: string;
  productCount: number;
  /** In tree order. */
  attributes: Array<{ id: string; name: string }>;
  /** Attribute ids. */
  nameOrder: string[];
  allowedValues: AllowedValueList[];
}

export const readFamilies = (actor: Reader): Promise<ProductFamilySummary[]> =>
  read<ProductFamilySummary[]>(actor, 'product-families');

export const readAttributes = (
  actor: Reader,
): Promise<ProductAttributeSummary[]> =>
  read<ProductAttributeSummary[]>(actor, 'product-attributes');

/** A name typed with Persian digits is stored with Latin ones, so both find it. */
const sameName = (a: string, b: string): boolean =>
  withLatinDigits(a.trim()) === withLatinDigits(b.trim());

export const theNamed = <T extends { name: string }>(
  records: T[],
  name: string,
  what: string,
): T => {
  const record = records.find((candidate) => sameName(candidate.name, name));
  if (!record) {
    throw new Error(`No ${what} named "${name}" is registered.`);
  }
  return record;
};

export const theFamilyNamed = async (
  actor: Reader,
  name: string,
): Promise<ProductFamilySummary> =>
  theNamed(await readFamilies(actor), name, 'product family');

// ---------------------------------------------------------------------------------------------
// What a family allows

const sameBranch = (a: string[] | null, b: string[]): boolean =>
  a !== null && a.length === b.length && a.every((id, at) => id === b[at]);

/** The list that says what `family`'s attribute number `at` may be after `earlier` (value ids): the
 * branch's own, or else the one for every branch. */
export const theListFor = (
  family: ProductFamilySummary,
  at: number,
  earlier: string[],
): AllowedValueList | undefined => {
  const lists = family.allowedValues.filter(
    ({ attributeId }) => attributeId === family.attributes[at].id,
  );
  return (
    lists.find(({ branch }) => sameBranch(branch, earlier)) ??
    lists.find(({ branch }) => branch === null)
  );
};

/** Every value `family` allows for attribute number `at` in some branch, each once. */
const valuesAnywhere = (
  family: ProductFamilySummary,
  at: number,
): AllowedValue[] => {
  const byId = new Map<string, AllowedValue>();
  family.allowedValues
    .filter(({ attributeId }) => attributeId === family.attributes[at].id)
    .flatMap(({ values }) => values)
    .forEach((value) => byId.set(value.valueId, value));
  return [...byId.values()];
};

/** The branch a path names («کابل شبکه › مس › 0.52»): its family, the value ids along it, and the
 * attribute that comes next. */
export const theBranchAt = async (actor: Reader, path: string) => {
  const [familyName, ...valueNames] = segmentsOf(path);
  const family = await theFamilyNamed(actor, familyName);
  const valueIds = valueNames.map(
    (name, at) =>
      theNamed(valuesAnywhere(family, at), name, `value in "${path}"`).valueId,
  );
  return { family, valueIds, nextAttribute: valueNames.length };
};

// ---------------------------------------------------------------------------------------------
// Writes — each must succeed

const created = async (
  actor: Reader,
  resource: string,
  body: object,
): Promise<string> => {
  await Send.a(PostRequest.to(resource).with(body)).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(201)).performAs(actor);
  return (await actor.answer(LastResponse.body<{ id: string }>())).id;
};

const saved = async (
  actor: Reader,
  request: PatchRequest | PutRequest,
): Promise<void> => {
  await Send.a(request).performAs(actor);
  await Ensure.that(LastResponse.status(), equals(204)).performAs(actor);
};

/** The id of attribute `name`, registered unless it is. */
export const ensureAttribute = async (
  actor: Reader,
  name: string,
): Promise<string> =>
  (await readAttributes(actor)).find((attribute) =>
    sameName(attribute.name, name),
  )?.id ?? created(actor, 'product-attributes', { name });

/** The ids of the values `names` of attribute `attributeId`, each registered unless it is. */
export const ensureValues = async (
  actor: Reader,
  attributeId: string,
  names: string[],
): Promise<string[]> => {
  const known =
    (await readAttributes(actor)).find(({ id }) => id === attributeId)
      ?.values ?? [];
  const ids: string[] = [];
  for (const name of names) {
    ids.push(
      known.find((value) => sameName(value.name, name))?.id ??
        (await created(actor, `product-attributes/${attributeId}/values`, {
          name,
        })),
    );
  }
  return ids;
};

/** The family `name` with `attributes` in tree order, registered. */
export const defineFamily = async (
  actor: Reader,
  name: string,
  attributes: string[],
): Promise<void> => {
  const attributeIds: string[] = [];
  for (const attribute of attributes) {
    attributeIds.push(await ensureAttribute(actor, attribute));
  }
  await created(actor, 'product-families', { name, attributeIds });
};

/** The order `family`'s values take in an automatic name. */
export const orderTheName = async (
  actor: Reader,
  familyName: string,
  attributes: string[],
): Promise<void> => {
  const family = await theFamilyNamed(actor, familyName);
  await saved(
    actor,
    PatchRequest.to(`product-families/${family.id}`).with({
      nameOrder: attributes.map(
        (name) => theNamed(family.attributes, name, 'family attribute').id,
      ),
    }),
  );
};

/** The body of `PUT product-families/:id/allowed-values`, which replaces one list. */
export const allowedValuesRequest = (
  family: ProductFamilySummary,
  list: Pick<AllowedValueList, 'attributeId' | 'branch'>,
  values: Array<Pick<AllowedValue, 'valueId' | 'showInName'>>,
  confirmation: { confirmed?: boolean } = {},
): PutRequest =>
  PutRequest.to(`product-families/${family.id}/allowed-values`).with({
    attributeId: list.attributeId,
    branch: list.branch,
    values: values.map(({ valueId, showInName }) => ({ valueId, showInName })),
    ...confirmation,
  });

/** `values` made exactly what attribute `attributeName` may be in `branchPath` (the family alone:
 * in every branch); those in `hidden` do not come in the name. */
export const allowValues = async (
  actor: Reader,
  branchPath: string,
  attributeName: string,
  values: string[],
  hidden: string[] = [],
): Promise<void> => {
  const { family, valueIds } = await theBranchAt(actor, branchPath);
  const attributeId = theNamed(
    family.attributes,
    attributeName,
    'family attribute',
  ).id;
  if (
    valueIds.length > 0 &&
    family.attributes[valueIds.length]?.id !== attributeId
  ) {
    throw new Error(
      `"${attributeName}" is not the attribute that follows "${branchPath}".`,
    );
  }
  const ids = await ensureValues(actor, attributeId, values);
  await saved(
    actor,
    allowedValuesRequest(
      family,
      { attributeId, branch: valueIds.length === 0 ? null : valueIds },
      ids.map((valueId, at) => ({
        valueId,
        showInName: !hidden.includes(values[at]),
      })),
    ),
  );
};

/** `names` added to what attribute number `at` may be after `earlier`: to the branch's own list where
 * it has one, to the one for every branch otherwise. A value the family shows or hides in its names
 * elsewhere keeps that. */
export const allowAlso = async (
  actor: Reader,
  family: ProductFamilySummary,
  at: number,
  earlier: string[],
  names: string[],
): Promise<ProductFamilySummary> => {
  const attributeId = family.attributes[at].id;
  const list = theListFor(family, at, earlier);
  const ids = await ensureValues(actor, attributeId, names);
  const elsewhere = valuesAnywhere(family, at);
  await saved(
    actor,
    allowedValuesRequest(
      family,
      { attributeId, branch: list?.branch ?? null },
      [
        ...(list?.values ?? []),
        ...ids
          .filter((id) => !list?.values.some(({ valueId }) => valueId === id))
          .map((valueId) => ({
            valueId,
            showInName:
              elsewhere.find((value) => value.valueId === valueId)
                ?.showInName ?? true,
          })),
      ],
    ),
  );
  return theFamilyNamed(actor, family.name);
};

// ---------------------------------------------------------------------------------------------
// The families the suite defines itself

interface FamilyDefinition {
  name: string;
  attributes: string[];
  nameOrder: string[];
  allowed: Array<{
    attribute: string;
    /** Value names; absent for every branch. */
    branch?: string[];
    values: string[];
    hidden?: string[];
  }>;
}

/** Where a product goes whose scenario says nothing of its classification: the one value is hidden,
 * and every product in it is manually named, so nothing of this family shows in a name. */
const DEFAULT_FAMILY: FamilyDefinition = {
  name: 'محصولات متفرقه',
  attributes: ['دسته'],
  nameOrder: ['دسته'],
  allowed: [{ attribute: 'دسته', values: ['عمومی'], hidden: ['عمومی'] }],
};

/** product-classification.feature's Background, for a scenario elsewhere that names one of its
 * products («کابل شبکه مس 0.52 U/FTP Legrand») without defining the family. */
const NETWORK_CABLE_FAMILY: FamilyDefinition = {
  name: 'کابل شبکه',
  attributes: ['جنس هادی', 'مقطع هادی', 'نوع کابل', 'ساختار کابل', 'مارک'],
  nameOrder: ['نوع کابل', 'جنس هادی', 'مقطع هادی', 'ساختار کابل', 'مارک'],
  allowed: [
    { attribute: 'جنس هادی', values: ['مس', 'CCA'] },
    {
      attribute: 'مقطع هادی',
      branch: ['مس'],
      values: ['0.40', '0.45', '0.50', '0.52'],
    },
    {
      attribute: 'مقطع هادی',
      branch: ['CCA'],
      values: ['0.40', '0.50', '0.60'],
    },
    {
      attribute: 'نوع کابل',
      values: ['ساده', 'ترکیبی'],
      hidden: ['ساده'],
    },
    { attribute: 'ساختار کابل', values: ['U/UTP', 'U/FTP'] },
    { attribute: 'مارک', values: ['Legrand'] },
  ],
};

/** «شبکه» as product-tree.feature's Background defines it, for a scenario elsewhere that places a
 * product in «شبکه › UTP › مس» without defining the family (registring-temporary-product). */
const NETWORK_FAMILY: FamilyDefinition = {
  name: 'شبکه',
  attributes: ['ساختار کابل', 'جنس هادی'],
  nameOrder: ['ساختار کابل', 'جنس هادی'],
  allowed: [
    { attribute: 'ساختار کابل', values: ['UTP', 'FTP'] },
    { attribute: 'جنس هادی', values: ['مس', 'CCA'] },
  ],
};

/** `definition` as a family would read once registered, its names standing for ids — to tell whether
 * it can make a name before registering it. */
const asIfRegistered = (
  definition: FamilyDefinition,
): ProductFamilySummary => ({
  id: definition.name,
  name: definition.name,
  productCount: 0,
  attributes: definition.attributes.map((name) => ({ id: name, name })),
  nameOrder: definition.nameOrder,
  allowedValues: definition.allowed.map(
    ({ attribute, branch, values, hidden = [] }) => ({
      attributeId: attribute,
      branch: branch ?? null,
      values: values.map((name) => ({
        valueId: name,
        name,
        showInName: !hidden.includes(name),
      })),
    }),
  ),
});

const registerTheFamily = async (
  actor: Reader,
  { name, attributes, nameOrder, allowed }: FamilyDefinition,
): Promise<ProductFamilySummary> => {
  await defineFamily(actor, name, attributes);
  await orderTheName(actor, name, nameOrder);
  for (const { attribute, branch = [], values, hidden } of allowed) {
    await allowValues(
      actor,
      [name, ...branch].join(' › '),
      attribute,
      values,
      hidden,
    );
  }
  return theFamilyNamed(actor, name);
};

const ensureTheDefaultFamily = async (
  actor: Reader,
  families: ProductFamilySummary[],
): Promise<ProductFamilySummary> =>
  families.find(({ name }) => name === DEFAULT_FAMILY.name) ??
  registerTheFamily(actor, DEFAULT_FAMILY);

/** The default family made sure of now — for a fixture that must choose when its audit entries are
 * written (`audit-log-fixtures.ts`); any other gets it with its first product. */
export const EnsureTheDefaultFamilyIsDefined = (): Interaction =>
  Interaction.where(
    '#actor makes sure the default product family is defined',
    async (actor) => {
      await ensureTheDefaultFamily(actor, await readFamilies(actor));
    },
  );

/**
 * Some family made sure of — the default one, only while the system has none. The new product
 * form shows its family select only when there is a family to choose, so a step that opens the
 * form where no background defined one needs this first; a family already defined is left alone.
 */
export const EnsureAProductFamilyIsDefined = (): Interaction =>
  Interaction.where(
    '#actor makes sure some product family is defined',
    async (actor) => {
      if ((await readFamilies(actor)).length === 0) {
        await registerTheFamily(actor, DEFAULT_FAMILY);
      }
    },
  );

// ---------------------------------------------------------------------------------------------
// Which family and values a product takes

/** One value of a product, in the family's tree order. */
export interface ChosenValue extends AllowedValue {
  attributeId: string;
  attributeName: string;
}

export interface Classification {
  family: ProductFamilySummary;
  values: ChosenValue[];
  naming: ProductNaming;
}

const choose = (
  family: ProductFamilySummary,
  at: number,
  value: AllowedValue,
): ChosenValue => ({
  ...value,
  attributeId: family.attributes[at].id,
  attributeName: family.attributes[at].name,
});

/** Every way to fill `family`'s attributes that agrees with `stated` (value names by attribute
 * name), the values offered at each attribute given by `offered`. */
const waysToFill = (
  family: ProductFamilySummary,
  stated: Record<string, string>,
  offered: (at: number, earlier: string[]) => AllowedValue[],
  chosen: ChosenValue[] = [],
): ChosenValue[][] => {
  const at = chosen.length;
  if (at === family.attributes.length) {
    return [chosen];
  }
  const wanted = stated[family.attributes[at].name];
  return offered(
    at,
    chosen.map(({ valueId }) => valueId),
  )
    .filter(({ name }) => wanted === undefined || sameName(name, wanted))
    .flatMap((value) =>
      waysToFill(family, stated, offered, [
        ...chosen,
        choose(family, at, value),
      ]),
    );
};

/** The design's rule: the family's name, then the values it shows, in its name order. */
const automaticNameOf = (
  family: ProductFamilySummary,
  values: ChosenValue[],
): string =>
  [
    family.name,
    ...family.nameOrder
      .map((id) => values.find(({ attributeId }) => attributeId === id))
      .filter((value) => value?.showInName)
      .map((value) => value!.name),
  ].join(' ');

const asStated = (values: ChosenValue[]): Record<string, string> =>
  Object.fromEntries(
    values.map(({ attributeName, name }) => [attributeName, name]),
  );

/**
 * The values that make `fullName` the automatic name of a product of `family`, or `undefined`. Values
 * the family allows in that very branch first; failing that, any it allows somewhere —
 * product-classification.feature names «کابل شبکه CCA 0.52 …» while its Background allows 0.52 under
 * «مس» only, so the precondition has to allow it under «CCA» too.
 */
const valuesNaming = (
  family: ProductFamilySummary,
  fullName: string,
  stated: Record<string, string> = {},
): Record<string, string> | undefined => {
  if (!fullName.startsWith(`${family.name} `)) {
    return undefined;
  }
  for (const offered of [
    (at: number, earlier: string[]) =>
      theListFor(family, at, earlier)?.values ?? [],
    (at: number) => valuesAnywhere(family, at),
  ]) {
    const matches = waysToFill(family, stated, offered).filter((values) =>
      sameTreeText(automaticNameOf(family, values), fullName),
    );
    if (matches.length > 1) {
      throw new Error(
        `"${fullName}" is the automatic name of ${matches.length} products of "${family.name}" — ` +
          'the step has to say which values it means.',
      );
    }
    if (matches.length === 1) {
      return asStated(matches[0]);
    }
  }
  return undefined;
};

/**
 * One value for every attribute of `family`, the `stated` ones as they are: an attribute the step
 * does not mention takes the first value its branch allows, and whatever is missing for the product
 * to be registered is allowed — «کابل مخابراتی» is defined with no allowed values at all.
 */
export const fillIn = async (
  actor: Reader,
  family: ProductFamilySummary,
  stated: Record<string, string>,
): Promise<ChosenValue[]> => {
  const unknown = Object.keys(stated).filter(
    (name) => !family.attributes.some((attribute) => attribute.name === name),
  );
  if (unknown.length > 0) {
    throw new Error(
      `"${family.name}" has no attribute ${unknown.map((name) => `"${name}"`).join(', ')}.`,
    );
  }
  let current = family;
  const chosen: ChosenValue[] = [];
  for (const [at, attribute] of family.attributes.entries()) {
    const earlier = chosen.map(({ valueId }) => valueId);
    const allowed = () => theListFor(current, at, earlier)?.values ?? [];
    const wanted =
      stated[attribute.name] ?? allowed()[0]?.name ?? `${attribute.name} تست`;
    const isWanted = ({ name }: AllowedValue) => sameName(name, wanted);
    if (!allowed().some(isWanted)) {
      current = await allowAlso(actor, current, at, earlier, [wanted]);
    }
    chosen.push(choose(current, at, allowed().find(isWanted)!));
  }
  return chosen;
};

const classified = async (
  actor: Reader,
  family: ProductFamilySummary,
  stated: Record<string, string>,
  naming: ProductNaming,
): Promise<Classification> => {
  const values = await fillIn(actor, family, stated);
  return {
    // Read again: filling in may have allowed a value the family did not.
    family: await theFamilyNamed(actor, family.name),
    values,
    naming,
  };
};

/** The family a step names; one of the two the suite knows the make-up of is registered where it is
 * missing. */
const theStatedFamily = async (
  actor: Reader,
  families: ProductFamilySummary[],
  name: string,
): Promise<ProductFamilySummary> => {
  const registered = families.find((family) => family.name === name);
  if (registered) {
    return registered;
  }
  const known = [NETWORK_CABLE_FAMILY, NETWORK_FAMILY].find(
    (definition) => definition.name === name,
  );
  return known
    ? registerTheFamily(actor, known)
    : theNamed(families, name, 'product family');
};

/** The values a folder path of `family` states, root first, by attribute name. */
export const valuesAlong = (
  family: ProductFamilySummary,
  path: string,
): Record<string, string> => {
  const [, ...values] = segmentsOf(path);
  if (values.length > family.attributes.length) {
    throw new Error(`"${path}" is deeper than family "${family.name}".`);
  }
  return Object.fromEntries(
    values.map((value, at) => [family.attributes[at].name, value]),
  );
};

const classify = async (
  actor: Reader,
  { name, classification, folder, naming }: NewProductDetails,
): Promise<Classification> => {
  const families = await readFamilies(actor);
  const statedFamily =
    folder === undefined ? classification?.family : segmentsOf(folder)[0];
  if (statedFamily !== undefined) {
    const family = await theStatedFamily(actor, families, statedFamily);
    const stated =
      folder === undefined
        ? (classification?.values ?? {})
        : valuesAlong(family, folder);
    if (naming === 'manual' || name === '') {
      return classified(actor, family, stated, naming ?? 'automatic');
    }
    const values = valuesNaming(family, name, stated);
    if (!values) {
      throw new Error(
        `No product of "${family.name}" with the stated values is named "${name}".`,
      );
    }
    return classified(actor, family, values, 'automatic');
  }
  if (naming !== 'manual') {
    for (const family of families) {
      const values = valuesNaming(family, name, classification?.values);
      if (values) {
        return classified(actor, family, values, 'automatic');
      }
    }
    if (
      !families.some((family) => family.name === NETWORK_CABLE_FAMILY.name) &&
      valuesNaming(asIfRegistered(NETWORK_CABLE_FAMILY), name)
    ) {
      const family = await registerTheFamily(actor, NETWORK_CABLE_FAMILY);
      return classified(
        actor,
        family,
        valuesNaming(family, name)!,
        'automatic',
      );
    }
  }
  return classified(
    actor,
    await ensureTheDefaultFamily(actor, families),
    {},
    'manual',
  );
};

/**
 * The family and values `details`' product is registered with, everything they need defined first.
 * Done behind the scenes as the System Admin: whoever registers the product may not define families,
 * and their last response stays their own.
 */
export const theClassificationOf = (
  details: NewProductDetails,
): Promise<Classification> =>
  behindTheScenesAsTheSystemAdmin((admin) => classify(admin, details));

/** `POST products` for a product so classified, named `name` when it is named manually. */
export const registerProductRequest = (
  { family, values, naming }: Classification,
  name: string,
): PostRequest =>
  PostRequest.to('products').with({
    familyId: family.id,
    values: values.map(({ attributeId, valueId }) => ({
      attributeId,
      valueId,
    })),
    naming,
    ...(naming === 'manual' ? { name } : {}),
  });

// ---------------------------------------------------------------------------------------------
// Preconditions, as activities

/** «خانواده «…» با ترتیب ویژگی های «…» در درخت تعریف شده باشد» */
export const DefineTheFamily = (
  name: string,
  attributes: string[],
): Interaction =>
  Interaction.where(
    d`#actor defines product family "${name}" of ${attributes}`,
    (actor) => defineFamily(actor, name, attributes),
  );

/** «ترتیب ویژگی ها در نام خودکار «…» «…» باشد» */
export const OrderTheAttributesInTheName = (
  family: string,
  attributes: string[],
): Interaction =>
  Interaction.where(
    d`#actor orders the automatic name of "${family}" by ${attributes}`,
    (actor) => orderTheName(actor, family, attributes),
  );

/** «مقادیر مجاز «…» در (شاخه / همه شاخه های) «…» «…» باشند (و «…» در نام نیاید)» */
export const AllowTheValues = (
  branchPath: string,
  attribute: string,
  values: string[],
  hidden: string[] = [],
): Interaction =>
  Interaction.where(
    d`#actor allows ${values} for "${attribute}" in "${branchPath}"`,
    (actor) => allowValues(actor, branchPath, attribute, values, hidden),
  );

/** «مقدار «…» به مقادیر مجاز «…» در همه شاخه های «…» اضافه شده باشد» */
export const AllowTheValueToo = (
  familyName: string,
  attribute: string,
  value: string,
): Interaction =>
  Interaction.where(
    d`#actor also allows "${value}" for "${attribute}" in "${familyName}"`,
    async (actor) => {
      const family = await theFamilyNamed(actor, familyName);
      const at = family.attributes.findIndex(({ name }) => name === attribute);
      if (at < 0) {
        throw new Error(`"${familyName}" has no attribute "${attribute}".`);
      }
      await allowAlso(actor, family, at, [], [value]);
    },
  );
