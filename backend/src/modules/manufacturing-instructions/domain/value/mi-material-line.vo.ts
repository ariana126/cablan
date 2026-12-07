import { Identity, ValueObject } from '@framework/domain';

/**
 * One material of an MI's component (ADR 0011). `materialId` always refers
 * to a material registered in `products`' catalog — resolved through
 * `GetCompositionCatalogQuery` by `MiCompositionFactory`, which never
 * creates one — and `name` is the material's name as the MI snapshots it
 * (ADR 0004), so `materialId` and `name` are all an MI needs to remember
 * about it.
 *
 * `name` is not re-validated here: it is always the catalog's already
 * validated name, or one read back from the MI's own rows.
 */
export class MiMaterialLine extends ValueObject {
  private constructor(
    private readonly _materialId: Identity,
    private readonly _name: string,
  ) {
    super();
  }

  static of(materialId: Identity, name: string): MiMaterialLine {
    return new MiMaterialLine(materialId, name);
  }

  public materialId(): Identity {
    return this._materialId;
  }

  public name(): string {
    return this._name;
  }
}
