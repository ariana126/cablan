import { Bom } from '@boms/domain/bom.aggregate';
import { BomComponentLine } from '@boms/domain/value/bom-component-line.vo';
import { BomMaterialLine } from '@boms/domain/value/bom-material-line.vo';
import { OrderNumber } from '@boms/domain/value/order-number.vo';
import { SampleLength } from '@boms/domain/value/sample-length.vo';
import { TrackingNumber } from '@boms/domain/value/tracking-number.vo';
import { Weight } from '@boms/domain/value/weight.vo';
import { Identity } from '@framework/domain';

import { BomMapper } from './bom.mapper';

function rejectedBom(): Bom {
  const bom = Bom.registerUnsampled(
    Identity.new(),
    '1234',
    'Product 1',
    'P-1',
    305,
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
  bom.reject('مصطفی', 'وزن مس خارج از محدوده است');
  return bom;
}

describe('BomMapper', () => {
  it('round-trips the daily BOM a re-sample re-samples', () => {
    const source = rejectedBom();
    const resample = source.resample(
      true,
      source.standardBomId(),
      'Product 1',
      'P-1',
      305,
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
      source.standardBomId(),
      'Product 1',
      'P-1',
      305,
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
});
