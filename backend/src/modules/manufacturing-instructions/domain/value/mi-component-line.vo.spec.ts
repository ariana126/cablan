import { Identity } from '@framework/domain';

import { MiComponentLine } from './mi-component-line.vo';
import { MiMaterialLine } from './mi-material-line.vo';

function material(): MiMaterialLine {
  return MiMaterialLine.of(Identity.new(), 'Steel Rod');
}

describe('MiComponentLine', () => {
  it('a product component line preserves the provided component id, name and materials', () => {
    const componentId = Identity.new();
    const materials = [material()];

    const sut = MiComponentLine.of(componentId, 'Bolt', materials);

    expect(sut.componentId().equals(componentId)).toBe(true);
    expect(sut.name()).toBe('Bolt');
    expect(sut.materials()).toEqual(materials);
  });

  it('a product component line with no materials is rejected', () => {
    expect(() => MiComponentLine.of(Identity.new(), 'Bolt', [])).toThrow();
  });

  it('two product component lines with the same values are equal', () => {
    const componentId = Identity.new();
    const materialId = Identity.new();
    const sut = MiComponentLine.of(componentId, 'Bolt', [
      MiMaterialLine.of(materialId, 'Steel Rod'),
    ]);
    const other = MiComponentLine.of(componentId, 'Bolt', [
      MiMaterialLine.of(materialId, 'Steel Rod'),
    ]);

    expect(sut.equals(other)).toBe(true);
  });
});
