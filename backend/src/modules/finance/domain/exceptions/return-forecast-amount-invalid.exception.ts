import { DomainException } from '@framework/domain';

/** The amount going back to forecast is not between 1 and the return's amount (design §5.3). 400 `return-forecast-amount-invalid`. */
export class ReturnForecastAmountInvalid extends DomainException {
  constructor(public readonly partReference: string) {
    super(
      `The forecast of return ${partReference} is not between 1 and its amount`,
    );
  }
}
