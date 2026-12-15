import { DomainEvent } from '@framework/domain';

/** An allowed value by name, and whether it is part of the automatic name. */
export interface AllowedValueSnapshot {
  readonly name: string;
  readonly showInName: boolean;
}

/** A list of allowed values of one branch, by names. */
export interface AllowedListSnapshot {
  readonly attributeName: string;
  readonly branch: readonly string[];
  readonly values: readonly AllowedValueSnapshot[];
}

/**
 * The values a family allows for an attribute changed — in one branch, named
 * by its values in tree order, or in all branches (`branch` `null`). `null`
 * for a branch's values is no list of its own, the default applying there.
 * `droppedLists` are the lists that went with it: those of branches through a
 * value no longer allowed.
 */
export class ProductFamilyAllowedValuesChanged implements DomainEvent {
  constructor(
    public readonly familyId: string,
    public readonly attributeName: string,
    public readonly branch: readonly string[] | null,
    public readonly previousValues: readonly AllowedValueSnapshot[] | null,
    public readonly newValues: readonly AllowedValueSnapshot[] | null,
    public readonly droppedLists: readonly AllowedListSnapshot[],
  ) {}
}
