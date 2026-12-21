import { DomainException } from '@framework/domain';

/** One field of a conversion request that names rows outside the proposal. */
export interface InvalidConversionRow {
  readonly field: 'firm' | 'shrinks';
  readonly message: string;
}

/**
 * A conversion request whose firm rows are not exactly the proposal's term
 * positions, once each, or whose shrinks name an obligation that is not an
 * active forecast, or one twice — a malformed body the validation pipe
 * cannot see. 400 `validation-error`, as the contract says.
 */
export class ConversionRowsInvalid extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly errors: readonly InvalidConversionRow[],
  ) {
    super(
      `A conversion request on pro-forma ${reference} names rows outside the proposal: ${errors.map((error) => error.message).join('; ')}`,
    );
  }
}
