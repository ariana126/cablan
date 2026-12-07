import { StandardBomReadRepository } from '@manufacturing-instructions/application/service/standard-bom-read.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { ListStandardBomsQuery } from './list-standard-boms.query';
import { StandardBomReadModel } from './standard-bom.read-model';

@QueryHandler(ListStandardBomsQuery)
export class ListStandardBomsHandler implements IQueryHandler<ListStandardBomsQuery> {
  constructor(private readonly reads: StandardBomReadRepository) {}

  execute(query: ListStandardBomsQuery): Promise<StandardBomReadModel[]> {
    return this.reads.list({
      manufacturingInstructionId: query.manufacturingInstructionId,
    });
  }
}
