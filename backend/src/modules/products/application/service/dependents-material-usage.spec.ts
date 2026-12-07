import { RecordDependencies } from '@framework/application';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { Identity } from '@framework/domain';

import { DependentsMaterialUsage } from './dependents-material-usage';

function setUp() {
  const probe = new StubDependentsProbe();
  const sut = new DependentsMaterialUsage(new RecordDependencies([probe]));
  return { probe, sut };
}

describe('DependentsMaterialUsage', () => {
  it('finds a material an MI references in use', async () => {
    const { probe, sut } = setUp();
    const copper = Identity.new();
    probe.given({ type: 'Material', id: copper.asString() }, [
      { kind: 'manufacturing-instruction', name: 'MI-100' },
    ]);

    expect(await sut.anyInUse([Identity.new(), copper])).toBe(true);
  });

  it('finds materials nothing references not in use', async () => {
    const { sut } = setUp();

    expect(await sut.anyInUse([Identity.new()])).toBe(false);
  });
});
