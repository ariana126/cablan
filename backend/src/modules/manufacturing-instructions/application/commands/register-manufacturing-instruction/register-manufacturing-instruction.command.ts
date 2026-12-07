import { Identity } from '@framework/domain';
import { MiCode } from '@manufacturing-instructions/domain/value/mi-code.vo';
import { StandardLength } from '@manufacturing-instructions/domain/value/standard-length.vo';

import { RegisterMiComponentInput } from '../manufacturing-instruction-component.input';

export class RegisterManufacturingInstructionCommand {
  constructor(
    public readonly productId: Identity,
    public readonly miCode: MiCode,
    public readonly standardLength: StandardLength,
    public readonly components: readonly RegisterMiComponentInput[],
  ) {}
}
