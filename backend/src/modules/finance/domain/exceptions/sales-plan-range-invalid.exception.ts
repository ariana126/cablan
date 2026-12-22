import { DomainException } from '@framework/domain';

/** The sales plan's asked range ends before it starts (area 6, design §4.3). 400 `sales-plan-range-invalid`. */
export class SalesPlanRangeInvalid extends DomainException {
  constructor(
    public readonly from: string,
    public readonly to: string,
  ) {
    super(`The sales plan's range ends (${to}) before it starts (${from})`);
  }
}
