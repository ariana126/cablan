import { DomainException } from '@framework/domain';

/** A close would release a prepayment of a pro-forma with no detail code (area 7b, design §5.2): there is no account to record it on. 409 `proforma-without-detail-code`. */
export class ProformaWithoutDetailCode extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `Pro-forma ${reference} has no detail code to release its prepayment on`,
    );
  }
}
