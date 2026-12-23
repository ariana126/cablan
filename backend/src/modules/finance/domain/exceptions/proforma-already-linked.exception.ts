import { DomainException } from '@framework/domain';

/** A second link on a pro-forma whose own is in force (area 7b, design §5.4): one at a time. 409 `proforma-already-linked`. */
export class ProformaAlreadyLinked extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} already has a link`);
  }
}
