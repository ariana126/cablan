import { DomainException } from '@framework/domain';

/** A removal of a link the pro-forma does not have in force (area 7b). 404 `proforma-link-not-found`. */
export class ProformaLinkNotFound extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} has no link in force`);
  }
}
