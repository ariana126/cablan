import { ApprovalStatus } from '@boms/domain/value/approval-status';

import { toExportRecord, toWhereInput } from './bom-report.repository';

// `toExportRecord`'s input is the row shape `prisma.bom.findMany` returns
// once `components`/`materials` are included — built by hand here rather
// than through Prisma, mirroring `bom.repository.spec.ts`'s `bomRecord()`,
// since this transformation is the only part of `exportRecords()` that is
// unit-testable without a real database (see
// `handbook:test-guideline`'s "Database Testing").
function bomWithComposition(
  overrides: Partial<Parameters<typeof toExportRecord>[0]> = {},
): Parameters<typeof toExportRecord>[0] {
  return {
    id: 'bom-1',
    manufacturingInstructionId: 'mi-1',
    standardBomId: 'standard-bom-1',
    miCode: '1001',
    productName: 'Product 1',
    productCode: 'P-1',
    standardLength: 305,
    sampleLength: null,
    orderNumber: 'ORD-2001',
    trackingNumber: 'TRK-3001',
    description: 'Quality check',
    registeredBy: 'Sina',
    approvalStatus: 'approved',
    reviewedBy: 'مصطفی',
    managementNote: 'وزن مس اصلاح شد',
    pendingReviewChanges: [],
    editHistory: [],
    createdAt: new Date('2026-06-22T04:00:00.000Z'),
    updatedAt: new Date('2026-06-22T04:00:00.000Z'),
    registrationSequence: 1,
    resampledFromId: null,
    components: [
      {
        id: 'bom-component-1',
        bomId: 'bom-1',
        componentId: 'component-1',
        name: 'Bolt',
        position: 0,
        materials: [
          {
            id: 'bom-material-1',
            bomComponentId: 'bom-component-1',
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
  it('maps every field but its own and its MI’s ids, and formats registeredAt as createdAt', () => {
    const result = toExportRecord(bomWithComposition());

    expect(result).toEqual({
      orderNumber: 'ORD-2001',
      trackingNumber: 'TRK-3001',
      registeredAt: new Date('2026-06-22T04:00:00.000Z'),
      registeredBy: 'Sina',
      standardBomId: 'standard-bom-1',
      miCode: '1001',
      standardLength: 305,
      productName: 'Product 1',
      productCode: 'P-1',
      description: 'Quality check',
      approvalStatus: 'approved',
      reviewedBy: 'مصطفی',
      managementNote: 'وزن مس اصلاح شد',
      components: [
        {
          componentId: 'component-1',
          name: 'Bolt',
          materials: [
            { materialId: 'material-1', name: 'Steel Rod', weight: 150 },
          ],
        },
      ],
    });
  });

  it('carries a daily BOM waiting for a standard BOM as unpinned (ADR 0011)', () => {
    expect(
      toExportRecord(bomWithComposition({ standardBomId: null })).standardBomId,
    ).toBeNull();
  });

  it('carries an unmeasured line’s weight as null (issue #136)', () => {
    const [row] = bomWithComposition().components;
    const result = toExportRecord(
      bomWithComposition({
        components: [
          { ...row, materials: [{ ...row.materials[0], weight: null }] },
        ],
      }),
    );

    expect(result.components[0].materials[0].weight).toBeNull();
  });

  it('carries a null description through unchanged', () => {
    const result = toExportRecord(bomWithComposition({ description: null }));

    expect(result.description).toBeNull();
  });

  it('drops component and material ids, keeping only their names', () => {
    const result = toExportRecord(bomWithComposition());

    expect(result.components[0]).not.toHaveProperty('id');
    expect(result.components[0].materials[0]).not.toHaveProperty('id');
  });
});

describe('toWhereInput reviewer filter', () => {
  it('leaves the reviewer unfiltered when the filter is absent', () => {
    expect(toWhereInput({})).toEqual({});
  });

  it('matches nothing for an empty reviewer list', () => {
    expect(toWhereInput({ reviewers: [] })).toEqual({
      AND: [{ reviewedBy: { in: [] } }],
    });
  });

  it('matches the named reviewers', () => {
    expect(toWhereInput({ reviewers: ['مصطفی'] })).toEqual({
      AND: [{ reviewedBy: { in: ['مصطفی'] } }],
    });
  });

  it("reads '' as a BOM with no reviewer", () => {
    expect(toWhereInput({ reviewers: [''] })).toEqual({
      AND: [{ reviewedBy: null }],
    });
  });

  it("matches the named reviewers or no reviewer when '' is among them", () => {
    expect(toWhereInput({ reviewers: ['مصطفی', ''] })).toEqual({
      AND: [{ OR: [{ reviewedBy: { in: ['مصطفی'] } }, { reviewedBy: null }] }],
    });
  });

  it('keeps every filter as its own condition, so one cannot overwrite another', () => {
    expect(
      toWhereInput({
        productNames: ['کابل شبکه U/UTP 0.42 LEGRAND'],
        approvalStatuses: [ApprovalStatus.Approved],
        reviewers: ['مصطفی', ''],
      }),
    ).toEqual({
      AND: [
        { productName: { in: ['کابل شبکه U/UTP 0.42 LEGRAND'] } },
        { approvalStatus: { in: ['approved'] } },
        { OR: [{ reviewedBy: { in: ['مصطفی'] } }, { reviewedBy: null }] },
      ],
    });
  });
});

describe('toWhereInput order and tracking number filters', () => {
  it('matches the selected MI codes against the MI code the daily BOM cloned', () => {
    expect(toWhereInput({ miCodes: ['1001'] })).toEqual({
      AND: [{ miCode: { in: ['1001'] } }],
    });
  });

  it('matches the selected order numbers', () => {
    expect(toWhereInput({ orderNumbers: ['ORD-2001', 'ORD-2003'] })).toEqual({
      AND: [{ orderNumber: { in: ['ORD-2001', 'ORD-2003'] } }],
    });
  });

  it('matches nothing for an empty order number list', () => {
    expect(toWhereInput({ orderNumbers: [] })).toEqual({
      AND: [{ orderNumber: { in: [] } }],
    });
  });

  it('matches the selected tracking numbers', () => {
    expect(toWhereInput({ trackingNumbers: ['TRK-3002'] })).toEqual({
      AND: [{ trackingNumber: { in: ['TRK-3002'] } }],
    });
  });

  it('matches nothing for an empty tracking number list', () => {
    expect(toWhereInput({ trackingNumbers: [] })).toEqual({
      AND: [{ trackingNumber: { in: [] } }],
    });
  });

  it('matches the selected controllers', () => {
    expect(toWhereInput({ registeredByUsers: ['مصطفی'] })).toEqual({
      AND: [{ registeredBy: { in: ['مصطفی'] } }],
    });
  });
});

describe('toWhereInput shift windows', () => {
  const morning = {
    start: new Date('2024-06-21T03:30:00.000Z'),
    end: new Date('2024-06-21T11:30:00.000Z'),
  };
  const night = {
    start: new Date('2024-07-22T19:30:00.000Z'),
    end: new Date('2024-07-23T03:30:00.000Z'),
  };

  it('matches a registration inside any window, the end excluded', () => {
    expect(toWhereInput({ registeredInWindows: [morning, night] })).toEqual({
      AND: [
        {
          OR: [
            { createdAt: { gte: morning.start, lt: morning.end } },
            { createdAt: { gte: night.start, lt: night.end } },
          ],
        },
      ],
    });
  });

  it('matches nothing for an empty window list', () => {
    expect(toWhereInput({ registeredInWindows: [] })).toEqual({
      AND: [{ id: { in: [] } }],
    });
  });

  it('adds no condition for absent windows', () => {
    expect(toWhereInput({ registeredInWindows: undefined })).toEqual({});
  });
});
