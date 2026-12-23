import { DomainException } from '@framework/domain';

/** A void or close would give back as credit the money of a cheque whose bounce is in force (area 7b, design §5.1), awaiting collection or not: return it to unpaid first. 409 `proforma-cheque-bounced`. */
export class ProformaChequeBounced extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `A bounced cheque pays what ending pro-forma ${reference} would free`,
    );
  }
}
