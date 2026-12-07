import { Identity } from '@framework/domain';

export class GetManufacturingInstructionQuery {
  constructor(public readonly manufacturingInstructionId: Identity) {}
}
