/** One list of the values a family allows; `branch` `null` for all branches. */
export interface AllowedValuesReadModel {
  readonly attributeId: string;
  /** A value id for each attribute before it, in tree order. */
  readonly branch: readonly string[] | null;
  readonly values: readonly {
    readonly valueId: string;
    readonly name: string;
    readonly showInName: boolean;
  }[];
}

export class ProductFamilyReadModel {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly productCount: number,
    /** In tree order. */
    public readonly attributes: readonly {
      readonly id: string;
      readonly name: string;
    }[],
    /** The same attributes' ids, in name order. */
    public readonly nameOrder: readonly string[],
    public readonly allowedValues: readonly AllowedValuesReadModel[],
  ) {}
}
