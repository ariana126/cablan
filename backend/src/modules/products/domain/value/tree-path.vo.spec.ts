import { Identity } from '@framework/domain';

import { TreePath } from './tree-path.vo';

function segment(name: string, code: string) {
  return { id: Identity.new().asString(), name, code };
}

describe('TreePath', () => {
  const network = segment('شبکه', '02');
  const utp = segment('UTP', '003');
  const copper = segment('مس', '4');
  const gauge = segment('0.42', '001');

  it("joins the path's names with one space and its codes with '/'", () => {
    const sut = TreePath.of([network, utp, copper, gauge]);

    expect(sut.fullNameOf('LEGRAND')).toBe('شبکه UTP مس 0.42 LEGRAND');
    expect(sut.fullCodeOf('7')).toBe('02/003/4/001/7');
  });

  it('keeps a repeated word rather than de-duplicating it', () => {
    const sut = TreePath.of([segment('مس', '1'), segment('مس', '2')]);

    expect(sut.fullNameOf('مس')).toBe('مس مس مس');
  });

  // Issue #141: a path-named product without a closing phrase is named by
  // its folders alone.
  it('drops an empty own name from the full name rather than ending it in a space', () => {
    const sut = TreePath.of([network, utp]);

    expect(sut.fullNameOf('')).toBe('شبکه UTP');
  });

  it('gives a node at the root its own name and code', () => {
    const sut = TreePath.root();

    expect(sut.fullNameOf('کابل NYY')).toBe('کابل NYY');
    expect(sut.fullCodeOf('TMP-1')).toBe('TMP-1');
    expect(sut.fullName()).toBe('');
    expect(sut.folderId()).toBeNull();
  });

  it('names the folder it leads to by its last segment', () => {
    const sut = TreePath.of([network, utp]);

    expect(sut.folderId()?.asString()).toBe(utp.id);
    expect(sut.fullName()).toBe('شبکه UTP');
    expect(sut.fullCode()).toBe('02/003');
  });

  it('tells whether it passes through a folder', () => {
    const sut = TreePath.of([network, utp]);

    expect(sut.passesThrough(Identity.fromString(network.id))).toBe(true);
    expect(sut.passesThrough(Identity.fromString(utp.id))).toBe(true);
    expect(sut.passesThrough(Identity.new())).toBe(false);
  });

  it('extends to a child folder without changing itself', () => {
    const sut = TreePath.of([network]);

    const extended = sut.extendedWith(utp);

    expect(extended.fullCodeOf('4')).toBe('02/003/4');
    expect(sut.fullCode()).toBe('02');
  });
});
