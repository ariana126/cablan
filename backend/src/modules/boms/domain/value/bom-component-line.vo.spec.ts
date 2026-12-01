import { Identity } from '@framework/domain';

import { MaterialWeightTooSmall } from '../exceptions/material-weight-too-small.exception';
import { BomComponentLine } from './bom-component-line.vo';
import { BomMaterialLine } from './bom-material-line.vo';
import { SampleLength } from './sample-length.vo';
import { Weight } from './weight.vo';

const cm = (centimetres: number) => SampleLength.ofCentimetres(centimetres);

function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

function material(): BomMaterialLine {
  return BomMaterialLine.of(Identity.new(), 'Steel Rod', Weight.ofGrams(150));
}

describe('BomComponentLine', () => {
  it('a BOM component line preserves the provided component id, name and materials', () => {
    const componentId = Identity.new();
    const materials = [material()];

    const sut = BomComponentLine.of(componentId, 'Bolt', materials);

    expect(sut.componentId().equals(componentId)).toBe(true);
    expect(sut.name()).toBe('Bolt');
    expect(sut.materials()).toEqual(materials);
  });

  it('a BOM component line with no materials is rejected', () => {
    expect(() => BomComponentLine.of(Identity.new(), 'Bolt', [])).toThrow();
  });

  it('two BOM component lines with the same values are equal', () => {
    const componentId = Identity.new();
    const materialId = Identity.new();
    const sut = BomComponentLine.of(componentId, 'Bolt', [
      BomMaterialLine.of(materialId, 'Steel Rod', Weight.ofGrams(150)),
    ]);
    const other = BomComponentLine.of(componentId, 'Bolt', [
      BomMaterialLine.of(materialId, 'Steel Rod', Weight.ofGrams(150)),
    ]);

    expect(sut.equals(other)).toBe(true);
  });

  // Issue #143.
  describe('per metre', () => {
    const core = Identity.new();
    const copper = Identity.new();

    function coreWith(copperGrams: number): BomComponentLine {
      return BomComponentLine.of(core, 'مغزی', [
        BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(copperGrams)),
      ]);
    }

    it('weighs every sample weight per metre', () => {
      expect(coreWith(5).perMetre(cm(25))).toEqual(coreWith(20));
    });

    it('rescales every weight per metre to a corrected sample length', () => {
      expect(coreWith(3).rescaled(cm(50), cm(25))).toEqual(coreWith(6));
    });

    it('refuses a sample weight whose weight per metre rounds to nothing, naming the line', () => {
      const error = errorThrownBy(() => coreWith(0.004).perMetre(cm(100)));

      expect(error).toBeInstanceOf(MaterialWeightTooSmall);
      expect(error).toMatchObject({
        componentName: 'مغزی',
        materialName: 'مسی',
      });
    });

    it('refuses a weight per metre rescaled to nothing, naming the line', () => {
      const error = errorThrownBy(() =>
        coreWith(0.01).rescaled(cm(1), cm(1000)),
      );

      expect(error).toBeInstanceOf(MaterialWeightTooSmall);
      expect(error).toMatchObject({
        componentName: 'مغزی',
        materialName: 'مسی',
      });
    });
  });
});
