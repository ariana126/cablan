import { DomainException } from '@framework/domain';

/** A delivery dated before the pro-forma's own date (design §5.2). 400 `delivery-date-before-proforma`. */
export class DeliveryDateBeforeProforma extends DomainException {
  constructor(public readonly reference: string) {
    super(`A delivery of pro-forma ${reference} is dated before the pro-forma`);
  }
}
