import { DomainException } from '@framework/domain';

// Thrown by `SampleLength` when a weight per metre — of a sample weight, or
// rescaled to a corrected length — rounds to nothing at 2 decimals (issue
// #143). It knows no line: `BomComponentLine` turns it into the named
// `MaterialWeightTooSmall`, which is what reaches a client.
export class WeightRoundsToNothing extends DomainException {
  private constructor() {
    super('A weight per metre rounds to nothing at 2 decimals');
  }

  public static create(): WeightRoundsToNothing {
    return new WeightRoundsToNothing();
  }
}
