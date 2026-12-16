import { TemporaryProductName } from '@products/domain/value/temporary-product-name.vo';

/** Its full name is all a person gives; its code and place are the system's. */
export class RegisterTemporaryProductCommand {
  constructor(public readonly name: TemporaryProductName) {}
}
