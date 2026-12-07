import { Identity } from '@framework/domain';
import {
  ManufacturingInstructionComponentNotFound,
  ManufacturingInstructionCompositionEntryNotFound,
  ManufacturingInstructionMaterialNotFound,
  ManufacturingInstructionProductNotFound,
} from '@manufacturing-instructions/application/exceptions';
import { StubCatalog } from '@manufacturing-instructions/application/support/stub-catalog';
import { MiComponentLine } from '@manufacturing-instructions/domain/value/mi-component-line.vo';
import { MiMaterialLine } from '@manufacturing-instructions/domain/value/mi-material-line.vo';
import { MiProduct } from '@manufacturing-instructions/domain/value/mi-product.vo';
import { QueryBus } from '@nestjs/cqrs';
import { GetProductQuery } from '@products/application/queries/get-product/get-product.query';

import { MiCompositionFactory } from './mi-composition.factory';

function errorOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.then(
    () => {},
    (error: unknown) => error,
  );
}

describe('MiCompositionFactory', () => {
  const core = Identity.new().asString();
  const sheath = Identity.new().asString();
  const copper = Identity.new().asString();
  const tin = Identity.new().asString();
  const pvc = Identity.new().asString();
  const productId = Identity.new();

  function catalog(): StubCatalog {
    return new StubCatalog()
      .withComponent(core, 'مغزی')
      .withComponent(sheath, 'روکش')
      .withMaterial(copper, 'مسی')
      .withMaterial(tin, 'قلع')
      .withMaterial(pvc, 'PVC')
      .withProduct(productId.asString(), 'کابل NYY', 'P-1');
  }

  describe('the product', () => {
    it('snapshots its full name and code, read for a snapshot', async () => {
      const queries = catalog();
      const sut = new MiCompositionFactory(
        queries.bus() as unknown as QueryBus,
      );

      const product = await sut.productOf(productId);

      expect(product).toEqual(MiProduct.of(productId, 'کابل NYY', 'P-1'));
      expect(queries.bus().executedQueries).toContainEqual(
        new GetProductQuery(productId, true),
      );
    });

    it('refuses a product that does not exist as the request’s own 400', async () => {
      const unknown = Identity.new();
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      expect(await errorOf(sut.productOf(unknown))).toEqual(
        ManufacturingInstructionProductNotFound.withId(unknown.asString()),
      );
    });
  });

  describe('a composition registered', () => {
    it('names each component and material from the catalog, in the order sent', async () => {
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      const lines = await sut.componentLines([
        { componentId: sheath, materialIds: [pvc] },
        { componentId: core, materialIds: [tin, copper] },
      ]);

      expect(lines).toEqual([
        MiComponentLine.of(Identity.fromString(sheath), 'روکش', [
          MiMaterialLine.of(Identity.fromString(pvc), 'PVC'),
        ]),
        MiComponentLine.of(Identity.fromString(core), 'مغزی', [
          MiMaterialLine.of(Identity.fromString(tin), 'قلع'),
          MiMaterialLine.of(Identity.fromString(copper), 'مسی'),
        ]),
      ]);
    });

    it('refuses an unregistered component', async () => {
      const unknown = Identity.new().asString();
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      expect(
        await errorOf(
          sut.componentLines([{ componentId: unknown, materialIds: [copper] }]),
        ),
      ).toEqual(ManufacturingInstructionComponentNotFound.withId(unknown));
    });

    it('refuses an unregistered material', async () => {
      const unknown = Identity.new().asString();
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      expect(
        await errorOf(
          sut.componentLines([{ componentId: core, materialIds: [unknown] }]),
        ),
      ).toEqual(ManufacturingInstructionMaterialNotFound.withId(unknown));
    });
  });

  describe('a composition edited', () => {
    const current = [
      MiComponentLine.of(Identity.fromString(core), 'مغزی', [
        MiMaterialLine.of(Identity.fromString(copper), 'مسی'),
      ]),
    ];

    it('tells kept, replacing and added lines apart', async () => {
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      const revised = await sut.reviseComponentLines(current, [
        {
          componentId: core,
          materials: [
            { materialId: tin, replacesMaterialId: copper },
            { materialId: pvc },
          ],
        },
        { componentId: sheath, materials: [{ materialId: pvc }] },
      ]);

      expect(
        revised.map((line) => line.standsFor()?.asString() ?? null),
      ).toEqual([core, null]);
      expect(
        revised[0]
          .materials()
          .map((material) => [
            material.replaces()?.asString() ?? null,
            material.isAdded(),
          ]),
      ).toEqual([
        [copper, false],
        [null, true],
      ]);
    });

    it('reads a component replacing another, its materials referring to the replaced one’s', async () => {
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      const [line] = await sut.reviseComponentLines(current, [
        {
          componentId: sheath,
          replacesComponentId: core,
          materials: [{ materialId: copper }],
        },
      ]);

      expect(line.replaces()?.asString()).toBe(core);
      expect(line.materials()[0].standsFor()?.asString()).toBe(copper);
    });

    it('refuses a replacement of a line the MI does not hold', async () => {
      const sut = new MiCompositionFactory(
        catalog().bus() as unknown as QueryBus,
      );

      expect(
        await errorOf(
          sut.reviseComponentLines(current, [
            {
              componentId: sheath,
              replacesComponentId: tin,
              materials: [{ materialId: pvc }],
            },
          ]),
        ),
      ).toEqual(
        ManufacturingInstructionCompositionEntryNotFound.forComponent(tin),
      );
    });
  });
});
