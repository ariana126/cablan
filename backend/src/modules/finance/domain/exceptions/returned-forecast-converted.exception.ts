import { DomainException } from '@framework/domain';

/** An active conversion has shrunk the forecast the return decision put back (design §5.4): undo that conversion first. 409 `returned-forecast-converted`. */
export class ReturnedForecastConverted extends DomainException {
  constructor(public readonly decisionId: string) {
    super(`The forecast of return decision ${decisionId} was converted`);
  }
}
