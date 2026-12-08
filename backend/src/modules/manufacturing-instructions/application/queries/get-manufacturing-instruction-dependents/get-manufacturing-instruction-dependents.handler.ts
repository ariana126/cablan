import { RecordDependencies } from '@framework/application';
import { EntityNotFound } from '@framework/domain';
import { ManufacturingInstructionReadRepository } from '@manufacturing-instructions/application/service/manufacturing-instruction-read.repository';
import { IQueryHandler, QueryHandler } from '@nestjs/cqrs';

import { GetManufacturingInstructionDependentsQuery } from './get-manufacturing-instruction-dependents.query';
import { ManufacturingInstructionDependents } from './manufacturing-instruction-dependents.read-model';

/**
 * The impact preview of the System Admin's correction of an MI (issue
 * #147): the MI's dependents, asked of the very probes the lock on an MI in
 * use asks (`RecordDependencies.dependentsOf()`), so the preview and the
 * 409 can never tell two stories. Advisory: the edit re-checks under the
 * MI's lock when it is saved.
 */
@QueryHandler(GetManufacturingInstructionDependentsQuery)
export class GetManufacturingInstructionDependentsHandler implements IQueryHandler<GetManufacturingInstructionDependentsQuery> {
  constructor(
    private readonly reads: ManufacturingInstructionReadRepository,
    private readonly recordDependencies: RecordDependencies,
  ) {}

  async execute(
    query: GetManufacturingInstructionDependentsQuery,
  ): Promise<ManufacturingInstructionDependents> {
    const id = query.manufacturingInstructionId;
    if ((await this.reads.findById(id.asString())) === null) {
      throw EntityNotFound.withId(id);
    }
    return new ManufacturingInstructionDependents(
      await this.recordDependencies.dependentsOf({
        type: 'ManufacturingInstruction',
        id: id.asString(),
      }),
    );
  }
}
