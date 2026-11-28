import { Identity, ValueObject } from '@framework/domain';

import { ProductComponentLine } from './product-component-line.vo';
import { ProductMaterialLine } from './product-material-line.vo';

/**
 * Where one line of an edited composition comes from, as the edit said it
 * (issue #136): one of the product's current lines **kept** (by its id), a
 * new line **replacing** the current one with `previousId`, or a line
 * **added**. Told by the request, never guessed from the ids, so that a
 * line removed and added again by name still reads as a removal.
 */
type LineOrigin =
  | { readonly kind: 'kept' }
  | { readonly kind: 'replacing'; readonly previousId: Identity }
  | { readonly kind: 'added' };

const KEPT: LineOrigin = { kind: 'kept' };
const ADDED: LineOrigin = { kind: 'added' };

/** The id of the current line a line of `origin` and `id` stands for, or `null` for an added one. */
function idStoodFor(origin: LineOrigin, id: Identity): Identity | null {
  switch (origin.kind) {
    case 'kept': {
      return id;
    }
    case 'replacing': {
      return origin.previousId;
    }
    case 'added': {
      return null;
    }
  }
}

/** A line replacing itself is that line kept. */
function replacingOrKept(previousId: Identity, id: Identity): LineOrigin {
  return previousId.equals(id) ? KEPT : { kind: 'replacing', previousId };
}

/** One material line of an edited product composition, with its origin. */
export class RevisedMaterialLine extends ValueObject {
  private constructor(
    private readonly _line: ProductMaterialLine,
    private readonly _origin: LineOrigin,
  ) {
    super();
  }

  static kept(line: ProductMaterialLine): RevisedMaterialLine {
    return new RevisedMaterialLine(line, KEPT);
  }

  static replacing(
    previousMaterialId: Identity,
    line: ProductMaterialLine,
  ): RevisedMaterialLine {
    return new RevisedMaterialLine(
      line,
      replacingOrKept(previousMaterialId, line.materialId()),
    );
  }

  static added(line: ProductMaterialLine): RevisedMaterialLine {
    return new RevisedMaterialLine(line, ADDED);
  }

  public line(): ProductMaterialLine {
    return this._line;
  }

  /** The id of the current material this line stands for — kept or replaced — or `null` for an added one. */
  public standsFor(): Identity | null {
    return idStoodFor(this._origin, this._line.materialId());
  }

  public isAdded(): boolean {
    return this._origin.kind === 'added';
  }

  /** The current material's id this line replaces, or `null`. */
  public replaces(): Identity | null {
    return this._origin.kind === 'replacing' ? this._origin.previousId : null;
  }
}

/**
 * One component line of an edited product composition, with its origin and
 * its materials' (issue #136). The materials of a replacing line refer to the
 * replaced component's materials; those of an added line are all added.
 */
export class RevisedComponentLine extends ValueObject {
  private constructor(
    private readonly _componentId: Identity,
    private readonly _name: string,
    private readonly _materials: readonly RevisedMaterialLine[],
    private readonly _origin: LineOrigin,
  ) {
    super();
  }

  static kept(
    componentId: Identity,
    name: string,
    materials: RevisedMaterialLine[],
  ): RevisedComponentLine {
    return new RevisedComponentLine(componentId, name, materials, KEPT);
  }

  static replacing(
    previousComponentId: Identity,
    componentId: Identity,
    name: string,
    materials: RevisedMaterialLine[],
  ): RevisedComponentLine {
    return new RevisedComponentLine(
      componentId,
      name,
      materials,
      replacingOrKept(previousComponentId, componentId),
    );
  }

  static added(
    componentId: Identity,
    name: string,
    materials: RevisedMaterialLine[],
  ): RevisedComponentLine {
    if (materials.some((material) => !material.isAdded())) {
      throw new Error('Every material of an added component is added');
    }
    return new RevisedComponentLine(componentId, name, materials, ADDED);
  }

  /** The line as the product would store it. */
  public line(): ProductComponentLine {
    return ProductComponentLine.of(
      this._componentId,
      this._name,
      this._materials.map((material) => material.line()),
    );
  }

  public componentId(): Identity {
    return this._componentId;
  }

  public name(): string {
    return this._name;
  }

  public materials(): readonly RevisedMaterialLine[] {
    return this._materials;
  }

  /** The id of the current component this line stands for — kept or replaced — or `null` for an added one. */
  public standsFor(): Identity | null {
    return idStoodFor(this._origin, this._componentId);
  }

  /** The current component's id this line replaces, or `null`. */
  public replaces(): Identity | null {
    return this._origin.kind === 'replacing' ? this._origin.previousId : null;
  }
}
