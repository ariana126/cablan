import { ApplyToRelatedRecords } from '@framework/application';
import { Identity } from '@framework/domain';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';

import {
  EditMiComponentInput,
  StandardWeightInput,
} from '../manufacturing-instruction-component.input';

/**
 * An edit of an MI: every field absent is left as it is, and a composition
 * line it holds that `components` leaves out is removed. While it is in use,
 * a reordering is allowed to every writer; anything else — a standard
 * length (issue #126), additions and replacements (issue #136), removals,
 * its MI code and its product (issue #147) — only to the System Admin's
 * confirmed correction: `applyToRelatedRecords`, resolved by the controller
 * against the caller's current role. `standardWeights` gives an added line
 * its weight in each standard BOM of the MI.
 */
export class EditManufacturingInstructionCommand {
  constructor(
    public readonly manufacturingInstructionId: Identity,
    public readonly applyToRelatedRecords: ApplyToRelatedRecords = ApplyToRelatedRecords.notAsked(),
    public readonly miCode?: MiCode,
    public readonly standardLength?: StandardLength,
    public readonly productId?: Identity,
    public readonly components?: readonly EditMiComponentInput[],
    public readonly standardWeights?: readonly StandardWeightInput[],
  ) {}
}
