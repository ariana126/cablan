import { EntityNotFound, Identity } from '@framework/domain';
import { ManufacturingInstructionReadModel } from '@manufacturing-instructions/application/queries/list-manufacturing-instructions/manufacturing-instruction.read-model';
import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetManufacturingInstructionByMiCodeQuery } from './get-manufacturing-instruction-by-mi-code.query';

// The query `boms` reads an MI through on the `QueryBus` — never its
// repository (see `.dependency-cruiser.cjs`).
@QueryHandler(GetManufacturingInstructionByMiCodeQuery)
export class GetManufacturingInstructionByMiCodeHandler implements IQueryHandler<GetManufacturingInstructionByMiCodeQuery> {
  constructor(private readonly reads: ManufacturingInstructionReadRepository) {}

  async execute(
    query: GetManufacturingInstructionByMiCodeQuery,
  ): Promise<ManufacturingInstructionReadModel> {
    const mi = await this.reads.findByMiCode(
      MiCode.fromString(query.miCode),
      query.forShare,
    );
    if (mi === null) {
      throw EntityNotFound.withId(Identity.fromString(query.miCode));
    }
    return mi;
  }
}
