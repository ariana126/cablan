import { DomainException } from '@framework/domain';

/** An approval dated after the pro-forma's validity date: validity is extended by a new pro-forma in Nosa (design S9). 409 `proforma-expired`. */
export class ProformaExpired extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} had expired by the approval date`);
  }
}
