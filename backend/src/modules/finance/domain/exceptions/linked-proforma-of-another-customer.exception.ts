import { DomainException } from '@framework/domain';

/** The pro-forma a link is to point at is another customer’s (area 7b, design §5.4). 409 `linked-proforma-of-another-customer`. */
export class LinkedProformaOfAnotherCustomer extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference}, to be linked, is another customer’s`);
  }
}
