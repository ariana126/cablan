import { Identity, ValueObject } from '@framework/domain';

import { MaterialWeightTooSmall } from '../exceptions/material-weight-too-small.exception';
import { WeightRoundsToNothing } from '../exceptions/weight-rounds-to-nothing.exception';
import { BomMaterialLine } from './bom-material-line.vo';
import { SampleLength } from './sample-length.vo';

/**
 * One component line cloned into a daily BOM's composition at the moment of
 * registration or editing — a snapshot of a standard BOM's own component
 * line's id and name (see `BomCompositionFactory`), carrying its own cloned
 * material lines. Never a live reference: see `BomMaterialLine`'s doc
 * comment for why that matters.
 */
export class BomComponentLine extends ValueObject {
  private constructor(
    private readonly _componentId: Identity,
    private readonly _name: string,
    private readonly _materials: BomMaterialLine[],
  ) {
    super();
  }

  static of(
    componentId: Identity,
    name: string,
    materials: BomMaterialLine[],
  ): BomComponentLine {
    if (materials.length === 0) {
      throw new Error('A BOM component must have at least one material');
    }
    return new BomComponentLine(componentId, name, materials);
  }

  public componentId(): Identity {
    return this._componentId;
  }

  public name(): string {
    return this._name;
  }

  public materials(): BomMaterialLine[] {
    return this._materials;
  }

  /**
   * This component's lines weighed on a sample of `length`, per metre
   * (issue #143). A line whose weight per metre rounds to nothing is refused
   * as `MaterialWeightTooSmall`, naming it.
   */
  public perMetre(length: SampleLength): BomComponentLine {
    return this.reweighed((material) => material.perMetre(length));
  }

  /**
   * This component's weights per metre, measured on a sample of `previous`,
   * rescaled to a sample of `corrected`; refused like `perMetre()`.
   */
  public rescaled(
    previous: SampleLength,
    corrected: SampleLength,
  ): BomComponentLine {
    return this.reweighed((material) => material.rescaled(previous, corrected));
  }

  private reweighed(
    lineOf: (material: BomMaterialLine) => BomMaterialLine,
  ): BomComponentLine {
    return new BomComponentLine(
      this._componentId,
      this._name,
      this._materials.map((material) => {
        try {
          return lineOf(material);
        } catch (error) {
          if (error instanceof WeightRoundsToNothing) {
            throw MaterialWeightTooSmall.forLine(this._name, material.name());
          }
          throw error;
        }
      }),
    );
  }
}
