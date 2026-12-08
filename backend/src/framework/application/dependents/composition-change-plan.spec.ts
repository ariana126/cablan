import {
  planCompositionChange,
  StoredSnapshotComponent,
} from './composition-change-plan';
import {
  AddedCompositionLine,
  CompositionChange,
} from './composition-change-propagator';

// Issue #136: what one snapshot of a product's composition (a standard BOM, a
// daily BOM) must do to follow the System Admin's correction of it — and,
// issue #147, the rows of the lines it removes.

/** A snapshot: مغزی (مس، روی), روکش (PVC), stored in that order. */
function snapshot(): StoredSnapshotComponent[] {
  return [
    {
      id: 'row-core',
      componentId: 'core',
      position: 0,
      materials: [
        { id: 'row-copper', materialId: 'copper', position: 0 },
        { id: 'row-zinc', materialId: 'zinc', position: 1 },
      ],
    },
    {
      id: 'row-sheath',
      componentId: 'sheath',
      position: 1,
      materials: [{ id: 'row-pvc', materialId: 'pvc', position: 0 }],
    },
  ];
}

function added(overrides: Partial<AddedCompositionLine>): AddedCompositionLine {
  return {
    componentId: 'core',
    componentName: 'مغزی',
    materialId: 'tin',
    materialName: 'قلع',
    componentPosition: 0,
    materialPosition: 2,
    standardWeights: [],
    ...overrides,
  };
}

function change(overrides: Partial<CompositionChange>): CompositionChange {
  return {
    added: [],
    replacedComponents: [],
    replacedMaterials: [],
    removedComponents: [],
    removedMaterials: [],
    finalComposition: [
      { componentId: 'core', materialIds: ['copper', 'zinc'] },
      { componentId: 'sheath', materialIds: ['pvc'] },
    ],
    ...overrides,
  };
}

describe('planCompositionChange', () => {
  it('adds a material to the snapshot’s row of a component it holds, at its place', () => {
    const tin = added({});

    const plan = planCompositionChange(
      snapshot(),
      change({
        added: [tin],
        finalComposition: [
          { componentId: 'core', materialIds: ['copper', 'zinc', 'tin'] },
          { componentId: 'sheath', materialIds: ['pvc'] },
        ],
      }),
    );

    expect(plan.addedMaterials).toEqual([
      { componentRowId: 'row-core', position: 2, line: tin },
    ]);
    expect(plan.addedComponents).toEqual([]);
    expect(plan.movedComponents).toEqual([]);
    expect(plan.movedMaterials).toEqual([]);
  });

  it('adds a component the snapshot lacks as a new row, with its materials, at its place', () => {
    const steel = added({
      componentId: 'armour',
      componentName: 'زره',
      materialId: 'steel',
      materialName: 'فولاد',
      componentPosition: 1,
      materialPosition: 0,
    });

    const plan = planCompositionChange(
      snapshot(),
      change({
        added: [steel],
        finalComposition: [
          { componentId: 'core', materialIds: ['copper', 'zinc'] },
          { componentId: 'armour', materialIds: ['steel'] },
          { componentId: 'sheath', materialIds: ['pvc'] },
        ],
      }),
    );

    expect(plan.addedComponents).toEqual([
      {
        componentId: 'armour',
        name: 'زره',
        position: 1,
        materials: [{ position: 0, line: steel }],
      },
    ]);
    expect(plan.movedComponents).toEqual([{ id: 'row-sheath', position: 2 }]);
  });

  it('swaps a replaced component’s id and name in place, its materials kept', () => {
    const plan = planCompositionChange(
      snapshot(),
      change({
        replacedComponents: [
          {
            previousComponentId: 'core',
            componentId: 'conductor',
            name: 'هادی',
          },
        ],
        finalComposition: [
          { componentId: 'conductor', materialIds: ['copper', 'zinc'] },
          { componentId: 'sheath', materialIds: ['pvc'] },
        ],
      }),
    );

    expect(plan.replacedComponents).toEqual([
      { id: 'row-core', componentId: 'conductor', name: 'هادی' },
    ]);
    expect(plan.movedComponents).toEqual([]);
  });

  it('swaps a replaced material in place, matched by its component after replacement', () => {
    const plan = planCompositionChange(
      snapshot(),
      change({
        replacedComponents: [
          {
            previousComponentId: 'core',
            componentId: 'conductor',
            name: 'هادی',
          },
        ],
        replacedMaterials: [
          {
            componentId: 'conductor',
            previousMaterialId: 'zinc',
            materialId: 'aluminium',
            name: 'آلومینیوم',
          },
        ],
        finalComposition: [
          { componentId: 'conductor', materialIds: ['copper', 'aluminium'] },
          { componentId: 'sheath', materialIds: ['pvc'] },
        ],
      }),
    );

    expect(plan.replacedMaterials).toEqual([
      { id: 'row-zinc', materialId: 'aluminium', name: 'آلومینیوم' },
    ]);
    expect(plan.movedMaterials).toEqual([]);
  });

  it('lays components and materials out in the corrected order, rows it does not know kept after', () => {
    const stored = snapshot();
    stored.push({
      id: 'row-legacy',
      componentId: 'legacy',
      position: 2,
      materials: [{ id: 'row-legacy-m', materialId: 'old', position: 0 }],
    });

    const plan = planCompositionChange(
      stored,
      change({
        added: [added({ componentPosition: 1, materialPosition: 0 })],
        finalComposition: [
          { componentId: 'sheath', materialIds: ['pvc'] },
          { componentId: 'core', materialIds: ['tin', 'zinc', 'copper'] },
        ],
      }),
    );

    expect(plan.movedComponents).toEqual([
      { id: 'row-sheath', position: 0 },
      { id: 'row-core', position: 1 },
    ]);
    expect(plan.addedMaterials[0].position).toBe(0);
    expect(plan.movedMaterials).toEqual([{ id: 'row-copper', position: 2 }]);
  });

  it('adds nothing the snapshot already holds', () => {
    const plan = planCompositionChange(
      snapshot(),
      change({ added: [added({ materialId: 'zinc', materialName: 'روی' })] }),
    );

    expect(plan.addedMaterials).toEqual([]);
  });

  it('plans nothing for a snapshot with no lines', () => {
    const plan = planCompositionChange([], change({ added: [added({})] }));

    expect(plan.addedComponents).toHaveLength(1);
    expect(plan.addedComponents[0].position).toBe(0);
  });

  describe('a removal (issue #147)', () => {
    it('names the row of a removed material, laid out after the lines kept', () => {
      const plan = planCompositionChange(
        snapshot(),
        change({
          removedMaterials: [{ componentId: 'core', materialId: 'copper' }],
          finalComposition: [
            { componentId: 'core', materialIds: ['zinc'] },
            { componentId: 'sheath', materialIds: ['pvc'] },
          ],
        }),
      );

      expect(plan.removedMaterials).toEqual([{ id: 'row-copper' }]);
      expect(plan.removedComponents).toEqual([]);
      expect(plan.movedMaterials).toEqual([
        { id: 'row-zinc', position: 0 },
        { id: 'row-copper', position: 1 },
      ]);
    });

    it('names the row of a removed component alone, not its materials, laid out after the components kept', () => {
      const plan = planCompositionChange(
        snapshot(),
        change({
          removedComponents: [{ componentId: 'core' }],
          finalComposition: [{ componentId: 'sheath', materialIds: ['pvc'] }],
        }),
      );

      expect(plan.removedComponents).toEqual([{ id: 'row-core' }]);
      expect(plan.removedMaterials).toEqual([]);
      expect(plan.movedComponents).toEqual([
        { id: 'row-sheath', position: 0 },
        { id: 'row-core', position: 1 },
      ]);
    });

    it('matches a removed material by its component after replacement', () => {
      const plan = planCompositionChange(
        snapshot(),
        change({
          replacedComponents: [
            {
              previousComponentId: 'core',
              componentId: 'conductor',
              name: 'هادی',
            },
          ],
          removedMaterials: [{ componentId: 'conductor', materialId: 'zinc' }],
          finalComposition: [
            { componentId: 'conductor', materialIds: ['copper'] },
            { componentId: 'sheath', materialIds: ['pvc'] },
          ],
        }),
      );

      expect(plan.removedMaterials).toEqual([{ id: 'row-zinc' }]);
    });

    it('names nothing for a line the snapshot does not hold', () => {
      const plan = planCompositionChange(
        snapshot(),
        change({
          removedMaterials: [{ componentId: 'core', materialId: 'tin' }],
          removedComponents: [{ componentId: 'armour' }],
        }),
      );

      expect([plan.removedComponents, plan.removedMaterials]).toEqual([[], []]);
    });

    // Review (issue #147): a line removed and added again in one correction
    // is still the record's — its row kept, never both skipped as held and
    // deleted as removed.
    it('keeps the row of a material removed and added again, naming it re-added with its line', () => {
      const tin = added({ materialId: 'zinc', materialName: 'روی' });

      const plan = planCompositionChange(
        snapshot(),
        change({
          added: [tin],
          removedMaterials: [{ componentId: 'core', materialId: 'zinc' }],
        }),
      );

      expect([
        plan.removedMaterials,
        plan.addedMaterials,
        plan.readdedMaterials,
      ]).toEqual([[], [], [{ id: 'row-zinc', line: tin }]]);
    });

    it('keeps the row of a component removed and added again, its materials not added again removed', () => {
      const pvc = added({
        componentId: 'sheath',
        componentName: 'روکش',
        materialId: 'pvc',
        materialName: 'PVC',
        componentPosition: 1,
        materialPosition: 0,
      });
      const xlpe = added({
        componentId: 'sheath',
        componentName: 'روکش',
        materialId: 'xlpe',
        materialName: 'XLPE',
        componentPosition: 1,
        materialPosition: 1,
      });
      const stored = snapshot();
      stored[1] = {
        ...stored[1],
        materials: [
          ...stored[1].materials,
          { id: 'row-steel', materialId: 'steel', position: 1 },
        ],
      };

      const plan = planCompositionChange(
        stored,
        change({
          added: [pvc, xlpe],
          removedComponents: [{ componentId: 'sheath' }],
          finalComposition: [
            { componentId: 'core', materialIds: ['copper', 'zinc'] },
            { componentId: 'sheath', materialIds: ['pvc', 'xlpe'] },
          ],
        }),
      );

      expect(plan.removedComponents).toEqual([]);
      expect(plan.removedMaterials).toEqual([{ id: 'row-steel' }]);
      expect(plan.readdedMaterials).toEqual([{ id: 'row-pvc', line: pvc }]);
      expect(plan.addedMaterials).toEqual([
        { componentRowId: 'row-sheath', position: 1, line: xlpe },
      ]);
      expect(plan.movedMaterials).toEqual([{ id: 'row-steel', position: 2 }]);
    });
  });
});
