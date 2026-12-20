import { DomainException } from '@framework/domain';

/** The pro-forma's status is no longer the one the user saw: someone else moved it meanwhile. 409 `proforma-status-changed`. */
export class ProformaStatusChanged extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} has moved since its status was read`);
  }
}
