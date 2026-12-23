import { DomainException } from '@framework/domain';

/** The sales data holds no such return part from the start date on, or holds it as another customer's. 404 `return-not-found`. */
export class ReturnNotFound extends DomainException {
  constructor(public readonly partReference: string) {
    super(`No return ${partReference} of this customer from the start date on`);
  }
}
