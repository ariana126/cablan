import { DomainException } from '@framework/domain';

/** The pro-forma's record is no longer at the version the user saw: someone else changed it meanwhile. 409 `proforma-changed`. */
export class ProformaChanged extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} has changed since it was read`);
  }
}
