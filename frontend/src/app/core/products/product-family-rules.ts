import { matchesSearch } from '../i18n/search-normalizer';
import { AppAllowedValue, AppProductFamily } from './product-families-gateway';

/**
 * What a product family allows and how it names a product (issue #149), so a form can offer only
 * what the server will take. The server decides; these only mirror its rules.
 *
 * A **branch** is the value chosen for each attribute before one, in tree order.
 */
export interface FamilyBranch {
  readonly valueIds: readonly string[];
  /** «مس › 0.52» — the values alone, without the family. */
  readonly label: string;
}

/** Whether every branch has a value to choose for an attribute. */
export type ValueCoverage =
  | { readonly kind: 'complete' }
  /** No value is allowed for it anywhere. */
  | { readonly kind: 'none' }
  /** At least one branch allows none — the first such branch is named. */
  | { readonly kind: 'partial'; readonly missingIn: FamilyBranch };

const BRANCH_SEPARATOR = ' › ';

/** How many branches a search looks through before it says there may be more. */
const MOST_BRANCHES_SEARCHED = 20_000;

const sameBranch = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((valueId, index) => valueId === b[index]);

/** The list a branch has of its own, or (`null`) the one of all branches. */
export function listOf(
  family: AppProductFamily,
  attributeId: string,
  branch: readonly string[] | null,
): readonly AppAllowedValue[] | undefined {
  return family.allowedValues.find(
    (list) =>
      list.attributeId === attributeId &&
      (branch === null
        ? list.branch === null
        : list.branch !== null && sameBranch(list.branch, branch)),
  )?.values;
}

/** The values allowed for an attribute in a branch: the branch's own list, or else the general one. */
export function valuesAllowedIn(
  family: AppProductFamily,
  attributeId: string,
  branch: readonly string[],
): readonly AppAllowedValue[] {
  return listOf(family, attributeId, branch) ?? listOf(family, attributeId, null) ?? [];
}

/**
 * One value id per attribute in tree order, `''` for none: `choices` up to the first one its branch
 * does not allow. A later choice depends on the earlier ones, so it goes with them.
 */
export function keptChoices(family: AppProductFamily, choices: readonly string[]): string[] {
  const kept: string[] = [];
  let open = true;
  for (const [index, attribute] of family.attributes.entries()) {
    const choice = choices[index] ?? '';
    open &&= valuesAllowedIn(family, attribute.id, kept).some(({ valueId }) => valueId === choice);
    kept.push(open ? choice : '');
  }
  return kept;
}

/** The full name the server gives an automatically named product of these values: the family's
 * name, then the values shown in names, in name order. */
export function automaticProductName(family: AppProductFamily, choices: readonly string[]): string {
  const shown = new Map(
    family.attributes.flatMap((attribute, index) => {
      const value = valuesAllowedIn(family, attribute.id, choices.slice(0, index)).find(
        ({ valueId }) => valueId === choices[index],
      );
      return value?.showInName ? [[attribute.id, value.name] as const] : [];
    }),
  );
  return [family.name, ...family.nameOrder.flatMap((id) => shown.get(id) ?? [])].join(' ');
}

/** Every branch an attribute can be reached by, lazily — a family of many levels has thousands. */
function* branchesBefore(family: AppProductFamily, attributeId: string): Generator<FamilyBranch> {
  const depth = family.attributes.findIndex(({ id }) => id === attributeId);

  function* below(valueIds: readonly string[], names: readonly string[]): Generator<FamilyBranch> {
    if (valueIds.length >= depth) {
      yield { valueIds, label: names.join(BRANCH_SEPARATOR) };
      return;
    }
    const attribute = family.attributes[valueIds.length];
    for (const { valueId, name } of valuesAllowedIn(family, attribute.id, valueIds)) {
      yield* below([...valueIds, valueId], [...names, name]);
    }
  }

  yield* below([], []);
}

/** The branches to choose one of for an attribute, at most `limit` of those matching `search`. The
 * first attribute has none. */
export function branchesOf(
  family: AppProductFamily,
  attributeId: string,
  { limit = 100, search = '' }: { limit?: number; search?: string } = {},
): { readonly branches: FamilyBranch[]; readonly more: boolean } {
  const branches: FamilyBranch[] = [];
  if (family.attributes[0]?.id === attributeId) {
    return { branches, more: false };
  }
  let searched = 0;
  for (const branch of branchesBefore(family, attributeId)) {
    searched += 1;
    if (searched > MOST_BRANCHES_SEARCHED) {
      return { branches, more: true };
    }
    if (!matchesSearch(branch.label, search)) {
      continue;
    }
    if (branches.length === limit) {
      return { branches, more: true };
    }
    branches.push(branch);
  }
  return { branches, more: false };
}

/** The branches with a list of their own for an attribute, in the order the API lists them. */
export function ownBranchesOf(family: AppProductFamily, attributeId: string): FamilyBranch[] {
  const names = new Map(
    family.allowedValues.flatMap(({ values }) =>
      values.map(({ valueId, name }) => [valueId, name] as const),
    ),
  );
  return family.allowedValues.flatMap(({ attributeId: of, branch }) =>
    of === attributeId && branch !== null
      ? [
          {
            valueIds: branch,
            label: branch.map((valueId) => names.get(valueId) ?? valueId).join(BRANCH_SEPARATOR),
          },
        ]
      : [],
  );
}

/** Whether a product of every branch could be given a value for the attribute. */
export function valueCoverage(family: AppProductFamily, attributeId: string): ValueCoverage {
  const lists = family.allowedValues.filter((list) => list.attributeId === attributeId);
  if (!lists.some(({ values }) => values.length > 0)) {
    return { kind: 'none' };
  }
  const general = listOf(family, attributeId, null) ?? [];
  if (general.length > 0) {
    // It covers every branch but the ones closed by an empty list of their own.
    const closed = ownBranchesOf(family, attributeId).find(
      ({ valueIds }) =>
        valuesAllowedIn(family, attributeId, valueIds).length === 0 &&
        isReachable(family, valueIds),
    );
    return closed === undefined ? { kind: 'complete' } : { kind: 'partial', missingIn: closed };
  }
  for (const branch of branchesBefore(family, attributeId)) {
    if (valuesAllowedIn(family, attributeId, branch.valueIds).length === 0) {
      return { kind: 'partial', missingIn: branch };
    }
  }
  return { kind: 'complete' };
}

/** Whether every value of the branch is allowed after the ones before it. */
function isReachable(family: AppProductFamily, valueIds: readonly string[]): boolean {
  return valueIds.every((valueId, index) =>
    valuesAllowedIn(family, family.attributes[index]?.id ?? '', valueIds.slice(0, index)).some(
      (value) => value.valueId === valueId,
    ),
  );
}
