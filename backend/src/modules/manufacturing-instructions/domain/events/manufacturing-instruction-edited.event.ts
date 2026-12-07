import { DomainEvent } from '@framework/domain';

import {
  MiCompositionReplacement,
  MiFieldChange,
} from './manufacturing-instruction.snapshot';

/**
 * One edit of an MI, whatever it changed — one event, so one audit entry.
 * `changes` holds a line per field that really changed (`miCode`,
 * `standardLength`, `productName`) and, for a pure reordering of its
 * components (issue #122), one `componentOrder` line: the component names
 * before and after, joined by «، ». `replacedComposition` is the composition
 * before and after when the edit replaced it (an MI not in use) or corrected
 * it (the System Admin's issue #136), `null` otherwise.
 */
export class ManufacturingInstructionEdited implements DomainEvent {
  constructor(
    public readonly manufacturingInstructionId: string,
    /** Its MI code as the edit leaves it. */
    public readonly miCode: string,
    public readonly changes: readonly MiFieldChange[],
    public readonly replacedComposition: MiCompositionReplacement | null,
  ) {}
}
