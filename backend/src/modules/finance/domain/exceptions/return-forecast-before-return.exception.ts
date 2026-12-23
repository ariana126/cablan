import { DomainException } from '@framework/domain';

/** The forecast is dated before the return itself (design §5.3). 400 `return-forecast-before-return`. */
export class ReturnForecastBeforeReturn extends DomainException {
  constructor(public readonly partReference: string) {
    super(`The forecast of return ${partReference} is dated before it`);
  }
}
