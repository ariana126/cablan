import { Identity } from '@framework/domain';

/** The standard weight of one `(component, material)` line of the MI. */
export interface StandardBomWeightInput {
  readonly componentId: string;
  readonly materialId: string;
  readonly weight: number;
}

export class RegisterStandardBomCommand {
  constructor(
    public readonly manufacturingInstructionId: Identity,
    // No default and not optional, deliberately: a request that omits
    // whether the standard BOM is active must be rejected rather than
    // silently defaulting, distinctly from one that sends `false` — the
    // DTO's `@IsBoolean()` with no `@IsOptional()`.
    public readonly active: boolean,
    public readonly description: string | undefined,
    public readonly weights: readonly StandardBomWeightInput[],
  ) {}
}
