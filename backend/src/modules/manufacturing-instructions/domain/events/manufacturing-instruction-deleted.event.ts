import { DomainEvent } from '@framework/domain';

import { ManufacturingInstructionSnapshot } from './manufacturing-instruction.snapshot';

export class ManufacturingInstructionDeleted implements DomainEvent {
  constructor(
    public readonly manufacturingInstructionId: string,
    // The MI as it stood when it was deleted.
    public readonly snapshot: ManufacturingInstructionSnapshot,
  ) {}
}
