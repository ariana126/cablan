import { ValueObject } from '@framework/domain';

import { ProductFamilyStructureTooLarge } from '../exceptions/product-family-structure-too-large.exception';

/** A value a family allows, and whether it is part of the automatic name. */
export interface AllowedValue {
  readonly valueId: string;
  readonly showInName: boolean;
}

/**
 * One list of allowed values: the attribute's default («همه شاخه‌ها») when
 * `branch` is `null`, else the list replacing it in exactly that branch — the
 * value ids chosen for every attribute before it, in tree order.
 */
export interface AllowedValueList {
  readonly attributeId: string;
  readonly branch: readonly string[] | null;
  readonly values: readonly AllowedValue[];
}

interface BranchList {
  readonly branch: readonly string[];
  readonly values: readonly AllowedValue[];
}

/** One attribute, at its place in the tree order. */
interface Level {
  readonly attributeId: string;
  readonly general: readonly AllowedValue[];
  readonly branches: readonly BranchList[];
}

/** One way down the tree: a value of each attribute, in tree order. */
type Combination = readonly AllowedValue[];

const keyOf = (branch: readonly string[]): string => JSON.stringify(branch);

/** The lists as one, each value once, shown if any of them shows it. */
function merged(
  lists: readonly (readonly AllowedValue[])[],
): readonly AllowedValue[] {
  const shown = new Map<string, boolean>();
  for (const { valueId, showInName } of lists.flat()) {
    shown.set(valueId, (shown.get(valueId) ?? false) || showInName);
  }
  return [...shown].map(([valueId, showInName]) => ({ valueId, showInName }));
}

/**
 * The values a product family allows for each of its attributes, in tree
 * order: a default list per attribute, and lists for single branches. A
 * branch's own list is kept only while the branch itself is allowed — one
 * nobody can reach could be neither seen nor edited.
 */
export class AllowedValues extends ValueObject {
  /** How many combinations a reordering may walk. */
  static readonly COMBINATION_LIMIT = 200_000;

  // Private by `#`, so `ValueObject` compares the levels only.
  readonly #own: ReadonlyMap<string, readonly AllowedValue[]>;

  private constructor(private readonly levels: readonly Level[]) {
    super();
    this.#own = new Map(
      levels.flatMap(({ branches }) =>
        branches.map(({ branch, values }) => [keyOf(branch), values] as const),
      ),
    );
  }

  /** Nothing allowed yet, the attributes in `order`. */
  static none(order: readonly string[]): AllowedValues {
    return AllowedValues.of(order, []);
  }

  static of(
    order: readonly string[],
    lists: readonly AllowedValueList[],
  ): AllowedValues {
    return new AllowedValues(
      order.map((attributeId) => {
        const own = lists.filter((list) => list.attributeId === attributeId);
        return {
          attributeId,
          general: own.find(({ branch }) => branch === null)?.values ?? [],
          branches: own.flatMap(({ branch, values }) =>
            branch === null ? [] : [{ branch, values }],
          ),
        };
      }),
    ).withoutUnreachable();
  }

  /** The attributes, in tree order. */
  order(): string[] {
    return this.levels.map(({ attributeId }) => attributeId);
  }

  /** Every list, in tree order, each attribute's default first. */
  lists(): AllowedValueList[] {
    return this.levels.flatMap(({ attributeId, general, branches }) => [
      { attributeId, branch: null, values: general },
      ...branches.map((own) => ({ attributeId, ...own })),
    ]);
  }

  /**
   * What is allowed for the attribute after `branch` — the first one's for
   * an empty branch.
   */
  allowedIn(branch: readonly string[]): readonly AllowedValue[] {
    return (
      this.#own.get(keyOf(branch)) ?? this.levels[branch.length]?.general ?? []
    );
  }

  /** Whether an attribute at `position` or after it has a list for a single branch. */
  hasBranchListsFrom(position: number): boolean {
    return this.levels
      .slice(position)
      .some(({ branches }) => branches.length > 0);
  }

  /**
   * The branches after which nothing is allowed yet though an attribute is
   * left, shortest first, at most `limit`. Only where no default applies are
   * they looked for branch by branch.
   */
  deadEnds(limit: number): string[][] {
    const found: string[][] = [];
    for (const [position, { general, branches }] of this.levels.entries()) {
      const candidates =
        general.length > 0
          ? branches.map(({ branch }) => [...branch])
          : this.branchesTo(position);
      for (const branch of candidates) {
        if (this.allowedIn(branch).length > 0) {
          continue;
        }
        found.push(branch);
        if (found.length === limit) {
          return found;
        }
      }
    }
    return found;
  }

  /** Replaces a list; no `values` drops a branch's own, or empties the default. */
  withList(
    attributeId: string,
    branch: readonly string[] | null,
    values: readonly AllowedValue[] | null,
  ): AllowedValues {
    return new AllowedValues(
      this.levels.map((level) => {
        if (level.attributeId !== attributeId) {
          return level;
        }
        if (branch === null) {
          return { ...level, general: values ?? [] };
        }
        const others = level.branches.filter(
          (own) => keyOf(own.branch) !== keyOf(branch),
        );
        return {
          ...level,
          branches: values === null ? others : [...others, { branch, values }],
        };
      }),
    ).withoutUnreachable();
  }

  /** Takes a value out of every list. */
  withoutValue(valueId: string): AllowedValues {
    const without = (values: readonly AllowedValue[]) =>
      values.filter((value) => value.valueId !== valueId);
    return new AllowedValues(
      this.levels.map((level) => ({
        ...level,
        general: without(level.general),
        branches: level.branches.map(({ branch, values }) => ({
          branch,
          values: without(values),
        })),
      })),
    ).withoutUnreachable();
  }

  /**
   * Adds an attribute at `position`, `values` allowed in all branches. Every
   * branch list after it is kept once per value, so what was allowed after
   * it stays so whichever of them is chosen.
   */
  withAttribute(
    attributeId: string,
    position: number,
    values: readonly AllowedValue[],
  ): AllowedValues {
    const after = this.levels.slice(position).map((level) => ({
      ...level,
      branches: level.branches.flatMap((own) =>
        values.map(({ valueId }) => ({
          ...own,
          branch: own.branch.toSpliced(position, 0, valueId),
        })),
      ),
    }));
    return new AllowedValues([
      ...this.levels.slice(0, position),
      { attributeId, general: values, branches: [] },
      ...after,
    ]);
  }

  /**
   * Takes an attribute out. Branches only it told apart become one, allowing
   * what any of them allowed.
   */
  withoutAttribute(attributeId: string): AllowedValues {
    const position = this.order().indexOf(attributeId);
    const after = this.levels.slice(position + 1).map((level, index) => {
      const becomesFirst = position + index === 0;
      const rests = becomesFirst
        ? [[]]
        : level.branches.map(({ branch }) => branch.toSpliced(position, 1));
      const distinct = new Map(rests.map((rest) => [keyOf(rest), rest]));
      const branches = [...distinct.values()].map((branch) => ({
        branch,
        values: this.mergedOver(branch, position),
      }));
      return becomesFirst
        ? {
            ...level,
            general:
              this.allowedIn([]).length === 0
                ? level.general
                : branches[0].values,
            branches: [],
          }
        : { ...level, branches };
    });
    return new AllowedValues([
      ...this.levels.slice(0, position),
      ...after,
    ]).withoutUnreachable();
  }

  /**
   * The same combinations with the attributes in `newOrder`. With defaults
   * only, each simply moves. Otherwise there must be no dead end (`deadEnds`):
   * the levels between the first and the last that change place are worked out
   * again, from the combinations through them — each gets the list most of
   * its branches share as its default, the others their own. A value is shown
   * in the name if it was in any branch merged into the new one. Levels after
   * them keep their lists, the branches respelled.
   */
  reordered(newOrder: readonly string[]): AllowedValues {
    const order = this.order();
    const first = order.findIndex((id, index) => id !== newOrder[index]);
    if (first === -1) {
      return this;
    }
    if (!this.hasBranchListsFrom(0)) {
      return new AllowedValues(
        newOrder.map((id) => this.levels[order.indexOf(id)]),
      );
    }
    const last = order.findLastIndex((id, index) => id !== newOrder[index]);
    const from = newOrder.map((id) => order.indexOf(id));
    const combinations = this.combinationsThrough(last);
    return new AllowedValues(
      from.map((at, position) => {
        const level = this.levels[at];
        if (position < first) {
          return level;
        }
        const before = from.slice(0, position);
        if (position > last) {
          return {
            ...level,
            branches: level.branches.map(({ branch, values }) => ({
              branch: before.map((index) => branch[index]),
              values,
            })),
          };
        }
        return this.levelAfter(at, before, combinations);
      }),
    );
  }

  /** The level at `at`, worked out again for the levels `before` it now. */
  private levelAfter(
    at: number,
    before: readonly number[],
    combinations: readonly Combination[],
  ): Level {
    const { attributeId } = this.levels[at];
    const byBranch = new Map<
      string,
      { branch: string[]; shown: Map<string, boolean> }
    >();
    for (const combination of combinations) {
      const branch = before.map((index) => combination[index].valueId);
      const key = keyOf(branch);
      const own = byBranch.get(key) ?? { branch, shown: new Map() };
      byBranch.set(key, own);
      const { valueId, showInName } = combination[at];
      own.shown.set(valueId, (own.shown.get(valueId) ?? false) || showInName);
    }
    const ranked = merged([
      this.levels[at].general,
      ...this.levels[at].branches.map(({ values }) => values),
    ]);
    const branches = [...byBranch.values()].map(({ branch, shown }) => ({
      branch,
      values: ranked.flatMap(({ valueId }) => {
        const showInName = shown.get(valueId);
        return showInName === undefined ? [] : [{ valueId, showInName }];
      }),
    }));
    const general = AllowedValues.mostShared(branches);
    return {
      attributeId,
      general,
      branches: branches.filter(
        ({ values }) => JSON.stringify(values) !== JSON.stringify(general),
      ),
    };
  }

  /** The list most branches have — of several, the longest, then the first. */
  private static mostShared(
    branches: readonly BranchList[],
  ): readonly AllowedValue[] {
    const counted = new Map<
      string,
      { values: readonly AllowedValue[]; count: number }
    >();
    for (const { values } of branches) {
      const key = JSON.stringify(values);
      const count = (counted.get(key)?.count ?? 0) + 1;
      counted.set(key, { values, count });
    }
    const [most] = [...counted.values()].toSorted(
      (a, b) => b.count - a.count || b.values.length - a.values.length,
    );
    return most?.values ?? [];
  }

  /** Every way down through the first `last + 1` levels. */
  private combinationsThrough(last: number): Combination[] {
    const combinations: Combination[] = [];
    const walk = (chosen: Combination): void => {
      if (chosen.length > last) {
        combinations.push(chosen);
        if (combinations.length > AllowedValues.COMBINATION_LIMIT) {
          throw ProductFamilyStructureTooLarge.over(
            AllowedValues.COMBINATION_LIMIT,
          );
        }
        return;
      }
      const next = this.allowedIn(chosen.map(({ valueId }) => valueId));
      if (next.length === 0) {
        throw new Error('A family with a dead end has no one way to reorder');
      }
      for (const value of next) {
        walk([...chosen, value]);
      }
    };
    walk([]);
    return combinations;
  }

  /** Every allowed branch leading to the attribute at `position`, one by one. */
  private *branchesTo(
    position: number,
    branch: string[] = [],
  ): Generator<string[]> {
    if (branch.length === position) {
      yield branch;
      return;
    }
    for (const { valueId } of this.allowedIn(branch)) {
      yield* this.branchesTo(position, [...branch, valueId]);
    }
  }

  /** What `branch`, a value of the level at `position` left out, allows over all of them. */
  private mergedOver(
    branch: readonly string[],
    position: number,
  ): readonly AllowedValue[] {
    return merged(
      this.allowedIn(branch.slice(0, position))
        .map(({ valueId }) => branch.toSpliced(position, 0, valueId))
        .filter((whole) => this.isReachable(whole))
        .map((whole) => this.allowedIn(whole)),
    );
  }

  private isReachable(branch: readonly string[]): boolean {
    return branch.every((valueId, position) =>
      this.allowedIn(branch.slice(0, position)).some(
        (value) => value.valueId === valueId,
      ),
    );
  }

  private withoutUnreachable(): AllowedValues {
    return new AllowedValues(
      this.levels.map((level, position) => ({
        ...level,
        branches: level.branches.filter(
          ({ branch }) =>
            branch.length === position &&
            position > 0 &&
            this.isReachable(branch),
        ),
      })),
    );
  }
}
