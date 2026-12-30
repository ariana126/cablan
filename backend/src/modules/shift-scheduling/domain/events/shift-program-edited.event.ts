import { DomainEvent } from '@framework/domain';

import { ShiftProgramSnapshot } from './shift-program.snapshot';

// One entry per field that actually changed. `days` is the whole cycle before
// and after.
export type ShiftProgramFieldChange = {
  [Field in keyof ShiftProgramSnapshot]: {
    readonly field: Field;
    readonly previousValue: ShiftProgramSnapshot[Field];
    readonly newValue: ShiftProgramSnapshot[Field];
  };
}[keyof ShiftProgramSnapshot];

export class ShiftProgramEdited implements DomainEvent {
  constructor(
    public readonly programId: string,
    // The name after the edit.
    public readonly name: string,
    public readonly changes: readonly ShiftProgramFieldChange[],
  ) {}
}
