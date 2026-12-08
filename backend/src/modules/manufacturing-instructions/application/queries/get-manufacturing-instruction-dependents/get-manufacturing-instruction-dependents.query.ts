import { Identity } from '@framework/domain';

/** What uses an MI — what the System Admin's correction of it would touch (issue #147). */
export class GetManufacturingInstructionDependentsQuery {
  constructor(public readonly manufacturingInstructionId: Identity) {}
}
