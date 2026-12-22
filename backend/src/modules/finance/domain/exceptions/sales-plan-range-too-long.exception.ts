import { DomainException } from '@framework/domain';

/** The sales plan's asked range holds more periods than one answer may (area 6, design §4.3). 400 `sales-plan-range-too-long`. */
export class SalesPlanRangeTooLong extends DomainException {
  constructor(
    public readonly from: string,
    public readonly to: string,
  ) {
    super(`The sales plan's range from ${from} to ${to} is too long`);
  }
}
