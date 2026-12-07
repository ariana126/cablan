import { MiClone } from '@boms/domain/value/mi-clone';
import { Identity, Role } from '@framework/domain';

import { Bom } from './bom.aggregate';
import { BomDeleted } from './events/bom-deleted.event';
import { BomEdited } from './events/bom-edited.event';
import { MaterialWeightRequired } from './exceptions/material-weight-required.exception';
import { BomComponentLine } from './value/bom-component-line.vo';
import { BomEditContext } from './value/bom-edit-context.vo';
import { BomEditSource } from './value/bom-edit-source';
import { BomEditor } from './value/bom-editor.vo';
import { BomMaterialLine } from './value/bom-material-line.vo';
import { BomReview } from './value/bom-review.vo';
import { OrderNumber } from './value/order-number.vo';
import { PendingReviewEdits } from './value/pending-review-edits.vo';
import { SampleLength } from './value/sample-length.vo';
import { TrackingNumber } from './value/tracking-number.vo';
import { Weight } from './value/weight.vo';

// Issue #136: a line the System Admin's correction of a product adds to a
// daily BOM registered before it was never weighed — an unmeasured line,
// `null` weight. Registration and re-sampling still weigh every line; an
// edit may leave unmeasured only a line that already is.
const core = Identity.new();
const copper = Identity.new();
const tin = Identity.new();
const zinc = Identity.new();

const CORRECTION = BomEditContext.of(
  'نیکروش',
  BomEditor.withRole(Role.QcInspector),
  BomEditSource.DailyBoms,
  'اندازه گیری قلع',
  new Date('2024-09-05T06:30:00.000Z'),
);

const grams = (value: number) => Weight.ofGrams(value);

function coreLine(tinWeight: Weight | null): BomComponentLine {
  return BomComponentLine.of(core, 'مغزی', [
    BomMaterialLine.of(copper, 'مس', grams(150)),
    BomMaterialLine.of(tin, 'قلع', tinWeight),
  ]);
}

/** A daily BOM as stored after the correction added «قلع», unmeasured. */
function withUnmeasuredTin(review = BomReview.pending()): Bom {
  return Bom.fromPersistence(
    Identity.new(),
    MiClone.of({
      manufacturingInstructionId: Identity.new(),
      miCode: 'MI-100',
      productName: 'کابل NYY',
      productCode: 'P-1',
      standardLength: 305,
    }),
    Identity.new(),
    OrderNumber.fromString('ORD-5001'),
    TrackingNumber.fromString('TRK-5001'),
    undefined,
    'نیکروش',
    null,
    [coreLine(null)],
    review,
    PendingReviewEdits.none(),
    [],
    null,
  );
}

function edit(bom: Bom, components: BomComponentLine[]): void {
  bom.edit(
    bom.orderNumber(),
    bom.trackingNumber(),
    bom.description(),
    components,
    CORRECTION,
  );
}

function registered(components: BomComponentLine[]): Bom {
  return Bom.registerUnsampled(
    MiClone.of({
      manufacturingInstructionId: Identity.new(),
      miCode: 'MI-100',
      productName: 'کابل NYY',
      productCode: 'P-1',
      standardLength: 305,
    }),
    Identity.new(),
    OrderNumber.fromString('ORD-5001'),
    TrackingNumber.fromString('TRK-5001'),
    undefined,
    'نیکروش',
    components,
  );
}

// What `act` throws — `toThrow()` cannot take an exception class whose
// constructor is private, as the domain's named-constructor exceptions are.
function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('a daily BOM line left unmeasured (issue #136)', () => {
  it('is a line without a weight', () => {
    const sut = BomMaterialLine.of(tin, 'قلع', null);

    expect(sut.weight()).toBeNull();
  });

  it('refuses registering a daily BOM with an unmeasured line', () => {
    expect(errorThrownBy(() => registered([coreLine(null)]))).toBeInstanceOf(
      MaterialWeightRequired,
    );
  });

  it('refuses re-sampling with an unmeasured line', () => {
    const source = withUnmeasuredTin(
      BomReview.rejectedBy('مصطفی', 'وزن مس خارج از محدوده است'),
    );

    expect(
      errorThrownBy(() =>
        source.resample(
          true,
          {
            mi: MiClone.of({
              manufacturingInstructionId: source.manufacturingInstructionId(),
              miCode: source.miCode(),
              productName: 'کابل NYY',
              productCode: 'P-1',
              standardLength: 305,
            }),
            currentStandardBomId: Identity.new(),
          },
          SampleLength.ofCentimetres(100),
          [coreLine(null)],
          undefined,
          'یاشار',
        ),
      ),
    ).toBeInstanceOf(MaterialWeightRequired);
  });

  it('keeps a line unmeasured through an edit that leaves it so, as no change', () => {
    const sut = withUnmeasuredTin();

    edit(sut, [coreLine(null)]);

    expect(sut.components()[0].materials()[1].weight()).toBeNull();
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('measures an unmeasured line through an edit, reading it as a weight from none', () => {
    const sut = withUnmeasuredTin();

    edit(sut, [coreLine(grams(20))]);

    expect(sut.components()[0].materials()[1].weight()).toEqual(grams(20));
    expect(sut.editHistory()[0].changes()).toEqual([
      'وزن جز مغزی مواد اولیه قلع از - به 20 تغییر کرد',
    ]);
  });

  it('records the unmeasured weight as null in the composition before', () => {
    const sut = withUnmeasuredTin();

    edit(sut, [coreLine(grams(20))]);

    const [event] = sut.releaseEvents();
    expect((event as BomEdited).replacedComposition?.previous).toEqual([
      {
        name: 'مغزی',
        materials: [
          { name: 'مس', weightInGrams: 150 },
          { name: 'قلع', weightInGrams: null },
        ],
      },
    ]);
  });

  it('refuses an edit leaving a measured line unmeasured, changing nothing', () => {
    const sut = withUnmeasuredTin();

    expect(
      errorThrownBy(() =>
        edit(sut, [
          BomComponentLine.of(core, 'مغزی', [
            BomMaterialLine.of(copper, 'مس', null),
            BomMaterialLine.of(tin, 'قلع', null),
          ]),
        ]),
      ),
    ).toBeInstanceOf(MaterialWeightRequired);
    expect(sut.components()[0].materials()[0].weight()).toEqual(grams(150));
  });

  it('refuses an edit adding a line unmeasured', () => {
    const sut = withUnmeasuredTin();

    expect(
      errorThrownBy(() =>
        edit(sut, [
          BomComponentLine.of(core, 'مغزی', [
            BomMaterialLine.of(copper, 'مس', grams(150)),
            BomMaterialLine.of(tin, 'قلع', null),
            BomMaterialLine.of(zinc, 'روی', null),
          ]),
        ]),
      ),
    ).toBeInstanceOf(MaterialWeightRequired);
  });

  it('names the line whose weight is required', () => {
    const sut = withUnmeasuredTin();
    let refusal: unknown;
    try {
      edit(sut, [
        BomComponentLine.of(core, 'مغزی', [
          BomMaterialLine.of(copper, 'مس', null),
          BomMaterialLine.of(tin, 'قلع', null),
        ]),
      ]);
    } catch (error) {
      refusal = error;
    }

    expect(refusal).toMatchObject({
      componentId: core.asString(),
      materialId: copper.asString(),
    });
  });

  it('reads an unmeasured line removed by an edit as removed with no weight', () => {
    const sut = withUnmeasuredTin();

    edit(sut, [
      BomComponentLine.of(core, 'مغزی', [
        BomMaterialLine.of(copper, 'مس', grams(150)),
      ]),
    ]);

    expect(sut.editHistory()[0].changes()).toEqual([
      'مواد اولیه قلع با وزن - از جز مغزی حذف شد',
    ]);
  });

  it('carries the unmeasured weight as null in a deletion snapshot', () => {
    const sut = withUnmeasuredTin();

    sut.delete();

    const [event] = sut.releaseEvents();
    expect((event as BomDeleted).snapshot.components[0].materials[1]).toEqual({
      name: 'قلع',
      weightInGrams: null,
    });
  });
});
