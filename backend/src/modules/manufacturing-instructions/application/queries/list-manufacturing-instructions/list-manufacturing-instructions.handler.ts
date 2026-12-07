import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ListManufacturingInstructionsQuery } from './list-manufacturing-instructions.query';
import { ManufacturingInstructionList } from './manufacturing-instruction.read-model';

@QueryHandler(ListManufacturingInstructionsQuery)
export class ListManufacturingInstructionsHandler implements IQueryHandler<ListManufacturingInstructionsQuery> {
  constructor(private readonly reads: ManufacturingInstructionReadRepository) {}

  async execute(
    query: ListManufacturingInstructionsQuery,
  ): Promise<ManufacturingInstructionList> {
    const items = await this.reads.list({ productId: query.productId });
    return new ManufacturingInstructionList(
      items.toSorted((a, b) => a.miCode.localeCompare(b.miCode)),
    );
  }
}
