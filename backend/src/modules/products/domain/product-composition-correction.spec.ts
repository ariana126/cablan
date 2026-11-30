import { Identity } from '@framework/domain';

import { ProductCompositionCorrected } from './events/product-composition-corrected.event';
import { ProductMoved } from './events/product-moved.event';
import { ProductCompositionDuplicateEntry } from './exceptions/product-composition-duplicate-entry.exception';
import { ProductCompositionEntryClaimedTwice } from './exceptions/product-composition-entry-claimed-twice.exception';
import { ProductFullNameEmpty } from './exceptions/product-full-name-empty.exception';
import { Product } from './product.aggregate';
import { ProductComponentLine } from './value/product-component-line.vo';
import { ProductMaterialLine } from './value/product-material-line.vo';
import { ProductName } from './value/product-name.vo';
import { ProductNaming } from './value/product-naming.vo';
import {
  RevisedComponentLine,
  RevisedMaterialLine,
} from './value/revised-component-line.vo';
import { TreeNodeCode } from './value/tree-node-code.vo';
import { TreePath } from './value/tree-path.vo';

// Issue #136: the System Admin's correction of a product's composition in
// use — additions and replacements, never a removal — classified against the
// product's current lines by id.
const core = Identity.new();
const sheath = Identity.new();
const conductor = Identity.new();
const armour = Identity.new();
const copper = Identity.new();
const zinc = Identity.new();
const pvc = Identity.new();
const tin = Identity.new();
const aluminium = Identity.new();
const steel = Identity.new();

const material = (id: Identity, name: string) =>
  ProductMaterialLine.of(id, name);
const kept = (id: Identity, name: string) =>
  RevisedMaterialLine.kept(material(id, name));
const added = (id: Identity, name: string) =>
  RevisedMaterialLine.added(material(id, name));

/** «کابل»: مغزی (مس، روی), روکش (PVC). */
function cable(): Product {
  const product = Product.register(
    ProductName.fromString('کابل'),
    TreeNodeCode.fromString('P-1'),
    TreePath.root(),
    [
      ProductComponentLine.of(core, 'مغزی', [
        material(copper, 'مس'),
        material(zinc, 'روی'),
      ]),
      ProductComponentLine.of(sheath, 'روکش', [material(pvc, 'PVC')]),
    ],
    ProductNaming.path(),
  );
  product.releaseEvents();
  return product;
}

const keptCore = (...extra: RevisedMaterialLine[]) =>
  RevisedComponentLine.kept(core, 'مغزی', [
    kept(copper, 'مس'),
    kept(zinc, 'روی'),
    ...extra,
  ]);
const keptSheath = () =>
  RevisedComponentLine.kept(sheath, 'روکش', [kept(pvc, 'PVC')]);

// What `act` throws — `toThrow()` cannot take an exception class whose
// constructor is private, as the domain's named-constructor exceptions are.
function errorThrownBy(act: () => unknown): unknown {
  try {
    act();
  } catch (error) {
    return error;
  }
  return undefined;
}

describe('Product — the System Admin’s correction of its composition (issue #136)', () => {
  describe('telling a correction apart', () => {
    it('is a correction adding a material to a component it keeps', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptCore(added(tin, 'قلع')),
        keptSheath(),
      ]);

      expect(correction).toEqual({
        added: [
          {
            componentId: core.asString(),
            componentName: 'مغزی',
            materialId: tin.asString(),
            materialName: 'قلع',
            componentPosition: 0,
            materialPosition: 2,
          },
        ],
        replacedComponents: [],
        replacedMaterials: [],
        finalComposition: [
          {
            componentId: core.asString(),
            materialIds: [copper.asString(), zinc.asString(), tin.asString()],
          },
          { componentId: sheath.asString(), materialIds: [pvc.asString()] },
        ],
      });
    });

    it('is a correction adding a component, each of its materials an added line', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptCore(),
        keptSheath(),
        RevisedComponentLine.added(armour, 'زره', [added(steel, 'فولاد')]),
      ]);

      expect(correction?.added).toEqual([
        {
          componentId: armour.asString(),
          componentName: 'زره',
          materialId: steel.asString(),
          materialName: 'فولاد',
          componentPosition: 2,
          materialPosition: 0,
        },
      ]);
    });

    it('is a correction replacing a material of a component it keeps', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        RevisedComponentLine.kept(core, 'مغزی', [
          RevisedMaterialLine.replacing(
            copper,
            material(aluminium, 'آلومینیوم'),
          ),
          kept(zinc, 'روی'),
        ]),
        keptSheath(),
      ]);

      expect(correction?.replacedMaterials).toEqual([
        {
          componentId: core.asString(),
          previousMaterialId: copper.asString(),
          materialId: aluminium.asString(),
          name: 'آلومینیوم',
        },
      ]);
      expect(correction?.added).toEqual([]);
    });

    it('is a correction replacing a component, its materials kept under the new one', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        RevisedComponentLine.replacing(core, conductor, 'هادی', [
          kept(copper, 'مس'),
          RevisedMaterialLine.replacing(zinc, material(tin, 'قلع')),
        ]),
        keptSheath(),
      ]);

      expect(correction?.replacedComponents).toEqual([
        {
          previousComponentId: core.asString(),
          componentId: conductor.asString(),
          name: 'هادی',
        },
      ]);
      expect(correction?.replacedMaterials).toEqual([
        {
          componentId: conductor.asString(),
          previousMaterialId: zinc.asString(),
          materialId: tin.asString(),
          name: 'قلع',
        },
      ]);
    });

    it('lets a reordering ride along with a correction, in the final composition', () => {
      const sut = cable();

      const correction = sut.compositionCorrectionBy([
        keptSheath(),
        keptCore(added(tin, 'قلع')),
      ]);

      expect(correction?.finalComposition.map((c) => c.componentId)).toEqual([
        sheath.asString(),
        core.asString(),
      ]);
      expect(correction?.added[0].componentPosition).toBe(1);
    });

    it('is no correction when a component is removed, whatever else it adds', () => {
      const sut = cable();

      expect(
        sut.compositionCorrectionBy([
          keptCore(added(tin, 'قلع')),
          RevisedComponentLine.added(armour, 'زره', [added(steel, 'فولاد')]),
        ]),
      ).toBeNull();
    });

    it('is no correction when a material of a component it keeps is removed', () => {
      const sut = cable();

      expect(
        sut.compositionCorrectionBy([
          RevisedComponentLine.kept(core, 'مغزی', [
            kept(copper, 'مس'),
            added(tin, 'قلع'),
          ]),
          keptSheath(),
        ]),
      ).toBeNull();
    });

    it('is no correction when a material of a component it replaces is removed', () => {
      const sut = cable();

      expect(
        sut.compositionCorrectionBy([
          RevisedComponentLine.replacing(core, conductor, 'هادی', [
            kept(copper, 'مس'),
          ]),
          keptSheath(),
        ]),
      ).toBeNull();
    });

    it('reads a component removed and added again by name as a removal', () => {
      const sut = cable();

      expect(
        sut.compositionCorrectionBy([
          keptCore(),
          RevisedComponentLine.added(sheath, 'روکش', [added(pvc, 'PVC')]),
        ]),
      ).toBeNull();
    });

    it('is no correction for its composition resent as it is', () => {
      expect(
        cable().compositionCorrectionBy([keptCore(), keptSheath()]),
      ).toBeNull();
    });

    it('is no correction for a reordering alone', () => {
      expect(
        cable().compositionCorrectionBy([keptSheath(), keptCore()]),
      ).toBeNull();
    });

    it('reads a line replaced by itself as kept', () => {
      expect(
        cable().compositionCorrectionBy([
          RevisedComponentLine.replacing(core, core, 'مغزی', [
            RevisedMaterialLine.replacing(copper, material(copper, 'مس')),
            kept(zinc, 'روی'),
          ]),
          keptSheath(),
        ]),
      ).toBeNull();
    });
  });

  describe('correcting it', () => {
    it('gives the product the corrected composition', () => {
      const sut = cable();

      sut.correctComposition(
        ProductName.fromString('کابل'),
        [keptCore(added(tin, 'قلع')), keptSheath()],
        TreePath.root(),
        TreeNodeCode.fromString('P-1'),
        ProductNaming.path(),
      );

      expect(sut.components()).toEqual([
        ProductComponentLine.of(core, 'مغزی', [
          material(copper, 'مس'),
          material(zinc, 'روی'),
          material(tin, 'قلع'),
        ]),
        ProductComponentLine.of(sheath, 'روکش', [material(pvc, 'PVC')]),
      ]);
    });

    it('records one ProductCompositionCorrected with the composition before and after', () => {
      const sut = cable();

      sut.correctComposition(
        ProductName.fromString('کابل'),
        [
          RevisedComponentLine.kept(core, 'مغزی', [
            RevisedMaterialLine.replacing(
              copper,
              material(aluminium, 'آلومینیوم'),
            ),
            kept(zinc, 'روی'),
          ]),
          keptSheath(),
        ],
        TreePath.root(),
        TreeNodeCode.fromString('P-1'),
        ProductNaming.path(),
      );

      expect(sut.releaseEvents()).toEqual([
        new ProductCompositionCorrected(
          sut.id.asString(),
          [
            { name: 'مغزی', materials: [{ name: 'مس' }, { name: 'روی' }] },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          [
            {
              name: 'مغزی',
              materials: [{ name: 'آلومینیوم' }, { name: 'روی' }],
            },
            { name: 'روکش', materials: [{ name: 'PVC' }] },
          ],
          'کابل',
          'کابل',
          'path',
          'path',
        ),
      ]);
    });

    it('carries a name corrected in the same edit in that one event, renaming the product', () => {
      const sut = cable();

      sut.correctComposition(
        ProductName.fromString('کابل NYY'),
        [keptCore(added(tin, 'قلع')), keptSheath()],
        TreePath.root(),
        TreeNodeCode.fromString('P-1'),
        ProductNaming.path(),
      );

      const events = sut.releaseEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        previousName: 'کابل',
        newName: 'کابل NYY',
      });
      expect(sut.name().asString()).toBe('کابل NYY');
    });

    it('gives a name corrected in the same edit the full name of its folder, the code and folder unchanged', () => {
      const power = { id: Identity.new().asString(), name: 'قدرت', code: '01' };
      const sut = Product.register(
        ProductName.fromString('کابل'),
        TreeNodeCode.fromString('7'),
        TreePath.of([power]),
        [ProductComponentLine.of(core, 'مغزی', [material(copper, 'مس')])],
        ProductNaming.path(),
      );

      sut.correctComposition(
        ProductName.fromString('کابل NYY'),
        [
          RevisedComponentLine.kept(core, 'مغزی', [
            kept(copper, 'مس'),
            added(tin, 'قلع'),
          ]),
        ],
        TreePath.of([power]),
        TreeNodeCode.fromString('7'),
        ProductNaming.path(),
      );

      expect(sut.fullName()).toBe('قدرت کابل NYY');
      expect(sut.fullCode()).toBe('01/7');
      expect(sut.folderId()?.asString()).toBe(power.id);
    });

    // `location` is where the whole edit leaves it: another folder's path is
    // a move in the same edit, recorded after the one correction.
    it('moves it to the path the edit leaves it at, recording the move after the correction', () => {
      const sut = cable();
      const power = { id: Identity.new().asString(), name: 'قدرت', code: '01' };

      sut.correctComposition(
        ProductName.fromString('کابل NYY'),
        [keptCore(added(tin, 'قلع')), keptSheath()],
        TreePath.of([power]),
        TreeNodeCode.fromString('P-1'),
        ProductNaming.path(),
      );

      expect(sut.folderId()?.asString()).toBe(power.id);
      expect(sut.releaseEvents().map((event) => event.constructor)).toEqual([
        ProductCompositionCorrected,
        ProductMoved,
      ]);
    });

    // Issue #141: the full name is judged once, as the whole edit leaves it.
    it('refuses an edit leaving it no full name, changing nothing', () => {
      const sut = cable();

      expect(() =>
        sut.correctComposition(
          ProductName.fromString(''),
          [keptCore(added(tin, 'قلع')), keptSheath()],
          TreePath.root(),
          TreeNodeCode.fromString('P-1'),
          ProductNaming.path(),
        ),
      ).toThrow(ProductFullNameEmpty);
      expect(sut.name().asString()).toBe('کابل');
      expect(sut.components()).toHaveLength(2);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('keeps the names its kept lines recorded', () => {
      const sut = cable();

      sut.correctComposition(
        ProductName.fromString('کابل'),
        [
          RevisedComponentLine.kept(core, 'مغزی (نام دیگر)', [
            kept(copper, 'مس'),
            kept(zinc, 'روی'),
            added(tin, 'قلع'),
          ]),
          keptSheath(),
        ],
        TreePath.root(),
        TreeNodeCode.fromString('P-1'),
        ProductNaming.path(),
      );

      expect(sut.components()[0].name()).toBe('مغزی');
    });

    it('refuses a material added twice to one component, changing nothing', () => {
      const sut = cable();

      expect(
        errorThrownBy(() =>
          sut.correctComposition(
            ProductName.fromString('کابل'),
            [keptCore(added(copper, 'مس')), keptSheath()],
            TreePath.root(),
            TreeNodeCode.fromString('P-1'),
            ProductNaming.path(),
          ),
        ),
      ).toBeInstanceOf(ProductCompositionDuplicateEntry);
      expect(sut.components()[0].materials()).toHaveLength(2);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('refuses a component the product already has, added again', () => {
      const sut = cable();

      expect(
        errorThrownBy(() =>
          sut.correctComposition(
            ProductName.fromString('کابل'),
            [
              keptCore(),
              keptSheath(),
              RevisedComponentLine.added(core, 'مغزی', [added(tin, 'قلع')]),
            ],
            TreePath.root(),
            TreeNodeCode.fromString('P-1'),
            ProductNaming.path(),
          ),
        ),
      ).toBeInstanceOf(ProductCompositionDuplicateEntry);
    });

    it('refuses a replacement making a component the product already has', () => {
      const sut = cable();

      expect(
        errorThrownBy(() =>
          sut.correctComposition(
            ProductName.fromString('کابل'),
            [
              RevisedComponentLine.replacing(core, sheath, 'روکش', [
                kept(copper, 'مس'),
                kept(zinc, 'روی'),
              ]),
              keptSheath(),
            ],
            TreePath.root(),
            TreeNodeCode.fromString('P-1'),
            ProductNaming.path(),
          ),
        ),
      ).toBeInstanceOf(ProductCompositionDuplicateEntry);
    });

    it.each([
      [
        'a component kept and replaced at once',
        () => [
          keptCore(),
          RevisedComponentLine.replacing(core, conductor, 'هادی', [
            kept(copper, 'مس'),
            kept(zinc, 'روی'),
          ]),
          keptSheath(),
        ],
      ],
      [
        'a component replaced twice',
        () => [
          RevisedComponentLine.replacing(core, conductor, 'هادی', [
            kept(copper, 'مس'),
            kept(zinc, 'روی'),
          ]),
          RevisedComponentLine.replacing(core, armour, 'زره', [
            kept(copper, 'مس'),
            kept(zinc, 'روی'),
          ]),
          keptSheath(),
        ],
      ],
      [
        'a material kept and replaced at once',
        () => [
          keptCore(RevisedMaterialLine.replacing(copper, material(tin, 'قلع'))),
          keptSheath(),
        ],
      ],
      [
        'a material replaced twice',
        () => [
          RevisedComponentLine.kept(core, 'مغزی', [
            RevisedMaterialLine.replacing(copper, material(tin, 'قلع')),
            RevisedMaterialLine.replacing(copper, material(aluminium, 'آل')),
            kept(zinc, 'روی'),
          ]),
          keptSheath(),
        ],
      ],
    ])('refuses %s, changing nothing', (_label, revised) => {
      const sut = cable();

      const refusal = errorThrownBy(() =>
        sut.correctComposition(
          ProductName.fromString('کابل'),
          revised(),
          TreePath.root(),
          TreeNodeCode.fromString('P-1'),
          ProductNaming.path(),
        ),
      );

      expect(refusal).toBeInstanceOf(ProductCompositionEntryClaimedTwice);
      expect(sut.components()).toHaveLength(2);
      expect(sut.releaseEvents()).toEqual([]);
    });

    it('names the entry claimed twice', () => {
      const sut = cable();

      const refusal = errorThrownBy(() =>
        sut.correctComposition(
          ProductName.fromString('کابل'),
          [
            keptCore(
              RevisedMaterialLine.replacing(copper, material(tin, 'قلع')),
            ),
            keptSheath(),
          ],
          TreePath.root(),
          TreeNodeCode.fromString('P-1'),
          ProductNaming.path(),
        ),
      );

      expect(refusal).toMatchObject({ entryId: copper.asString() });
    });

    it('refuses an edit that is no correction', () => {
      const sut = cable();

      expect(() =>
        sut.correctComposition(
          ProductName.fromString('کابل'),
          [keptCore()],
          TreePath.root(),
          TreeNodeCode.fromString('P-1'),
          ProductNaming.path(),
        ),
      ).toThrow();
      expect(sut.components()).toHaveLength(2);
    });
  });
});

// Review finding: no component twice in a product and no material twice in a
// component is the product's own invariant, whatever writes its composition.
describe('Product — no entry twice in its composition', () => {
  it('refuses registering a component twice', () => {
    expect(
      errorThrownBy(() =>
        Product.register(
          ProductName.fromString('کابل'),
          TreeNodeCode.fromString('P-2'),
          TreePath.root(),
          [
            ProductComponentLine.of(core, 'مغزی', [material(copper, 'مس')]),
            ProductComponentLine.of(core, 'مغزی', [material(zinc, 'روی')]),
          ],
          ProductNaming.path(),
        ),
      ),
    ).toBeInstanceOf(ProductCompositionDuplicateEntry);
  });

  it('refuses registering a material twice in one component', () => {
    expect(
      errorThrownBy(() =>
        Product.register(
          ProductName.fromString('کابل'),
          TreeNodeCode.fromString('P-3'),
          TreePath.root(),
          [
            ProductComponentLine.of(core, 'مغزی', [
              material(copper, 'مس'),
              material(copper, 'مس'),
            ]),
          ],
          ProductNaming.path(),
        ),
      ),
    ).toBeInstanceOf(ProductCompositionDuplicateEntry);
  });

  it('still lets one material serve two components', () => {
    expect(() =>
      Product.register(
        ProductName.fromString('کابل'),
        TreeNodeCode.fromString('P-4'),
        TreePath.root(),
        [
          ProductComponentLine.of(core, 'مغزی', [material(copper, 'مس')]),
          ProductComponentLine.of(sheath, 'روکش', [material(copper, 'مس')]),
        ],
        ProductNaming.path(),
      ),
    ).not.toThrow();
  });

  it('refuses a new composition holding a component twice, changing nothing', () => {
    const sut = cable();

    expect(
      errorThrownBy(() =>
        sut.updateComponents([
          ProductComponentLine.of(sheath, 'روکش', [material(pvc, 'PVC')]),
          ProductComponentLine.of(sheath, 'روکش', [material(pvc, 'PVC')]),
        ]),
      ),
    ).toBeInstanceOf(ProductCompositionDuplicateEntry);
    expect(sut.components()[0].name()).toBe('مغزی');
  });
});
