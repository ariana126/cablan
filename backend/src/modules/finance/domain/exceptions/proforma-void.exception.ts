import { DomainException } from '@framework/domain';

/** An add-on to a void pro-forma (area 7b, design §5.4). 409 `proforma-void`. */
export class ProformaVoid extends DomainException {
  constructor(public readonly reference: string) {
    super(`Pro-forma ${reference} is void and takes no add-on`);
  }
}
