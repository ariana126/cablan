import { MiClone } from '@boms/domain/value/mi-clone';
import { Identity, Role } from '@framework/domain';

import { Bom } from './bom.aggregate';
import { BomEdited } from './events/bom-edited.event';
import { BomRegistered } from './events/bom-registered.event';
import { BomReturnedToPending } from './events/bom-returned-to-pending.event';
import { EditReasonRequired } from './exceptions/edit-reason-required.exception';
import { MaterialWeightTooSmall } from './exceptions/material-weight-too-small.exception';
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

// Issue #143: a daily BOM keeps the length of the sample its per-metre
// weights were computed from. Correcting the length rescales the measured
// weights in proportion, unless the edit sends the weights itself.
const core = Identity.new();
const copper = Identity.new();
const tin = Identity.new();

const cm = (centimetres: number) => SampleLength.ofCentimetres(centimetres);

function correction(reason: string | undefined = 'اصلاح طول'): BomEditContext {
  return BomEditContext.of(
    'نیکروش',
    BomEditor.withRole(Role.QcInspector),
    BomEditSource.DailyBoms,
    reason,
    new Date('2024-09-05T06:30:00.000Z'),
  );
}

function coreLine(
  copperGrams: number,
  tinGrams: number | null = 2,
): BomComponentLine {
  return BomComponentLine.of(core, 'مغزی', [
    BomMaterialLine.of(copper, 'مسی', Weight.ofGrams(copperGrams)),
    BomMaterialLine.of(
      tin,
      'قلع',
      tinGrams === null ? null : Weight.ofGrams(tinGrams),
    ),
  ]);
}

function registerSample(
  sampleLength: SampleLength,
  sample: BomComponentLine[],
): Bom {
  return Bom.register(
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
    sampleLength,
    sample,
  );
}

/**
 * A daily BOM storing `copperPerMetre` g and 2 g per metre, registered from
 * the sample weights that give them on `sampleLength` (or, without one, as a
 * daily BOM registered before issue #143, its weights stored as given).
 */
function registered(
  sampleLength: SampleLength | null,
  copperPerMetre = 3,
): Bom {
  const bom =
    sampleLength === null
      ? Bom.registerUnsampled(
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
          [coreLine(copperPerMetre)],
        )
      : registerSample(sampleLength, [
          coreLine(
            (copperPerMetre * sampleLength.centimetres()) / 100,
            (2 * sampleLength.centimetres()) / 100,
          ),
        ]);
  bom.releaseEvents();
  return bom;
}

/** A daily BOM as stored, with a line left unmeasured (issue #136). */
function storedWithUnmeasuredTin(sampleLength: SampleLength | null): Bom {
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
    sampleLength,
    [coreLine(3, null)],
    BomReview.pending(),
    PendingReviewEdits.none(),
    [],
    null,
  );
}

function editLength(
  bom: Bom,
  sampleLength: SampleLength | undefined,
  components?: BomComponentLine[],
  context: BomEditContext = correction(),
): void {
  bom.edit(
    bom.orderNumber(),
    bom.trackingNumber(),
    bom.description(),
    components,
    context,
    sampleLength,
  );
}

function weightsOf(bom: Bom): (number | null)[] {
  return bom
    .components()
    .flatMap((component) =>
      component.materials().map((material) => material.grams()),
    );
}

function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('a daily BOM’s sample length (issue #143)', () => {
  it('is kept as registered', () => {
    const sut = registered(cm(50));

    expect(sut.sampleLength()?.centimetres()).toBe(50);
  });

  it('turns the registered sample weights into weights per metre', () => {
    const sut = registerSample(cm(25), [coreLine(5, 2)]);

    expect(weightsOf(sut)).toEqual([20, 8]);
  });

  it('is carried by the registration’s event, with the weights per metre', () => {
    const sut = registerSample(cm(50), [coreLine(1.5, 1)]);

    const [event] = sut.releaseEvents() as BomRegistered[];

    expect(event.snapshot.sampleLength).toBe(50);
    expect(event.snapshot.components[0].materials).toEqual([
      { name: 'مسی', weightInGrams: 3 },
      { name: 'قلع', weightInGrams: 2 },
    ]);
  });

  it('refuses registering a sample weight whose weight per metre rounds to nothing', () => {
    const error = errorThrownBy(() =>
      registerSample(cm(100), [coreLine(0.004, 2)]),
    );

    expect(error).toBeInstanceOf(MaterialWeightTooSmall);
    expect(error).toMatchObject({ componentName: 'مغزی', materialName: 'مسی' });
  });

  it('is none for a daily BOM registered without one', () => {
    expect(registered(null).sampleLength()).toBeNull();
  });

  it('is kept by a re-sample, with the new sample’s length', () => {
    const source = registered(cm(50));
    source.reject('مصطفی', 'وزن مس خارج از محدوده است');

    const sut = source.resample(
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
      cm(25),
      [coreLine(1.5, 1)],
      undefined,
      'یاشار',
    );

    expect(sut.sampleLength()?.centimetres()).toBe(25);
    expect(weightsOf(sut)).toEqual([6, 4]);
  });

  describe('corrected without the weights', () => {
    it('rescales every measured per-metre weight in proportion', () => {
      const sut = registered(cm(50));

      editLength(sut, cm(25));

      expect(sut.sampleLength()?.centimetres()).toBe(25);
      expect(weightsOf(sut)).toEqual([6, 4]);
    });

    it('describes the length first, then each material whose weight changed', () => {
      const sut = registered(cm(50));

      editLength(sut, cm(25));

      expect(sut.editHistory()[0].changes()).toEqual([
        'طول نمونه از 50 به 25 تغییر کرد',
        'وزن جز مغزی مواد اولیه مسی از 3 به 6 تغییر کرد',
        'وزن جز مغزی مواد اولیه قلع از 2 به 4 تغییر کرد',
      ]);
    });

    it('records the length as the first field change of its BomEdited event', () => {
      const sut = registered(cm(50));

      editLength(sut, cm(25));

      const [event] = sut.releaseEvents() as BomEdited[];
      expect(event.changes).toEqual([
        { field: 'sampleLength', previousValue: '50', newValue: '25' },
      ]);
      expect(event.replacedComposition?.current).toEqual([
        {
          name: 'مغزی',
          materials: [
            { name: 'مسی', weightInGrams: 6 },
            { name: 'قلع', weightInGrams: 4 },
          ],
        },
      ]);
    });

    it('rounds a rescaled weight half-up to 2 decimals', () => {
      const sut = registered(cm(20), 10);

      editLength(sut, cm(30));

      expect(weightsOf(sut)).toEqual([6.67, 1.33]);
    });

    it('refuses a weight rescaled to nothing, changing nothing', () => {
      const sut = registered(cm(1), 0.01);

      const error = errorThrownBy(() => editLength(sut, cm(1000)));

      expect(error).toBeInstanceOf(MaterialWeightTooSmall);
      expect(error).toMatchObject({
        componentName: 'مغزی',
        materialName: 'مسی',
      });
      expect(sut.sampleLength()?.centimetres()).toBe(1);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('leaves an unmeasured line unmeasured', () => {
      const sut = storedWithUnmeasuredTin(cm(50));

      editLength(sut, cm(25));

      expect(weightsOf(sut)).toEqual([6, null]);
    });
  });

  it('corrected with the weights takes them as the final per-metre weights', () => {
    const sut = registered(cm(50));

    editLength(sut, cm(25), [coreLine(7, 2)]);

    expect(weightsOf(sut)).toEqual([7, 2]);
    expect(sut.editHistory()[0].changes()).toEqual([
      'طول نمونه از 50 به 25 تغییر کرد',
      'وزن جز مغزی مواد اولیه مسی از 3 به 7 تغییر کرد',
    ]);
  });

  it('given to a daily BOM registered without one is stored, rescaling nothing', () => {
    const sut = registered(null);

    editLength(sut, cm(25));

    expect(sut.sampleLength()?.centimetres()).toBe(25);
    expect(weightsOf(sut)).toEqual([3, 2]);
    expect(sut.editHistory()[0].changes()).toEqual([
      'طول نمونه از - به 25 تغییر کرد',
    ]);
  });

  it('resent unchanged is no edit', () => {
    const sut = registered(cm(50));

    editLength(sut, cm(50), undefined, correction());

    expect(sut.releaseEvents()).toEqual([]);
    expect(weightsOf(sut)).toEqual([3, 2]);
  });

  it('left out keeps the length and the weights', () => {
    const sut = registered(cm(50));

    editLength(sut, undefined, undefined, correction());

    expect(sut.sampleLength()?.centimetres()).toBe(50);
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('comes before the other fields among the change lines', () => {
    const sut = registered(cm(50));

    sut.edit(
      sut.orderNumber(),
      TrackingNumber.fromString('TRK-5002'),
      sut.description(),
      undefined,
      correction(),
      cm(25),
    );

    expect(sut.editHistory()[0].changes()).toEqual([
      'طول نمونه از 50 به 25 تغییر کرد',
      'وزن جز مغزی مواد اولیه مسی از 3 به 6 تغییر کرد',
      'وزن جز مغزی مواد اولیه قلع از 2 به 4 تغییر کرد',
      'شماره ردیابی از TRK-5001 به TRK-5002 تغییر کرد',
    ]);
  });

  it('corrected needs a reason, changing nothing without one', () => {
    const sut = registered(cm(50));

    const error = errorThrownBy(() =>
      editLength(sut, cm(25), undefined, correction('  ')),
    );

    expect(error).toBeInstanceOf(EditReasonRequired);
    expect(sut.sampleLength()?.centimetres()).toBe(50);
    expect(weightsOf(sut)).toEqual([3, 2]);
  });

  it('corrected sends an approved daily BOM back to pending', () => {
    const sut = registered(cm(50));
    sut.approve('مصطفی');
    sut.releaseEvents();

    editLength(sut, cm(25));

    expect(sut.releaseEvents()[1]).toBeInstanceOf(BomReturnedToPending);
  });
});
