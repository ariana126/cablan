import { Identity } from '@framework/domain';

import { ProductDeleted } from './events/product-deleted.event';
import { ProductFullNameChanged } from './events/product-full-name-changed.event';
import { ProductMoved } from './events/product-moved.event';
import { ProductRegistered } from './events/product-registered.event';
import { ProductRenamed } from './events/product-renamed.event';
import { ProductFullNameEmpty } from './exceptions/product-full-name-empty.exception';
import { Product } from './product.aggregate';
import { ProductName } from './value/product-name.vo';
import { ProductNaming } from './value/product-naming.vo';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreePath } from './value/tree-path.vo';

/** A folder on a path through the product tree. */
function segment(name: string, code: string) {
  return { id: Identity.new().asString(), name, code };
}

/** A product stored before the product tree, not yet carried over. */
function preTree(): Product {
  return Product.fromPersistence(
    Identity.new(),
    ProductName.fromString('کابل NYY'),
    null,
    { folderId: null, fullName: 'کابل NYY', fullCode: null },
    ProductNaming.path(),
  );
}

function registerProduct(): Product {
  return Product.register(
    ProductName.fromString('Widget'),
    TreeNodeCode.fromStored('P-1'),
    TreePath.root(),
    ProductNaming.path(),
  );
}

/** A product named by hand, coded 7, at the end of `location` — events released. */
function placedManually(location: TreePath, name = 'کابل شبکه لگراند CAT6') {
  const product = Product.register(
    ProductName.fromString(name),
    TreeNodeCode.fromStored('7'),
    location,
    ProductNaming.manual(),
  );
  product.releaseEvents();
  return product;
}

describe('Product', () => {
  it('registering a product records a ProductRegistered event carrying its name and place', () => {
    const sut = registerProduct();

    expect(sut.releaseEvents()).toEqual([
      new ProductRegistered(
        sut.id.asString(),
        'Widget',
        'P-1',
        null,
        'Widget',
        'P-1',
      ),
    ]);
  });

  it('deleting a product records a ProductDeleted event carrying its name and place as they stood at deletion', () => {
    const sut = registerProduct();
    sut.relocate(
      ProductName.fromString('Gadget'),
      TreeNodeCode.fromStored('P-1'),
      TreePath.root(),
      ProductNaming.path(),
    );
    sut.releaseEvents();

    sut.delete();

    expect(sut.releaseEvents()).toEqual([
      new ProductDeleted(sut.id.asString(), 'Gadget', 'P-1', 'Gadget', 'P-1'),
    ]);
  });

  it('reconstructing a product from persistence records no event', () => {
    const id = Identity.new();

    const folderId = Identity.new();

    const sut = Product.fromPersistence(
      id,
      ProductName.fromString('LEGRAND'),
      TreeNodeCode.fromStored('7'),
      { folderId, fullName: 'شبکه LEGRAND', fullCode: '02/7' },
      ProductNaming.path(),
    );

    expect(sut.id.equals(id)).toBe(true);
    expect(sut.name().asString()).toBe('LEGRAND');
    expect(sut.code()?.asString()).toBe('7');
    expect(sut.folderId()?.equals(folderId)).toBe(true);
    expect(sut.fullName()).toBe('شبکه LEGRAND');
    expect(sut.fullCode()).toBe('02/7');
    expect(sut.releaseEvents()).toEqual([]);
  });

  // The product tree: a product is a leaf at the end of a path of folders,
  // its full name and code built from the path and its own.
  describe('in the product tree', () => {
    const network = segment('شبکه', '02');
    const utp = segment('UTP', '003');
    const power = segment('قدرت', '01');
    const inNetworkUtp = TreePath.of([network, utp]);
    const inPower = TreePath.of([power]);
    const placed = (
      name = 'LEGRAND',
      code = '7',
      location: TreePath = inNetworkUtp,
    ) => {
      const product = Product.register(
        ProductName.fromString(name),
        TreeNodeCode.fromStored(code),
        location,
        ProductNaming.path(),
      );
      product.releaseEvents();
      return product;
    };

    // Issue #137: a move is the System Admin's alone, so an edit must tell
    // one from a resent folder.
    describe('whether an edit would move it', () => {
      it('would move it to another folder', () => {
        expect(placed().wouldMoveTo(Identity.fromString(power.id))).toBe(true);
      });

      it('would move it to the root', () => {
        expect(placed().wouldMoveTo(null)).toBe(true);
      });

      it('would move it from the root to a folder', () => {
        expect(
          placed('LEGRAND', '7', TreePath.root()).wouldMoveTo(
            Identity.fromString(utp.id),
          ),
        ).toBe(true);
      });

      it('would not move it with its own folder resent', () => {
        expect(placed().wouldMoveTo(Identity.fromString(utp.id))).toBe(false);
      });

      it('would not move it with the root resent', () => {
        expect(placed('LEGRAND', '7', TreePath.root()).wouldMoveTo(null)).toBe(
          false,
        );
      });

      it('would not move it with no folder given', () => {
        expect(placed().wouldMoveTo()).toBe(false);
      });
    });

    it('registering a product in a folder gives it the full name and code of its path', () => {
      const sut = Product.register(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.fromStored('7'),
        inNetworkUtp,
        ProductNaming.path(),
      );

      expect(sut.folderId()?.asString()).toBe(utp.id);
      expect(sut.code()?.asString()).toBe('7');
      expect(sut.fullName()).toBe('شبکه UTP LEGRAND');
      expect(sut.fullCode()).toBe('02/003/7');
      expect(sut.releaseEvents()).toEqual([
        new ProductRegistered(
          sut.id.asString(),
          'LEGRAND',
          '7',
          utp.id,
          'شبکه UTP LEGRAND',
          '02/003/7',
        ),
      ]);
    });

    it('a product registered at the root is its own full name and code', () => {
      const sut = placed('کابل NYY', 'TMP-1', TreePath.root());

      expect(sut.folderId()).toBeNull();
      expect(sut.fullName()).toBe('کابل NYY');
      expect(sut.fullCode()).toBe('TMP-1');
    });

    it('editing its name and code in place recomputes its full name and code and records a ProductRenamed with both', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('NEXANS'),
        TreeNodeCode.fromStored('8'),
        inNetworkUtp,
        ProductNaming.path(),
      );

      expect(sut.fullName()).toBe('شبکه UTP NEXANS');
      expect(sut.fullCode()).toBe('02/003/8');
      expect(sut.releaseEvents()).toEqual([
        new ProductRenamed(
          sut.id.asString(),
          'LEGRAND',
          'NEXANS',
          '7',
          '8',
          'path',
          'path',
        ),
      ]);
    });

    it('a code change alone is recorded as a ProductRenamed keeping the name', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.fromStored('9'),
        inNetworkUtp,
        ProductNaming.path(),
      );

      expect(sut.releaseEvents()).toEqual([
        new ProductRenamed(
          sut.id.asString(),
          'LEGRAND',
          'LEGRAND',
          '7',
          '9',
          'path',
          'path',
        ),
      ]);
    });

    it('moving it to another folder records a ProductMoved with its full name and code before and after', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.fromStored('7'),
        inPower,
        ProductNaming.path(),
      );

      expect(sut.folderId()?.asString()).toBe(power.id);
      expect(sut.fullName()).toBe('قدرت LEGRAND');
      expect(sut.fullCode()).toBe('01/7');
      expect(sut.releaseEvents()).toEqual([
        new ProductMoved(
          sut.id.asString(),
          utp.id,
          power.id,
          'شبکه UTP LEGRAND',
          'قدرت LEGRAND',
          '02/003/7',
          '01/7',
          '7',
          '7',
        ),
      ]);
    });

    it('moving it to the root records the root as no folder', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.fromStored('7'),
        TreePath.root(),
        ProductNaming.path(),
      );

      expect(sut.releaseEvents()).toEqual([
        new ProductMoved(
          sut.id.asString(),
          utp.id,
          null,
          'شبکه UTP LEGRAND',
          'LEGRAND',
          '02/003/7',
          '7',
          '7',
          '7',
        ),
      ]);
    });

    // Issue #148: the destination gives a moved product its code, so the
    // change is the move's, not a rename's.
    it('a code changed by a move is recorded on the ProductMoved alone', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.ofNumber(1),
        inPower,
        ProductNaming.path(),
      );

      expect(sut.code()?.asString()).toBe('01');
      expect(sut.releaseEvents()).toEqual([
        new ProductMoved(
          sut.id.asString(),
          utp.id,
          power.id,
          'شبکه UTP LEGRAND',
          'قدرت LEGRAND',
          '02/003/7',
          '01/01',
          '7',
          '01',
        ),
      ]);
    });

    it('renamed, moved and re-coded in one edit, the rename keeps the code', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('NEXANS'),
        TreeNodeCode.ofNumber(1),
        inPower,
        ProductNaming.path(),
      );

      expect(sut.releaseEvents()).toEqual([
        new ProductRenamed(
          sut.id.asString(),
          'LEGRAND',
          'NEXANS',
          '7',
          '7',
          'path',
          'path',
        ),
        expect.objectContaining({ previousCode: '7', newCode: '01' }),
      ]);
    });

    it('renamed and moved in one edit records both, the rename first', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('NEXANS'),
        TreeNodeCode.fromStored('7'),
        inPower,
        ProductNaming.path(),
      );

      expect(sut.releaseEvents()).toEqual([
        new ProductRenamed(
          sut.id.asString(),
          'LEGRAND',
          'NEXANS',
          '7',
          '7',
          'path',
          'path',
        ),
        new ProductMoved(
          sut.id.asString(),
          utp.id,
          power.id,
          'شبکه UTP LEGRAND',
          'قدرت NEXANS',
          '02/003/7',
          '01/7',
          '7',
          '7',
        ),
      ]);
    });

    it('relocating it to where it is, as it is, records nothing', () => {
      const sut = placed();

      sut.relocate(
        ProductName.fromString('LEGRAND'),
        TreeNodeCode.fromStored('7'),
        inNetworkUtp,
        ProductNaming.path(),
      );

      expect(sut.releaseEvents()).toEqual([]);
    });

    it('following a change of a folder above recomputes its full name and code and records ProductFullNameChanged, naming that folder', () => {
      const sut = placed();
      const renamedNetwork = { ...network, name: 'شبکه‌ها', code: '03' };

      sut.followLocation(
        TreePath.of([renamedNetwork, utp]),
        Identity.fromString(network.id),
      );

      expect(sut.fullName()).toBe('شبکه‌ها UTP LEGRAND');
      expect(sut.fullCode()).toBe('03/003/7');
      expect(sut.folderId()?.asString()).toBe(utp.id);
      expect(sut.releaseEvents()).toEqual([
        new ProductFullNameChanged(
          sut.id.asString(),
          'شبکه UTP LEGRAND',
          'شبکه‌ها UTP LEGRAND',
          '02/003/7',
          '03/003/7',
          network.id,
        ),
      ]);
    });

    it('following a path that spells the same full name and code records nothing', () => {
      const sut = placed();

      sut.followLocation(inNetworkUtp, Identity.fromString(network.id));

      expect(sut.releaseEvents()).toEqual([]);
    });

    it('refuses to follow the path of another folder', () => {
      const sut = placed();

      expect(() =>
        sut.followLocation(inPower, Identity.fromString(power.id)),
      ).toThrow();
      expect(sut.fullName()).toBe('شبکه UTP LEGRAND');
    });

    // Issue #141: how its full name is made.
    describe('named by path or by hand', () => {
      it('a product named by path without a closing phrase is named by its folders alone', () => {
        const sut = placed('');

        expect(sut.name().asString()).toBe('');
        expect(sut.fullName()).toBe('شبکه UTP');
        expect(sut.naming()).toEqual(ProductNaming.path());
      });

      it('refuses a product named by path at the root without a closing phrase', () => {
        expect(() => placed('', '7', TreePath.root())).toThrow(
          ProductFullNameEmpty,
        );
      });

      it('a product named by hand is its name whole, its full code still its path', () => {
        const sut = placedManually(inNetworkUtp);

        expect(sut.fullName()).toBe('کابل شبکه لگراند CAT6');
        expect(sut.fullCode()).toBe('02/003/7');
        expect(sut.folderId()?.asString()).toBe(utp.id);
        expect(sut.naming()).toEqual(ProductNaming.manual());
      });

      it('refuses a product named by hand with no name', () => {
        expect(() => placedManually(inNetworkUtp, '')).toThrow(
          ProductFullNameEmpty,
        );
      });

      it('following a folder above, a product named by hand keeps its full name; only its full code follows', () => {
        const sut = placedManually(inNetworkUtp);
        const renamedNetwork = { ...network, name: 'شبکه‌ها', code: '03' };

        sut.followLocation(
          TreePath.of([renamedNetwork, utp]),
          Identity.fromString(network.id),
        );

        expect(sut.fullName()).toBe('کابل شبکه لگراند CAT6');
        expect(sut.releaseEvents()).toEqual([
          new ProductFullNameChanged(
            sut.id.asString(),
            'کابل شبکه لگراند CAT6',
            'کابل شبکه لگراند CAT6',
            '02/003/7',
            '03/003/7',
            network.id,
          ),
        ]);
      });

      it('following a folder renamed above, a product named by hand with an unchanged full code records nothing', () => {
        const sut = placedManually(inNetworkUtp);

        sut.followLocation(
          TreePath.of([{ ...network, name: 'شبکه‌ها' }, utp]),
          Identity.fromString(network.id),
        );

        expect(sut.fullName()).toBe('کابل شبکه لگراند CAT6');
        expect(sut.releaseEvents()).toEqual([]);
      });

      it('moved, a product named by hand keeps its full name', () => {
        const sut = placedManually(inNetworkUtp);

        sut.relocate(
          ProductName.fromString('کابل شبکه لگراند CAT6'),
          TreeNodeCode.fromStored('7'),
          inPower,
          ProductNaming.manual(),
        );

        expect(sut.fullName()).toBe('کابل شبکه لگراند CAT6');
        expect(sut.fullCode()).toBe('01/7');
        expect(sut.releaseEvents()).toEqual([
          new ProductMoved(
            sut.id.asString(),
            utp.id,
            power.id,
            'کابل شبکه لگراند CAT6',
            'کابل شبکه لگراند CAT6',
            '02/003/7',
            '01/7',
            '7',
            '7',
          ),
        ]);
      });

      it('changing its naming alone is recorded as a ProductRenamed with the naming before and after', () => {
        const sut = placed();

        sut.relocate(
          ProductName.fromString('LEGRAND'),
          TreeNodeCode.fromStored('7'),
          inNetworkUtp,
          ProductNaming.manual(),
        );

        expect(sut.fullName()).toBe('LEGRAND');
        expect(sut.naming()).toEqual(ProductNaming.manual());
        expect(sut.releaseEvents()).toEqual([
          new ProductRenamed(
            sut.id.asString(),
            'LEGRAND',
            'LEGRAND',
            '7',
            '7',
            'path',
            'manual',
          ),
        ]);
      });

      it('from by hand to by path, its full name is made from its path again', () => {
        const sut = placedManually(inNetworkUtp, 'LEGRAND');

        sut.relocate(
          ProductName.fromString('LEGRAND'),
          TreeNodeCode.fromStored('7'),
          inNetworkUtp,
          ProductNaming.path(),
        );

        expect(sut.fullName()).toBe('شبکه UTP LEGRAND');
      });

      it('refuses a relocation leaving it no full name, changing nothing', () => {
        const sut = placed();

        expect(() =>
          sut.relocate(
            ProductName.fromString(''),
            TreeNodeCode.fromStored('7'),
            inNetworkUtp,
            ProductNaming.manual(),
          ),
        ).toThrow(ProductFullNameEmpty);
        expect(sut.fullName()).toBe('شبکه UTP LEGRAND');
        expect(sut.naming()).toEqual(ProductNaming.path());
      });

      it('tells the full name it would have at the end of another path', () => {
        expect(placed().fullNameAt(inPower)).toBe('قدرت LEGRAND');
        expect(placedManually(inNetworkUtp).fullNameAt(inPower)).toBe(
          'کابل شبکه لگراند CAT6',
        );
      });
    });
  });

  // The product tree's carry-over: a row stored before the tree has no code
  // until the backfill gives it one (only the test stack can still create
  // one). It sits at the root, its name its full name.
  describe('stored before the product tree, not yet carried over', () => {
    it('has no code and no full code, and its name as its full name', () => {
      const sut = preTree();

      expect(sut.code()).toBeNull();
      expect(sut.fullCode()).toBeNull();
      expect(sut.fullName()).toBe('کابل NYY');
    });

    it('takes a code when edited with one, recorded with an empty previous code', () => {
      const sut = preTree();

      sut.relocate(
        ProductName.fromString('کابل NYY'),
        TreeNodeCode.fromStored('TMP-1'),
        TreePath.root(),
        ProductNaming.path(),
      );

      expect(sut.fullCode()).toBe('TMP-1');
      expect(sut.releaseEvents()).toEqual([
        new ProductRenamed(
          sut.id.asString(),
          'کابل NYY',
          'کابل NYY',
          '',
          'TMP-1',
          'path',
          'path',
        ),
      ]);
    });
  });
});
