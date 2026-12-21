import { DomainException } from '@framework/domain';

/** A conversion shrinking a forecast by more than it holds (design §5.3). 400 `conversion-forecast-below-zero`. */
export class ConversionForecastBelowZero extends DomainException {
  constructor(public readonly reference: string) {
    super(`A conversion on pro-forma ${reference} shrinks a forecast below 0`);
  }
}
