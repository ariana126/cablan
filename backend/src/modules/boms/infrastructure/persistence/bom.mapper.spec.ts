import { Bom } from '@boms/domain/bom.aggregate';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomEditContext } from '@boms/domain/value/bom-edit-context.vo';
import { BomEditSource } from '@boms/domain/value/bom-edit-source';
import { BomEditor } from '@boms/domain/value/bom-editor.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { MiClone } from '@boms/domain/value/mi-clone';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { Identity, Role } from '@framework/domain';

import { BomMapper } from './bom.mapper';

const mi = MiClone.of({
  manufacturingInstructionId: Identity.new(),
  miCode: '1234',
  productName: 'Product 1',
  productCode: 'P-1',
  standardLength: 305,
});

function registered(standardBomId: Identity | null = Identity.new()): Bom {
  return Bom.registerUnsampled(
    mi,
    standardBomId,
    OrderNumber.fromString('SO-1234'),
    TrackingNumber.fromString('TN-5678'),
    undefined,
    'Sina',
    [
      BomComponentLine.of(Identity.new(), 'Bolt', [
        BomMaterialLine.of(Identity.new(), 'Steel Rod', Weight.ofGrams(150)),
      ]),
    ],
  );
}

function rejectedBom(): Bom {
  const bom = registered();
  bom.reject('مصطفی', 'وزن مس خارج از محدوده است');
  return bom;
}

describe('BomMapper', () => {
  it('round-trips the daily BOM a re-sample re-samples', () => {
    const source = rejectedBom();
    const resample = source.resample(
      true,
      { mi, currentStandardBomId: source.standardBomId() },
      SampleLength.ofCentimetres(100),
      source.components(),
      undefined,
      'یاشار',
    );

    const record = BomMapper.toPersistence(resample);
    const restored = BomMapper.toDomain({ ...record, updatedAt: new Date() });

    expect(record.resampledFromId).toBe(source.id.asString());
    expect(restored.resampledFromId()).toEqual(source.id);
  });

  it('round-trips an unmeasured line as a null weight (issue #136)', () => {
    const record = BomMapper.toPersistence(rejectedBom());
    const unmeasured = {
      ...record,
      updatedAt: new Date(),
      components: [
        {
          ...record.components[0],
          materials: [
            ...record.components[0].materials,
            {
              materialId: Identity.new().asString(),
              name: 'قلع',
              weight: null,
            },
          ],
        },
      ],
    };

    const restored = BomMapper.toDomain(unmeasured);

    expect(restored.components()[0].materials()[1].weight()).toBeNull();
    expect(
      BomMapper.toPersistence(restored).components[0].materials[1].weight,
    ).toBeNull();
  });

  it('round-trips the sample length, in centimetres (issue #143)', () => {
    const source = rejectedBom();
    const resample = source.resample(
      true,
      { mi, currentStandardBomId: source.standardBomId() },
      SampleLength.ofCentimetres(25),
      source.components(),
      undefined,
      'یاشار',
    );

    const record = BomMapper.toPersistence(resample);
    const restored = BomMapper.toDomain({ ...record, updatedAt: new Date() });

    expect(record.sampleLength).toBe(25);
    expect(restored.sampleLength()?.centimetres()).toBe(25);
  });

  it('round-trips a daily BOM registered without a sample length as none', () => {
    const record = BomMapper.toPersistence(rejectedBom());
    const restored = BomMapper.toDomain({ ...record, updatedAt: new Date() });

    expect(record.sampleLength).toBeNull();
    expect(restored.sampleLength()).toBeNull();
  });

  it('keeps an ordinary registration linked to no other daily BOM', () => {
    const record = BomMapper.toPersistence(rejectedBom());
    const restored = BomMapper.toDomain({ ...record, updatedAt: new Date() });

    expect(record.resampledFromId).toBeNull();
    expect(restored.resampledFromId()).toBeNull();
  });

  // ADR 0011: the MI it is made by, and its pin — none while its MI has no
  // standard BOM.
  it('round-trips its MI and its pin', () => {
    const record = BomMapper.toPersistence(rejectedBom());
    const restored = BomMapper.toDomain({ ...record, updatedAt: new Date() });

    expect(record).toMatchObject({
      manufacturingInstructionId: mi.manufacturingInstructionId().asString(),
      miCode: '1234',
      productName: 'Product 1',
      productCode: 'P-1',
      standardLength: 305,
    });
    expect(restored.manufacturingInstructionId()).toEqual(
      mi.manufacturingInstructionId(),
    );
    expect(restored.standardBomId()?.asString()).toBe(record.standardBomId);
  });

  it('round-trips a daily BOM waiting for a standard BOM as unpinned', () => {
    const record = BomMapper.toPersistence(registered(null));
    const restored = BomMapper.toDomain({ ...record, updatedAt: new Date() });

    expect(record.standardBomId).toBeNull();
    expect(restored.standardBomId()).toBeNull();
  });

  it('marks only a re-pointed daily BOM as one whose save replaces the pin', () => {
    const ordinary = registered();
    const repointed = registered();
    repointed.editRepointed(
      repointed.orderNumber(),
      repointed.trackingNumber(),
      repointed.description(),
      {
        mi: MiClone.of({
          manufacturingInstructionId: Identity.new(),
          miCode: '1235',
          productName: 'Product 1',
          productCode: 'P-1',
          standardLength: 500,
        }),
        currentStandardBomId: null,
        components: repointed.components(),
      },
      BomEditContext.of(
        'نیکروش',
        BomEditor.withRole(Role.QcInspector),
        BomEditSource.DailyBoms,
        'اصلاح ثبت',
        new Date('2026-12-01T10:00:00.000Z'),
      ),
    );

    expect([
      BomMapper.toPersistence(ordinary).repointed,
      BomMapper.toPersistence(repointed).repointed,
    ]).toEqual([false, true]);
  });
});
