import { InMemoryProductFolderRepository } from '@products/application/support/in-memory-product-folder-repository';

import { ListProductFoldersHandler } from './list-product-folders.handler';
import { ProductFolderReadModel } from './product-folder.read-model';

describe('ListProductFoldersHandler', () => {
  it('lists every folder, flat, with its parent and its full name and code, ordered by full name', async () => {
    const folders = new InMemoryProductFolderRepository();
    const power = folders.seedUnder(null, 'قدرت', '01');
    const network = folders.seedUnder(null, 'شبکه', '02');
    const utp = folders.seedUnder(network, 'UTP', '003');
    const sut = new ListProductFoldersHandler(folders);

    expect(await sut.execute()).toEqual([
      new ProductFolderReadModel(
        network.id.asString(),
        null,
        'شبکه',
        '02',
        'شبکه',
        '02',
      ),
      new ProductFolderReadModel(
        utp.id.asString(),
        network.id.asString(),
        'UTP',
        '003',
        'شبکه UTP',
        '02/003',
      ),
      new ProductFolderReadModel(
        power.id.asString(),
        null,
        'قدرت',
        '01',
        'قدرت',
        '01',
      ),
    ]);
  });

  it('lists nothing for an empty tree', async () => {
    const sut = new ListProductFoldersHandler(
      new InMemoryProductFolderRepository(),
    );

    expect(await sut.execute()).toEqual([]);
  });
});
