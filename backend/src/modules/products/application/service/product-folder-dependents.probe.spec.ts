import { DependentsProbe, RecordDependencies } from '@framework/application';
import { StubDependentsProbe } from '@framework/application/support/stub-dependents-probe';
import { InMemoryProductFolderRepository } from '@products/application/support/in-memory-product-folder-repository';
import { InMemoryProductRepository } from '@products/application/support/in-memory-product-repository';
import { productAt } from '@products/application/support/product-tree-fixtures';

import { ProductFolderDependentsProbe } from './product-folder-dependents.probe';
import { ProductTree } from './product-tree';

function makeSut() {
  const folders = new InMemoryProductFolderRepository();
  const products = new InMemoryProductRepository();
  // What the other modules' probes answer for a product.
  const productProbes = new StubDependentsProbe();
  const probes: DependentsProbe[] = [productProbes];
  const recordDependencies = new RecordDependencies(probes);
  const sut = new ProductFolderDependentsProbe(
    new ProductTree(folders, products),
    recordDependencies,
  );
  probes.push(sut);
  const network = folders.seedUnder(null, 'شبکه', '02');
  const copper = folders.seedUnder(
    folders.seedUnder(network, 'UTP', '003'),
    'مس',
    '4',
  );
  const legrand = products.seed(
    productAt(folders.locationIn(copper), 'LEGRAND', '7'),
  );
  const nexans = products.seed(
    productAt(folders.locationIn(network), 'NEXANS', '8'),
  );
  const unused = products.seed(
    productAt(folders.locationIn(network), 'BELDEN', '9'),
  );
  return {
    sut,
    recordDependencies,
    folders,
    productProbes,
    network,
    copper,
    legrand,
    nexans,
    unused,
  };
}

describe('ProductFolderDependentsProbe', () => {
  it('names each product in use below the folder, at any depth, with their standard BOMs', async () => {
    const { sut, productProbes, network, legrand, nexans } = makeSut();
    productProbes
      .given({ type: 'Product', id: legrand.id.asString() }, [
        { kind: 'standard-bom', name: 'MI-100' },
        { kind: 'standard-bom', name: 'MI-101' },
      ])
      .given({ type: 'Product', id: nexans.id.asString() }, [
        { kind: 'standard-bom', name: 'MI-200' },
      ]);

    const dependents = await sut.dependentsOf({
      type: 'ProductFolder',
      id: network.id.asString(),
    });

    expect(dependents).toEqual(
      expect.arrayContaining([
        { kind: 'product-in-use', name: 'شبکه UTP مس LEGRAND' },
        { kind: 'product-in-use', name: 'شبکه NEXANS' },
        { kind: 'standard-bom', name: 'MI-100' },
        { kind: 'standard-bom', name: 'MI-101' },
        { kind: 'standard-bom', name: 'MI-200' },
      ]),
    );
    expect(dependents).toHaveLength(5);
  });

  it('reads, through the framework, as the folder in use: its products in use, then their standard BOMs', async () => {
    const { recordDependencies, productProbes, network, legrand } = makeSut();
    productProbes.given({ type: 'Product', id: legrand.id.asString() }, [
      { kind: 'standard-bom', name: 'MI-100' },
    ]);

    expect(
      await recordDependencies.dependentsOf({
        type: 'ProductFolder',
        id: network.id.asString(),
      }),
    ).toEqual([
      { kind: 'product-in-use', count: 1, names: ['شبکه UTP مس LEGRAND'] },
      { kind: 'standard-bom', count: 1, names: ['MI-100'] },
    ]);
  });

  it('answers nothing for a folder whose products are all unused', async () => {
    const { sut, network } = makeSut();

    expect(
      await sut.dependentsOf({
        type: 'ProductFolder',
        id: network.id.asString(),
      }),
    ).toEqual([]);
  });

  it('does not look above the folder: a product in use beside it does not count', async () => {
    const { sut, productProbes, copper, nexans } = makeSut();
    productProbes.given({ type: 'Product', id: nexans.id.asString() }, [
      { kind: 'standard-bom', name: 'MI-200' },
    ]);

    expect(
      await sut.dependentsOf({
        type: 'ProductFolder',
        id: copper.id.asString(),
      }),
    ).toEqual([]);
  });

  it('keeps a dependent the product probes count without a name unnamed', async () => {
    const { sut, productProbes, copper, legrand } = makeSut();
    productProbes.given({ type: 'Product', id: legrand.id.asString() }, [
      { kind: 'qc-activity-execution', name: null },
    ]);

    expect(
      await sut.dependentsOf({
        type: 'ProductFolder',
        id: copper.id.asString(),
      }),
    ).toEqual([
      { kind: 'product-in-use', name: 'شبکه UTP مس LEGRAND' },
      { kind: 'qc-activity-execution', name: null },
    ]);
  });

  it('answers nothing for any other record type, a product included', async () => {
    const { sut, legrand } = makeSut();

    expect(
      await sut.dependentsOf({ type: 'Product', id: legrand.id.asString() }),
    ).toEqual([]);
  });

  it('answers nothing for a folder at the root holding nothing, and for an unknown one', async () => {
    const { sut, folders } = makeSut();
    const empty = folders.seedUnder(null, 'قدرت', '01');

    expect(
      await sut.dependentsOf({
        type: 'ProductFolder',
        id: empty.id.asString(),
      }),
    ).toEqual([]);
    expect(
      await sut.dependentsOf({ type: 'ProductFolder', id: 'unknown' }),
    ).toEqual([]);
  });
});
