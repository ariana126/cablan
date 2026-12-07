import { EntityNotFound } from '@framework/domain';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetManufacturingInstructionQuery } from './get-manufacturing-instruction.query';

@QueryHandler(GetManufacturingInstructionQuery)
export class GetManufacturingInstructionHandler implements IQueryHandler<GetManufacturingInstructionQuery> {
  constructor(private readonly reads: ManufacturingInstructionReadRepository) {}

  async execute(
    query: GetManufacturingInstructionQuery,
  ): Promise<ManufacturingInstructionReadModel> {
    const mi = await this.reads.findById(
      query.manufacturingInstructionId.asString(),
    );
    if (mi === null) {
      throw EntityNotFound.withId(query.manufacturingInstructionId);
    }
    return mi;
  }
}
