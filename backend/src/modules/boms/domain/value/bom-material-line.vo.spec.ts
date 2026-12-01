import { Identity } from '@framework/domain';

import { BomMaterialLine } from './bom-material-line.vo';
import { SampleLength } from './sample-length.vo';
import { Weight } from './weight.vo';

const cm = (centimetres: number) => SampleLength.ofCentimetres(centimetres);

describe('BomMaterialLine', () => {
  it('a BOM material line preserves the provided material id, name and weight', () => {
    const materialId = Identity.new();

    const sut = BomMaterialLine.of(
      materialId,
      'Steel Rod',
      Weight.ofGrams(150),
    );

    expect(sut.materialId().equals(materialId)).toBe(true);
    expect(sut.name()).toBe('Steel Rod');
    expect(sut.weight().asGrams()).toBe(150);
  });

  it('two BOM material lines with the same values are equal', () => {
    const materialId = Identity.new();
    const sut = BomMaterialLine.of(
      materialId,
      'Steel Rod',
      Weight.ofGrams(150),
    );
    const other = BomMaterialLine.of(
      materialId,
      'Steel Rod',
      Weight.ofGrams(150),
    );

    expect(sut.equals(other)).toBe(true);
  });

  // Issue #143: a line weighed on a sample, then per metre.
  describe('per metre', () => {
    const copper = Identity.new();

    it('weighs a sample weight per metre, keeping the material', () => {
      const sut = BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(5));

      expect(sut.perMetre(cm(25))).toEqual(
        BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(20)),
      );
    });

    it('rescales a weight per metre from one sample length to another', () => {
      const sut = BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(3));

      expect(sut.rescaled(cm(50), cm(25))).toEqual(
        BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(6)),
      );
    });

    it('leaves an unmeasured line unmeasured', () => {
      const sut = BomMaterialLine.of(copper, 'قلع', null);

      expect(sut.perMetre(cm(25))).toEqual(sut);
      expect(sut.rescaled(cm(50), cm(25))).toEqual(sut);
    });
  });
});
