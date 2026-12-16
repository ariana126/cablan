import { Identity } from '@framework/domain';
import { ProductFolderNotFound } from '@products/application/exceptions';
import { ProductClassificationWorld } from '@products/application/support/product-classification-world';
import { TreeNodeName } from '@products/domain/value/tree-node-name.vo';

const COPPER = ['مس', '0.52', 'ساده', 'U/FTP', 'Legrand'];

const namesOf = (path: string) =>
  path.split(' › ').map((name) => TreeNodeName.fromString(name));

describe('ProductTree', () => {
  describe('a place for a product', () => {
    it('is in the folders already there, only the missing ones made, each coded the smallest free', async () => {
      const world = ProductClassificationWorld.withNetworkCable();
      await world.product('کابل شبکه', COPPER);

      const place = await world.tree.placeFor(
        namesOf('کابل شبکه › مس › 0.40 › ساده'),
      );

      expect(
        place.missingFolders.map(
          (folder) => `${folder.name().asString()} ${folder.code().asString()}`,
        ),
      ).toEqual(['0.40 02', 'ساده 01']);
      expect(place.missingFolders[1].parentId()).toEqual(
        place.missingFolders[0].id,
      );
      expect(place.code.asString()).toBe('01');
    });

    it('is the root, beside what is there, without names', async () => {
      const world = ProductClassificationWorld.withNetworkCable();
      await world.product('کابل شبکه', COPPER);
      world.unclassified('کابل NYY *', 'TMP-1');

      const place = await world.tree.placeFor([]);

      expect(place.location.folderId()).toBeNull();
      expect(place.missingFolders).toEqual([]);
      expect(place.code.asString()).toBe('02');
    });
  });

  describe('pruning', () => {
    it('removes the folders left empty, up to the first still holding something', async () => {
      const world = ProductClassificationWorld.withNetworkCable();
      const product = await world.product('کابل شبکه', COPPER);
      await world.product('کابل شبکه', ['مس', '0.40', ...COPPER.slice(2)]);
      await world.products.delete(product);

      await world.tree.pruneFrom(product.folderId());

      expect(new Set(await world.folderNames())).toEqual(
        new Set([
          '0.40 02',
          'Legrand 01',
          'U/FTP 01',
          'ساده 01',
          'مس 01',
          'کابل شبکه 01',
        ]),
      );
    });

    it('leaves a folder still holding a product', async () => {
      const world = ProductClassificationWorld.withNetworkCable();
      const product = await world.product('کابل شبکه', COPPER);

      await world.tree.pruneFrom(product.folderId());

      expect(await world.folderNames()).toHaveLength(6);
    });

    it('removes nothing for a product at the root', async () => {
      const world = ProductClassificationWorld.withNetworkCable();
      await world.product('کابل شبکه', COPPER);

      await world.tree.pruneFrom(null);

      expect(await world.folderNames()).toHaveLength(6);
    });
  });

  it('refuses an unknown folder', async () => {
    const { tree } = new ProductClassificationWorld();

    await expect(tree.folderWithId(Identity.new())).rejects.toBeInstanceOf(
      ProductFolderNotFound,
    );
  });

  describe('highest temporary number', () => {
    it('is the highest a product or folder holds, at any depth', async () => {
      const world = new ProductClassificationWorld();
      world.unclassified('کابل NYY *', 'TMP-12');
      world.unclassified('کابل NYM *', 'TMP-9');
      world.unclassified('کابل NYZ *', 'TMP-B40');
      expect(await world.tree.highestTemporaryNumber()).toBe(12);

      const folder = world.folders.seedUnder(null, 'شبکه', '01');
      world.folders.seedUnder(folder, 'مس', 'TMP-30');

      expect(await world.tree.highestTemporaryNumber()).toBe(30);
    });

    it('is 0 when nothing has one, a product without a code included', async () => {
      const world = new ProductClassificationWorld();
      world.unclassified('کابل NYY', null);
      world.unclassified('کابل NYM', '07');

      expect(await world.tree.highestTemporaryNumber()).toBe(0);
    });
  });
});
