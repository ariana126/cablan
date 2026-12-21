import { DomainException } from '@framework/domain';

/** A delivery- or invoice-based term names a delivery the schedule does not have. 400 `settlement-delivery-not-found`. */
export class SettlementDeliveryNotFound extends DomainException {
  constructor(
    public readonly reference: string,
    public readonly deliveryNumber: number,
  ) {
    super(
      `A term of pro-forma ${reference} names delivery ${deliveryNumber}, which its schedule does not have`,
    );
  }
}
