import { DomainException } from '@framework/domain';

/**
 * A conversion's shrinks not adding up to the fixed total (`expected`, the
 * smaller of the convertible amount and the active forecasts, design §5.3).
 * 400 `conversion-shrink-total-mismatch`.
 */
export class ConversionShrinkTotalMismatch extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly expected: bigint,
  ) {
    super(
      `The forecast shrinks of a conversion on pro-forma ${reference} do not add up to ${expected}`,
    );
  }
}
