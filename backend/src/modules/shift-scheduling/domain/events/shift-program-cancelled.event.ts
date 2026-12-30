import { DomainEvent } from '@framework/domain';

import { ShiftProgramSnapshot } from './shift-program.snapshot';

export class ShiftProgramCancelled implements DomainEvent {
  constructor(
    public readonly programId: string,
    // The program as it stood when cancelled.
    public readonly snapshot: ShiftProgramSnapshot,
  ) {}
}
