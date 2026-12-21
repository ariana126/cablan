import { DomainException } from '@framework/domain';

/** A conversion or its undo on a pro-forma that is not approved (design §5.1, §5.4). 409 `proforma-not-approved`. */
export class ProformaNotApproved extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} is not approved`);
  }
}
