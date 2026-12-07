import { toExportRecord, toWhereInput } from './standard-bom-report.repository';

// `toExportRecord`'s input is the row shape `prisma.standardBom.findMany`
// returns once `components`/`materials` are included — built by hand here
// rather than through Prisma, mirroring `bom-report.repository.spec.ts`'s
// `bomWithComposition()`, since this transformation is the only part of
// `exportRecords()` that is unit-testable without a real database (see
// src/modules/manufacturing-instructions/CLAUDE.md and `handbook:test-guideline`'s
// "Database Testing").
function standardBomWithComposition(
  overrides: Partial<Parameters<typeof toExportRecord>[0]> = {},
): Parameters<typeof toExportRecord>[0] {
  return {
    id: 'standard-bom-1',
    manufacturingInstructionId: 'mi-1',
    active: true,
    description: 'Quality check',
    createdAt: new Date('2026-06-22T04:00:00.000Z'),
    updatedAt: new Date('2026-06-22T04:00:00.000Z'),
    registrationSequence: 1,
    manufacturingInstruction: {
      id: 'mi-1',
      miCode: '1001',
      standardLength: 305,
      productId: 'product-1',
      productName: 'Product 1',
      productCode: 'P-1',
      createdAt: new Date('2026-06-22T04:00:00.000Z'),
      updatedAt: new Date('2026-06-22T04:00:00.000Z'),
    },
    components: [
      {
        id: 'standard-bom-component-1',
        standardBomId: 'standard-bom-1',
        componentId: 'component-1',
        name: 'Bolt',
        position: 0,
        materials: [
          {
            id: 'standard-bom-material-1',
            standardBomComponentId: 'standard-bom-component-1',
            materialId: 'material-1',
            name: 'Steel Rod',
            weight: 150,
            position: 0,
          },
        ],
      },
    ],
    ...overrides,
  };
}

describe('toExportRecord', () => {
  it('maps every field it exports, its MI’s read through the MI, dropping ids', () => {
    const result = toExportRecord(standardBomWithComposition(), true);

    expect(result).toEqual({
      miCode: '1001',
      standardLength: 305,
      isCurrent: true,
      active: true,
      productName: 'Product 1',
      description: 'Quality check',
      components: [
        {
          name: 'Bolt',
          materials: [{ name: 'Steel Rod', weight: 150 }],
        },
      ],
    });
  });

  it('carries a null description through unchanged', () => {
    const result = toExportRecord(
      standardBomWithComposition({ description: null }),
      true,
    );

    expect(result.description).toBeNull();
  });

  it('carries active: false through unchanged', () => {
    const result = toExportRecord(
      standardBomWithComposition({ active: false }),
      true,
    );

    expect(result.active).toBe(false);
  });

  // «جاری» is never «فعال»: a current standard BOM may be inactive.
  it('carries whether it is current apart from its active flag', () => {
    const result = toExportRecord(
      standardBomWithComposition({ active: false }),
      true,
    );

    expect([result.isCurrent, result.active]).toEqual([true, false]);
  });

  it('drops component and material ids, keeping only their names', () => {
    const result = toExportRecord(standardBomWithComposition(), false);

    expect(result.components[0]).not.toHaveProperty('id');
    expect(result.components[0].materials[0]).not.toHaveProperty('id');
  });
});

describe('toWhereInput MI code filter', () => {
  it('leaves the MI code unfiltered when the filter is absent', () => {
    expect(toWhereInput({})).toEqual({});
  });

  it('matches the selected MI codes', () => {
    expect(toWhereInput({ miCodes: ['1001', '1004'] })).toEqual({
      manufacturingInstruction: { miCode: { in: ['1001', '1004'] } },
    });
  });

  it('matches nothing for an empty MI code list', () => {
    expect(toWhereInput({ miCodes: [] })).toEqual({
      manufacturingInstruction: { miCode: { in: [] } },
    });
  });

  it('combines the MI code filter with the other filters', () => {
    expect(
      toWhereInput({
        miCodes: ['1001'],
        productNames: ['کابل شبکه U/UTP 0.42 LEGRAND'],
      }),
    ).toEqual({
      manufacturingInstruction: {
        productName: { in: ['کابل شبکه U/UTP 0.42 LEGRAND'] },
        miCode: { in: ['1001'] },
      },
    });
  });
});
