import { Identity } from '@framework/domain';

import { ProductFolderDeleted } from './events/product-folder-deleted.event';
import { ProductFolderEdited } from './events/product-folder-edited.event';
import { ProductFolderMoved } from './events/product-folder-moved.event';
import { ProductFolderRegistered } from './events/product-folder-registered.event';
import { ProductFolderMoveIntoItself } from './exceptions/product-folder-move-into-itself.exception';
import { ProductFolder } from './product-folder.aggregate';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreeNodeName } from './value/tree-node-name.vo';
import { TreePath } from './value/tree-path.vo';

function folder(
  name: string,
  code: string,
  location: TreePath = TreePath.root(),
): ProductFolder {
  const registered = ProductFolder.register(
    location,
    TreeNodeName.fromString(name),
    TreeNodeCode.fromStored(code),
  );
  registered.releaseEvents();
  return registered;
}

/** The path leading into `node`, which sits at the end of `location`. */
function into(node: ProductFolder, location: TreePath): TreePath {
  return location.extendedWith(node.asSegment());
}

describe('ProductFolder', () => {
  it('registering a folder records where it was registered, with its name and code', () => {
    const network = folder('شبکه', '02');

    const sut = ProductFolder.register(
      into(network, TreePath.root()),
      TreeNodeName.fromString('UTP'),
      TreeNodeCode.fromStored('003'),
    );

    expect(sut.parentId()?.equals(network.id)).toBe(true);
    expect(sut.releaseEvents()).toEqual([
      new ProductFolderRegistered(
        sut.id.asString(),
        network.id.asString(),
        'UTP',
        '003',
        'شبکه UTP',
        '02/003',
      ),
    ]);
  });

  it('a folder registered at the root has no parent', () => {
    const sut = ProductFolder.register(
      TreePath.root(),
      TreeNodeName.fromString('شبکه'),
      TreeNodeCode.fromStored('02'),
    );

    expect(sut.parentId()).toBeNull();
    expect(sut.releaseEvents()).toEqual([
      new ProductFolderRegistered(
        sut.id.asString(),
        null,
        'شبکه',
        '02',
        'شبکه',
        '02',
      ),
    ]);
  });

  it('editing a folder changes its name and code and records both, before and after', () => {
    const sut = folder('شبکه', '02');

    sut.edit(TreeNodeName.fromString('شبکه‌ها'), TreeNodeCode.fromStored('03'));

    expect(sut.name().asString()).toBe('شبکه‌ها');
    expect(sut.code().asString()).toBe('03');
    expect(sut.releaseEvents()).toEqual([
      new ProductFolderEdited(sut.id.asString(), 'شبکه', 'شبکه‌ها', '02', '03'),
    ]);
  });

  it('editing a folder to its current name and code records nothing', () => {
    const sut = folder('شبکه', '02');

    sut.edit(TreeNodeName.fromString('شبکه'), TreeNodeCode.fromStored('02'));

    expect(sut.releaseEvents()).toEqual([]);
  });

  it('moving a folder gives it the destination as its parent and the code it is given, and records both parents by full name and both codes', () => {
    const network = folder('شبکه', '02');
    const power = folder('قدرت', '01');
    const sut = folder('مس', '4', into(network, TreePath.root()));

    sut.moveTo(
      into(power, TreePath.root()),
      into(network, TreePath.root()),
      TreeNodeCode.ofNumber(1),
    );

    expect(sut.parentId()?.equals(power.id)).toBe(true);
    expect(sut.code().asString()).toBe('01');
    expect(sut.releaseEvents()).toEqual([
      new ProductFolderMoved(
        sut.id.asString(),
        network.id.asString(),
        power.id.asString(),
        'شبکه',
        'قدرت',
        '4',
        '01',
      ),
    ]);
  });

  it('moving a folder to the root records the root as an empty full name', () => {
    const network = folder('شبکه', '02');
    const sut = folder('مس', '4', into(network, TreePath.root()));

    sut.moveTo(
      TreePath.root(),
      into(network, TreePath.root()),
      TreeNodeCode.ofNumber(3),
    );

    expect(sut.parentId()).toBeNull();
    expect(sut.releaseEvents()).toEqual([
      new ProductFolderMoved(
        sut.id.asString(),
        network.id.asString(),
        null,
        'شبکه',
        '',
        '4',
        '03',
      ),
    ]);
  });

  it('moving a folder to the parent it already has keeps its code and records nothing', () => {
    const network = folder('شبکه', '02');
    const sut = folder('مس', '4', into(network, TreePath.root()));

    sut.moveTo(
      into(network, TreePath.root()),
      into(network, TreePath.root()),
      TreeNodeCode.ofNumber(9),
    );

    expect(sut.code().asString()).toBe('4');
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('refuses moving a folder into itself, changing nothing', () => {
    const sut = folder('شبکه', '02');

    expect(() =>
      sut.moveTo(
        into(sut, TreePath.root()),
        TreePath.root(),
        TreeNodeCode.ofNumber(1),
      ),
    ).toThrow(ProductFolderMoveIntoItself.of(sut.id.asString()));
    expect(sut.parentId()).toBeNull();
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('refuses moving a folder into one of its descendants, a grandchild included', () => {
    const sut = folder('شبکه', '02');
    const child = folder('UTP', '003', into(sut, TreePath.root()));
    const grandchild = folder(
      'مس',
      '4',
      into(child, into(sut, TreePath.root())),
    );
    const grandchildPath = into(
      grandchild,
      into(child, into(sut, TreePath.root())),
    );

    expect(() =>
      sut.moveTo(grandchildPath, TreePath.root(), TreeNodeCode.ofNumber(1)),
    ).toThrow(ProductFolderMoveIntoItself.of(sut.id.asString()));
    expect(sut.parentId()).toBeNull();
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('tells, without moving, whether it may move to a destination', () => {
    const sut = folder('شبکه', '02');
    const child = folder('UTP', '003', into(sut, TreePath.root()));
    const power = folder('قدرت', '01');

    expect(() =>
      sut.assertCanMoveTo(into(child, into(sut, TreePath.root()))),
    ).toThrow(ProductFolderMoveIntoItself.of(sut.id.asString()));
    expect(() =>
      sut.assertCanMoveTo(into(power, TreePath.root())),
    ).not.toThrow();
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('tells whether a parent would move it: its own, the root included, would not', () => {
    const network = folder('شبکه', '02');
    const utp = folder('UTP', '003', into(network, TreePath.root()));

    expect(utp.wouldMoveTo(null)).toBe(true);
    expect(utp.wouldMoveTo(Identity.new())).toBe(true);
    expect(utp.wouldMoveTo(network.id)).toBe(false);
    expect(network.wouldMoveTo(null)).toBe(false);
  });

  it('deleting a folder records its parent, name, code and full name', () => {
    const network = folder('شبکه', '02');
    const sut = folder('UTP', '003', into(network, TreePath.root()));

    sut.delete(into(network, TreePath.root()));

    expect(sut.releaseEvents()).toEqual([
      new ProductFolderDeleted(
        sut.id.asString(),
        network.id.asString(),
        'UTP',
        '003',
        'شبکه UTP',
      ),
    ]);
  });

  it('refuses a deletion told of a parent it does not have', () => {
    const sut = folder('شبکه', '02');

    expect(() =>
      sut.delete(into(folder('قدرت', '01'), TreePath.root())),
    ).toThrow();
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('reconstructing a folder from persistence records no event', () => {
    const id = Identity.new();
    const parentId = Identity.new();

    const sut = ProductFolder.fromPersistence(
      id,
      parentId,
      TreeNodeName.fromString('مس'),
      TreeNodeCode.fromStored('4'),
    );

    expect(sut.id.equals(id)).toBe(true);
    expect(sut.parentId()?.equals(parentId)).toBe(true);
    expect(sut.releaseEvents()).toEqual([]);
  });
});
