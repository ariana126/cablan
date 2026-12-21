import { DomainException } from '@framework/domain';

/** A firm obligation of a conversion at 0 Rials or less (design §5.3). 400 `conversion-firm-amount-zero`. */
export class ConversionFirmAmountZero extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `A firm obligation converted on pro-forma ${reference} is not above 0`,
    );
  }
}
