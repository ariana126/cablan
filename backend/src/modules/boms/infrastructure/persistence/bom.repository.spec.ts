import { BomRecord } from './bom.mapper';
import { toCreateInput, toUpdateInput } from './bom.repository';

function bomRecord(overrides: Partial<BomRecord> = {}): BomRecord {
  return {
    id: 'bom-1',
    manufacturingInstructionId: 'mi-1',
    standardBomId: 'standard-bom-1',
    repointed: false,
    miCode: '1234',
    productName: 'Product 1',
    productCode: 'P-1',
    standardLength: 305,
    sampleLength: null,
    orderNumber: 'SO-1234',
    trackingNumber: 'TN-5678',
    description: null,
    registeredBy: 'Sina',
    approvalStatus: 'approved',
    reviewedBy: 'مصطفی',
    managementNote: 'وزن مس اصلاح شد',
    pendingReviewChanges: [],
    editHistory: [],
    resampledFromId: null,
    components: [
      {
        componentId: 'component-1',
        name: 'Bolt',
        materials: [
          { materialId: 'material-1', name: 'Steel Rod', weight: 150 },
        ],
      },
    ],
    ...overrides,
  };
}

describe('toCreateInput', () => {
  it('stamps createdAt from the given instant, not the database default', () => {
    const frozenInstant = new Date('2024-06-21T08:30:00.000Z');

    const result = toCreateInput(bomRecord(), frozenInstant);

    expect(result.createdAt).toBe(frozenInstant);
  });

  it('carries every field of the record through unchanged', () => {
    const record = bomRecord();

    const result = toCreateInput(record, new Date('2024-06-21T08:30:00.000Z'));

    expect(result.id).toBe(record.id);
    expect(result.manufacturingInstructionId).toBe('mi-1');
    expect(result.standardBomId).toBe(record.standardBomId);
    expect(result.miCode).toBe(record.miCode);
    expect(result.productName).toBe(record.productName);
    expect(result.standardLength).toBe(record.standardLength);
    expect(result.orderNumber).toBe(record.orderNumber);
    expect(result.trackingNumber).toBe(record.trackingNumber);
    expect(result.description).toBe(record.description);
    expect(result.registeredBy).toBe(record.registeredBy);
    expect(result.approvalStatus).toBe('approved');
    expect(result.reviewedBy).toBe('مصطفی');
    expect(result.managementNote).toBe('وزن مس اصلاح شد');
    expect(result.pendingReviewChanges).toEqual([]);
    expect(result.editHistory).toEqual([]);
    expect(result.components).toEqual({
      create: [
        {
          componentId: 'component-1',
          name: 'Bolt',
          position: 0,
          materials: {
            create: [
              {
                materialId: 'material-1',
                name: 'Steel Rod',
                weight: 150,
                position: 0,
              },
            ],
          },
        },
      ],
    });
  });

  it('carries the daily BOM a re-sample re-samples', () => {
    const result = toCreateInput(
      bomRecord({ resampledFromId: 'bom-0' }),
      new Date('2024-06-21T08:30:00.000Z'),
    );

    expect(result.resampledFromId).toBe('bom-0');
  });

  it("records each component's and each material's position from its index in the composition", () => {
    const record = bomRecord({
      components: [
        {
          componentId: 'component-1',
          name: 'Core',
          materials: [
            { materialId: 'material-1', name: 'Copper', weight: 2 },
            { materialId: 'material-2', name: 'Tin', weight: 1 },
          ],
        },
        {
          componentId: 'component-2',
          name: 'Sheath',
          materials: [{ materialId: 'material-3', name: 'PVC', weight: 4 }],
        },
      ],
    });

    const result = toCreateInput(record, new Date('2024-06-21T08:30:00.000Z'));

    expect(
      result.components.create.map((component) => ({
        name: component.name,
        position: component.position,
        materials: component.materials.create.map((material) => [
          material.name,
          material.position,
        ]),
      })),
    ).toEqual([
      {
        name: 'Core',
        position: 0,
        materials: [
          ['Copper', 0],
          ['Tin', 1],
        ],
      },
      { name: 'Sheath', position: 1, materials: [['PVC', 0]] },
    ]);
  });
});

describe('toCreateInput, for a daily BOM whose MI has no standard BOM yet', () => {
  it('registers it unpinned', () => {
    const result = toCreateInput(
      bomRecord({ standardBomId: null }),
      new Date('2024-06-21T08:30:00.000Z'),
    );

    expect(result.standardBomId).toBeNull();
  });
});

// Late pinning (ADR 0011): a pin committed by a standard BOM's registration
// after this daily BOM was loaded must survive its save.
describe('toUpdateInput', () => {
  it.each([
    ['a pinned', 'standard-bom-1'],
    ['an unpinned', null],
  ])(
    'never writes the pin on an ordinary save of %s daily BOM',
    (_, standardBomId) => {
      const update = toUpdateInput(bomRecord({ standardBomId }));

      expect(update).not.toHaveProperty('standardBomId');
    },
  );

  it('writes the pin outright on a re-point — to another MI’s current, or to none', () => {
    const repointed = toUpdateInput(
      bomRecord({
        manufacturingInstructionId: 'mi-2',
        standardBomId: null,
        repointed: true,
      }),
    );

    expect(repointed).toMatchObject({
      manufacturingInstructionId: 'mi-2',
      standardBomId: null,
    });
  });

  it('carries the MI and its clone', () => {
    expect(toUpdateInput(bomRecord())).toMatchObject({
      manufacturingInstructionId: 'mi-1',
      miCode: '1234',
      productName: 'Product 1',
      standardLength: 305,
    });
  });
});
