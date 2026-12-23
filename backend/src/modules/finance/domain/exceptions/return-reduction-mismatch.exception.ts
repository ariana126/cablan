import { DomainException } from '@framework/domain';

/** The reductions do not add up to what the return must take off the invoice's obligations: all it can (design T4). 400 `return-reduction-mismatch`, naming `required`. */
export class ReturnReductionMismatch extends DomainException {
  constructor(
    public readonly partReference: string,
    /** In Rial: the smaller of the return and what the invoice still owes. */
    public readonly required: bigint,
  ) {
    super(
      `The reductions of return ${partReference} must add up to ${required}`,
    );
  }
}
