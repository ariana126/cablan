export class ProductAttributeListReadModel {
  constructor(
    public readonly id: string,
    public readonly name: string,
    public readonly values: readonly {
      readonly id: string;
      readonly name: string;
    }[],
  ) {}
}
