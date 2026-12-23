import { DomainException } from '@framework/domain';

/** A reopen of a pro-forma a replacement points at (area 7b, design §5.3): the deal would count twice. Remove the link first. 409 `proforma-replaced`. */
export class ProformaReplaced extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} is replaced by another`);
  }
}
