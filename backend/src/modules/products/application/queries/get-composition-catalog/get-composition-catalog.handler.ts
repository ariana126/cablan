import { Identity } from '@framework/domain';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';
import { ComponentRepository } from '@products/domain/service/component.repository';
import { MaterialRepository } from '@products/domain/service/material.repository';

import {
  CatalogEntry,
  CompositionCatalog,
} from './composition-catalog.read-model';
import { GetCompositionCatalogQuery } from './get-composition-catalog.query';

@QueryHandler(GetCompositionCatalogQuery)
export class GetCompositionCatalogHandler implements IQueryHandler<GetCompositionCatalogQuery> {
  constructor(
    private readonly componentRepository: ComponentRepository,
    private readonly materialRepository: MaterialRepository,
  ) {}

  async execute(
    query: GetCompositionCatalogQuery,
  ): Promise<CompositionCatalog> {
    const components = await this.componentRepository.findByIds(
      query.componentIds.map((id) => Identity.fromString(id)),
    );
    const materials = await this.materialRepository.findByIds(
      query.materialIds.map((id) => Identity.fromString(id)),
    );
    return new CompositionCatalog(
      components.map(
        (component) =>
          new CatalogEntry(
            component.id.asString(),
            component.name().asString(),
          ),
      ),
      materials.map(
        (material) =>
          new CatalogEntry(material.id.asString(), material.name().asString()),
      ),
    );
  }
}
