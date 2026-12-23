import { DomainException } from '@framework/domain';

/** A link that would close a circle of links (area 7b, design §5.4). 409 `proforma-link-circular`. */
export class ProformaLinkCircular extends DomainException {
  constructor(public readonly reference: string) {
    super(`Linking pro-forma ${reference} would close a circle`);
  }
}
