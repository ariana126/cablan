import { DomainEvent } from '@framework/domain';

import { ShiftProgramSnapshot } from './shift-program.snapshot';

export class ShiftProgramDefined implements DomainEvent {
  constructor(
    public readonly programId: string,
    public readonly snapshot: ShiftProgramSnapshot,
  ) {}
}
