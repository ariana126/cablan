import { DomainException } from '@framework/domain';

/** A link on a pro-forma that is void or closed, or has no detail code (area 7b, design §5.4). 409 `proforma-not-linkable`. */
export class ProformaNotLinkable extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} can hold no link`);
  }
}
