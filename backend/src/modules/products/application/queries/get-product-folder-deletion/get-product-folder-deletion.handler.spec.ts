import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { InMemoryProductFolderRepository } from '@products/application/support/in-memory-product-folder-repository';

import { GetProductFolderDeletionHandler } from './get-product-folder-deletion.handler';
import { GetProductFolderDeletionQuery } from './get-product-folder-deletion.query';
import { ProductFolderDeletionReadModel } from './product-folder-deletion.read-model';

describe('GetProductFolderDeletionHandler', () => {
  it('counts the folder and every folder below it, at any depth', async () => {
    const folders = new InMemoryProductFolderRepository();
    const network = folders.seedUnder(null, 'شبکه', '02');
    const utp = folders.seedUnder(network, 'UTP', '003');
    folders.seedUnder(utp, 'مس', '4');
    folders.seedUnder(network, 'FTP', '005');
    folders.seedUnder(null, 'قدرت', '01');
    const sut = new GetProductFolderDeletionHandler(folders);

    expect(
      await sut.execute(new GetProductFolderDeletionQuery(network.id)),
    ).toEqual(new ProductFolderDeletionReadModel(4));
    expect(
      await sut.execute(new GetProductFolderDeletionQuery(utp.id)),
    ).toEqual(new ProductFolderDeletionReadModel(2));
  });

  it('refuses an unknown folder', async () => {
    const sut = new GetProductFolderDeletionHandler(
      new InMemoryProductFolderRepository(),
    );
    const unknown = Identity.new();

    await expect(
      sut.execute(new GetProductFolderDeletionQuery(unknown)),
    ).rejects.toThrow(ProductFolderNotFound.withId(unknown.asString()));
  });
});
