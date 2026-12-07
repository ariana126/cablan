import { EntityNotFound, Identity } from '@framework/domain';
import { StandardBomReadRepository } from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetStandardBomDetailQuery } from './get-standard-bom-detail.query';
import {
  StandardBomDetail,
  StandardBomDetailComponentItem,
  StandardBomDetailMaterialItem,
} from './standard-bom-detail.read-model';

@QueryHandler(GetStandardBomDetailQuery)
export class GetStandardBomDetailHandler implements IQueryHandler<GetStandardBomDetailQuery> {
  constructor(private readonly reads: StandardBomReadRepository) {}

  async execute(query: GetStandardBomDetailQuery): Promise<StandardBomDetail> {
    const standardBom = await this.reads.findById(query.standardBomId);
    if (standardBom === null) {
      throw EntityNotFound.withId(Identity.fromString(query.standardBomId));
    }
    const components = standardBom.components.map(
      (component) =>
        new StandardBomDetailComponentItem(
          component.id,
          component.name,
          component.materials.map(
            (material) =>
              new StandardBomDetailMaterialItem(
                material.id,
                material.name,
                material.weight,
              ),
          ),
        ),
    );
    return new StandardBomDetail(
      standardBom.id,
      standardBom.manufacturingInstructionId,
      components,
      components
        .flatMap((component) => component.materials)
        .reduce((sum, material) => sum + material.weight, 0),
    );
  }
}
