import { InMemoryComponentRepository } from '@products/application/support/in-memory-component-repository';
import { InMemoryMaterialRepository } from '@products/application/support/in-memory-material-repository';
import { Component } from '@products/domain/component.aggregate';
import { Material } from '@products/domain/material.aggregate';
import { ComponentName } from '@products/domain/value/component-name.vo';
import { MaterialCode } from '@products/domain/value/material-code.vo';
import { MaterialName } from '@products/domain/value/material-name.vo';

import {
  CatalogEntry,
  CompositionCatalog,
} from './composition-catalog.read-model';
import { GetCompositionCatalogHandler } from './get-composition-catalog.handler';
import { GetCompositionCatalogQuery } from './get-composition-catalog.query';

describe('GetCompositionCatalogHandler', () => {
  it('names the registered components and materials asked for, leaving unknown ids out', async () => {
    const components = new InMemoryComponentRepository();
    const materials = new InMemoryMaterialRepository();
    const core = components.seed(
      Component.register(ComponentName.fromString('مغزی')),
    );
    components.seed(Component.register(ComponentName.fromString('روکش')));
    const copper = materials.seed(
      Material.register(
        MaterialName.fromString('مسی'),
        MaterialCode.fromString('M-1'),
      ),
    );
    const sut = new GetCompositionCatalogHandler(components, materials);

    const catalog = await sut.execute(
      new GetCompositionCatalogQuery(
        [core.id.asString(), 'unknown-component'],
        [copper.id.asString(), 'unknown-material'],
      ),
    );

    expect(catalog).toEqual(
      new CompositionCatalog(
        [new CatalogEntry(core.id.asString(), 'مغزی')],
        [new CatalogEntry(copper.id.asString(), 'مسی')],
      ),
    );
  });
});
