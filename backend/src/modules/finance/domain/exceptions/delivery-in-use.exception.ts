import { DomainException } from '@framework/domain';

/**
 * A delivery the terms name cannot be removed from the schedule (design
 * §5.2); `termTitles` are the titles of the terms naming it, in their order.
 * 409 `delivery-in-use`.
 */
export class DeliveryInUse extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly deliveryNumber: number,
    public readonly termTitles: readonly string[],
  ) {
    super(
      `Delivery ${deliveryNumber} of pro-forma ${reference} is used by ${termTitles.join(', ')}`,
    );
  }
}
