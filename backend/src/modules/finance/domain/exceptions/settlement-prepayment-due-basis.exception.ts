import { DomainException } from '@framework/domain';

/** A prepayment is due on a fixed date or some days after approval, never after a delivery or an invoice (design T7). 400 `settlement-prepayment-due-basis`. */
export class SettlementPrepaymentDueBasis extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `A prepayment of pro-forma ${reference} is due after a delivery or an invoice`,
    );
  }
}
