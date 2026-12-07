import { EntityNotFound } from '@framework/domain';
import {
  StandardBomDetailComponentItem,
  StandardBomDetailMaterialItem,
} from '@manufacturing-instructions/application/queries/get-standard-bom-detail/standard-bom-detail.read-model';
import { StandardBomReadRepository } from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetStandardBomReportDetailQuery } from './get-standard-bom-report-detail.query';
import { StandardBomReportDetail } from './standard-bom-report-detail.read-model';

@QueryHandler(GetStandardBomReportDetailQuery)
export class GetStandardBomReportDetailHandler implements IQueryHandler<GetStandardBomReportDetailQuery> {
  constructor(private readonly reads: StandardBomReadRepository) {}

  async execute(
    query: GetStandardBomReportDetailQuery,
  ): Promise<StandardBomReportDetail> {
    const standardBom = await this.reads.findById(
      query.standardBomId.asString(),
    );
    if (standardBom === null) {
      throw EntityNotFound.withId(query.standardBomId);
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
    return new StandardBomReportDetail(
      standardBom.id,
      standardBom.manufacturingInstructionId,
      standardBom.miCode,
      standardBom.productName,
      standardBom.standardLength,
      standardBom.active,
      standardBom.description ?? null,
      standardBom.registeredAt,
      standardBom.isCurrent,
      components,
      components
        .flatMap((component) => component.materials)
        .reduce((sum, material) => sum + material.weight, 0),
    );
  }
}
