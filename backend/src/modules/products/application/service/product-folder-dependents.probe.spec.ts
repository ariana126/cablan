import { RecordDependencies } from '@framework/application';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';

import { ProductFolderDependentsProbe } from './product-folder-dependents.probe';

/** «شبکه» with a product under «مس» in use and one under «CCA» not. */
async function makeSut() {
  const world = new ProductClassificationWorld();
  world.attribute('جنس هادی', 'مس', 'CCA');
  world.family(
    'شبکه',
    ['جنس هادی'],
    [{ of: 'جنس هادی', values: ['مس', 'CCA'] }],
  );
  const copper = world.inUse(await world.product('شبکه', ['مس']), 'MI-100');
  const cca = await world.product('شبکه', ['CCA']);
  const dependentsOfFolder = (name: string) =>
    world.folders.list().then((folders) =>
      world.recordDependencies.dependentsOf({
        type: 'ProductFolder',
        id:
          folders
            .find((each) => each.name().asString() === name)
            ?.id.asString() ?? 'unknown',
      }),
    );
  return { world, copper, cca, dependentsOfFolder };
}

describe('ProductFolderDependentsProbe', () => {
  it('names each product in use below the folder, at any depth, with what uses it', async () => {
    const { dependentsOfFolder } = await makeSut();

    expect(await dependentsOfFolder('شبکه')).toEqual([
      { kind: 'product-in-use', count: 1, names: ['شبکه مس'] },
      { kind: 'manufacturing-instruction', count: 1, names: ['MI-100'] },
    ]);
  });

  it('answers nothing where no product below is in use, nor for an unknown folder', async () => {
    const { dependentsOfFolder } = await makeSut();

    expect(await dependentsOfFolder('CCA')).toEqual([]);
    expect(await dependentsOfFolder('قدرت')).toEqual([]);
  });

  it('keeps a dependent counted without a name unnamed', async () => {
    const { world, cca } = await makeSut();
    const probe = new StubDependentsProbe().given(
      { type: 'Product', id: cca.id.asString() },
      [{ kind: 'qc-activity-execution', name: null }],
    );
    const sut = new ProductFolderDependentsProbe(
      world.tree,
      new RecordDependencies([probe]),
    );

    expect(
      await sut.dependentsOf({
        type: 'ProductFolder',
        id: cca.folderId()?.asString() ?? '',
      }),
    ).toEqual([
      { kind: 'product-in-use', name: 'شبکه CCA' },
      { kind: 'qc-activity-execution', name: null },
    ]);
  });

  it('answers nothing for any other record type, a product included', async () => {
    const { world, cca } = await makeSut();
    const sut = new ProductFolderDependentsProbe(
      world.tree,
      world.recordDependencies,
    );

    expect(
      await sut.dependentsOf({ type: 'Product', id: cca.id.asString() }),
    ).toEqual([]);
  });
});
