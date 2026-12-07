import { DomainException } from '@framework/domain';

// Thrown when an edit of a standard BOM names another MI than its own: a
// standard BOM weighs one MI's lines and never moves to another (ADR 0011).
// A 400 `standard-bom-manufacturing-instruction-immutable` — on a standard
// BOM a daily BOM is pinned to, the edit is refused earlier with the
// ordinary 409 `record-has-dependents`, the System Admin's too.
export class StandardBomManufacturingInstructionImmutable extends DomainException {
  private constructor(
    message: string,
    public readonly standardBomId: string,
    public readonly manufacturingInstructionId: string,
  ) {
    super(message);
  }

  public static of(
    standardBomId: string,
    manufacturingInstructionId: string,
  ): StandardBomManufacturingInstructionImmutable {
    return new StandardBomManufacturingInstructionImmutable(
      `Standard BOM ${standardBomId} cannot move to manufacturing instruction ${manufacturingInstructionId}`,
      standardBomId,
      manufacturingInstructionId,
    );
  }
}
