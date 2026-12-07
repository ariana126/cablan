/**
 * The MI with this code — what `boms` registers a daily BOM and assigns an
 * order against. The code is a plain string (`boms` may not import `MiCode`),
 * normalised here; `EntityNotFound` with the code when no MI has it.
 */
export class GetManufacturingInstructionByMiCodeQuery {
  constructor(
    public readonly miCode: string,
    /**
     * Read the MI held `FOR SHARE` until the dispatching unit of work ends
     * — what pinning a daily BOM to its MI's current standard BOM, and
     * assigning an MI to an order, need (dispatched inside a unit of work
     * only).
     */
    public readonly forShare: boolean = false,
  ) {}
}
