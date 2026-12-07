import { Role } from '@framework/domain';

import { StubCorrectionPropagator } from '../support/stub-correction-propagator';
import { StubDependentsProbe } from '../support/stub-dependents-probe';
import { RecordDependencies } from './record-dependencies';
import { RecordHasDependents } from './record-has-dependents.exception';
import { RecordReference } from './record-reference';

const standardBom: RecordReference = { type: 'StandardBom', id: 'sb-1' };

function makeSut() {
  const probe = new StubDependentsProbe().given(standardBom, [
    { kind: 'daily-bom', name: 'TRK-1' },
  ]);
  const propagator = new StubCorrectionPropagator();
  const writes: string[] = [];
  const sut = new RecordDependencies([probe], [propagator]);
  const write = () => {
    writes.push('written');
    return Promise.resolve();
  };
  return { sut, propagator, writes, write };
}

// Issue #126: a record whose every editable field is correctable, which the
// System Admin corrects in use without being asked to confirm.
describe('RecordDependencies — a record correctable without confirmation', () => {
  it('writes the System Admin’s edit of a record in use, carrying what changed into every related record', async () => {
    const { sut, propagator, writes, write } = makeSut();

    await sut.correctWithoutConfirmation(
      standardBom,
      {
        editorRole: Role.SystemAdmin,
        before: { name: 'MI-1', standardLength: 305 },
        after: { name: 'MI-1', standardLength: 310 },
      },
      write,
    );

    expect(writes).toEqual(['written']);
    expect(propagator.propagated).toEqual([
      { reference: standardBom, correction: { standardLength: 310 } },
    ]);
  });

  it.each([Role.Management, Role.FactoryManager, null])(
    'holds anyone else (%p) to the rule, writing nothing',
    async (editorRole) => {
      const { sut, propagator, writes, write } = makeSut();

      await expect(
        sut.correctWithoutConfirmation(
          standardBom,
          { editorRole, before: { name: 'MI-1' }, after: { name: 'MI-1' } },
          write,
        ),
      ).rejects.toBeInstanceOf(RecordHasDependents);
      expect(writes).toEqual([]);
      expect(propagator.propagated).toEqual([]);
    },
  );

  it('writes anyone’s edit of a record nothing references', async () => {
    const propagator = new StubCorrectionPropagator();
    const writes: string[] = [];
    const sut = new RecordDependencies(
      [new StubDependentsProbe()],
      [propagator],
    );

    await sut.correctWithoutConfirmation(
      standardBom,
      {
        editorRole: Role.Management,
        before: { name: 'MI-1' },
        after: { name: 'MI-1' },
      },
      () => {
        writes.push('written');
        return Promise.resolve();
      },
    );

    expect(writes).toEqual(['written']);
  });
});
