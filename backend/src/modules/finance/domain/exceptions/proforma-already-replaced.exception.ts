import { DomainException } from '@framework/domain';

/** A second replacement of one old pro-forma (area 7b, design §5.4): it has one at a time. 409 `proforma-already-replaced`. */
export class ProformaAlreadyReplaced extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} is already replaced`);
  }
}
