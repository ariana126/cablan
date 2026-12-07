import { Identity, ValueObject } from '@framework/domain';

import { MiMaterialLine } from './mi-material-line.vo';

/**
 * One component of an MI's composition (ADR 0011), with its materials in
 * order. `componentId` always refers to a component registered in
 * `products`' catalog — resolved through `GetCompositionCatalogQuery` by
 * `MiCompositionFactory`, which never creates one — and `name` is the
 * component's name as the MI snapshots it (ADR 0004).
 *
 * `name` is not re-validated here — see `MiMaterialLine`'s equivalent
 * note.
 */
export class MiComponentLine extends ValueObject {
  private constructor(
    private readonly _componentId: Identity,
    private readonly _name: string,
    private readonly _materials: MiMaterialLine[],
  ) {
    super();
  }

  static of(
    componentId: Identity,
    name: string,
    materials: MiMaterialLine[],
  ): MiComponentLine {
    if (materials.length === 0) {
      throw new Error('An MI component must have at least one material');
    }
    return new MiComponentLine(componentId, name, materials);
  }

  public componentId(): Identity {
    return this._componentId;
  }

  public name(): string {
    return this._name;
  }

  public materials(): MiMaterialLine[] {
    return this._materials;
  }
}
