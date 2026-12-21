import { DomainException } from '@framework/domain';

/**
 * A conversion's firm obligations not adding up to the convertible amount
 * (`expected`, design §5.3). 400 `conversion-firm-total-mismatch`.
 */
export class ConversionFirmTotalMismatch extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly expected: bigint,
  ) {
    super(
      `The firm obligations converted on pro-forma ${reference} do not add up to ${expected}`,
    );
  }
}
