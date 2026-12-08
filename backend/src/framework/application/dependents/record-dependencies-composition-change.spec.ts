import { Role } from '@framework/domain';

import { StubCompositionChangePropagator } from '../support/stub-composition-change-propagator';
import { StubCompositionOrderPropagator } from '../support/stub-composition-order-propagator';
import { StubCorrectionPropagator } from '../support/stub-correction-propagator';
import { StubDependentsProbe } from '../support/stub-dependents-probe';
import { ApplyToRelatedRecords } from './apply-to-related-records';
import { CompositionChange } from './composition-change-propagator';
import { EditOfRecordInUse, RecordDependencies } from './record-dependencies';
import { RecordHasDependents } from './record-has-dependents.exception';
import { RecordReference } from './record-reference';

const product: RecordReference = { type: 'Product', id: 'product-1' };
const granted = ApplyToRelatedRecords.askedBy(Role.SystemAdmin, true);

const change: CompositionChange = {
  added: [
    {
      componentId: 'core',
      componentName: 'مغزی',
      materialId: 'tin',
      materialName: 'قلع',
      componentPosition: 0,
      materialPosition: 1,
      standardWeights: [{ standardBomId: 'mi-100', weight: 20 }],
    },
  ],
  replacedComponents: [],
  replacedMaterials: [],
  removedComponents: [],
  removedMaterials: [],
  finalComposition: [{ componentId: 'core', materialIds: ['copper', 'tin'] }],
};

function productInUse(): StubDependentsProbe {
  return new StubDependentsProbe().given(product, [
    { kind: 'standard-bom', name: 'MI-100' },
  ]);
}

/** The System Admin's confirmed correction of the product's composition. */
function aCompositionCorrection(
  overrides: Partial<EditOfRecordInUse> = {},
): EditOfRecordInUse {
  return {
    applyToRelatedRecords: granted,
    changesOnlyCorrectableFields: true,
    before: { name: 'کابل' },
    after: { name: 'کابل' },
    compositionChange: change,
    ...overrides,
  };
}

function makeSut(probe = productInUse()) {
  const correctionPropagator = new StubCorrectionPropagator();
  const orderPropagator = new StubCompositionOrderPropagator();
  const changePropagator = new StubCompositionChangePropagator();
  const writes: string[] = [];
  const sut = new RecordDependencies(
    [probe],
    [correctionPropagator],
    [orderPropagator],
    [changePropagator],
  );
  const write = () => {
    writes.push('written');
    return Promise.resolve();
  };
  return {
    sut,
    correctionPropagator,
    orderPropagator,
    changePropagator,
    writes,
    write,
  };
}

// Issue #136: the System Admin may add to, and replace in, the composition of
// a record in use — confirmed with `applyToRelatedRecords` — and the change
// is carried into every snapshot of the composition.
describe('RecordDependencies — correcting the composition of a record that may be in use (issue #136)', () => {
  it('writes a granted composition correction of a record in use, then carries the change into every related record', async () => {
    const { sut, changePropagator, writes, write } = makeSut();

    await sut.editRecordInUse(product, aCompositionCorrection(), write);

    expect(writes).toEqual(['written']);
    expect(changePropagator.propagated).toEqual([
      { reference: product, change },
    ]);
  });

  it('carries a name corrected in the same edit before the composition change', async () => {
    const order: string[] = [];
    const correctionPropagator = new StubCorrectionPropagator();
    const changePropagator = new StubCompositionChangePropagator();
    const noting = (step: string) => () => {
      order.push(step);
      return Promise.resolve();
    };
    jest
      .spyOn(correctionPropagator, 'propagate')
      .mockImplementation(noting('name'));
    jest
      .spyOn(changePropagator, 'propagate')
      .mockImplementation(noting('composition'));
    const sut = new RecordDependencies(
      [productInUse()],
      [correctionPropagator],
      [],
      [changePropagator],
    );

    await sut.editRecordInUse(
      product,
      aCompositionCorrection({ after: { name: 'کابل NYY' } }),
      () => Promise.resolve(),
    );

    expect(order).toEqual(['name', 'composition']);
  });

  it('refuses a composition correction that was not granted, writing and carrying nothing', async () => {
    const { sut, changePropagator, writes, write } = makeSut();

    await expect(
      sut.editRecordInUse(
        product,
        aCompositionCorrection({
          applyToRelatedRecords: ApplyToRelatedRecords.askedBy(
            Role.Management,
            true,
          ),
        }),
        write,
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);
    expect(writes).toEqual([]);
    expect(changePropagator.propagated).toEqual([]);
  });

  it('refuses a granted composition correction that changes something else besides', async () => {
    const { sut, changePropagator, writes, write } = makeSut();

    await expect(
      sut.editRecordInUse(
        product,
        aCompositionCorrection({ changesOnlyCorrectableFields: false }),
        write,
      ),
    ).rejects.toBeInstanceOf(RecordHasDependents);
    expect(writes).toEqual([]);
    expect(changePropagator.propagated).toEqual([]);
  });

  it('writes an ungranted composition change of a record not in use, carrying nothing', async () => {
    const { sut, changePropagator, writes, write } = makeSut(
      new StubDependentsProbe(),
    );

    await sut.editRecordInUse(
      product,
      aCompositionCorrection({
        applyToRelatedRecords: ApplyToRelatedRecords.notAsked(),
      }),
      write,
    );

    expect(writes).toEqual(['written']);
    expect(changePropagator.propagated).toEqual([]);
  });

  it('carries no composition change when the write fails', async () => {
    const { sut, changePropagator } = makeSut();

    await expect(
      sut.editRecordInUse(product, aCompositionCorrection(), () =>
        Promise.reject(new Error('refused')),
      ),
    ).rejects.toThrow('refused');
    expect(changePropagator.propagated).toEqual([]);
  });

  it('fails the edit when a propagator refuses the change', async () => {
    const changePropagator = new StubCompositionChangePropagator();
    jest
      .spyOn(changePropagator, 'propagate')
      .mockRejectedValue(new Error('standard weight required'));
    const sut = new RecordDependencies(
      [productInUse()],
      [],
      [],
      [changePropagator],
    );

    await expect(
      sut.editRecordInUse(product, aCompositionCorrection(), () =>
        Promise.resolve(),
      ),
    ).rejects.toThrow('standard weight required');
  });

  it('carries no composition change for an edit without one', async () => {
    const { sut, changePropagator, write } = makeSut();

    await sut.editRecordInUse(
      product,
      aCompositionCorrection({
        compositionChange: undefined,
        after: { name: 'کابل NYY' },
      }),
      write,
    );

    expect(changePropagator.propagated).toEqual([]);
  });
});
