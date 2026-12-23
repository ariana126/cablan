import { DomainException } from '@framework/domain';

/** The pro-forma a link is to point at is not in the sales data, from the start date on (area 7b). 404 `linked-proforma-not-found`. */
export class LinkedProformaNotFound extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference}, to be linked, was not found`);
  }
}
