import { Identity } from '@framework/domain';

import { ProductFolderEdited } from './events/product-folder-edited.event';
import { ProductFolder } from './product-folder.aggregate';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreeNodeName } from './value/tree-node-name.vo';

const name = (text: string) => TreeNodeName.fromString(text);
const code = (text: string) => TreeNodeCode.fromStored(text);

describe('ProductFolder', () => {
  // Folders the system makes, renames and removes leave no audit entry.
  it('is made and renamed by the system without an event', () => {
    const parentId = Identity.new();
    const sut = ProductFolder.make(parentId, name('مس'), code('01'));

    sut.rename(name('مسی'));

    expect(sut.asSegment()).toEqual({
      id: sut.id.asString(),
      name: 'مسی',
      code: '01',
    });
    expect(sut.parentId()).toEqual(parentId);
    expect(sut.releaseEvents()).toEqual([]);
  });

  it('takes another code, recorded before and after; its own is no change', () => {
    const sut = ProductFolder.make(null, name('کابل شبکه'), code('01'));

    sut.recode(code('05'));
    sut.recode(code('05'));

    expect(sut.code().asString()).toBe('05');
    expect(sut.releaseEvents()).toEqual([
      new ProductFolderEdited(sut.id.asString(), '01', '05'),
    ]);
  });
});
