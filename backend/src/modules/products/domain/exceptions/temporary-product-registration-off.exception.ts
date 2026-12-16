import { DomainException } from '@framework/domain';

// Nobody registers a temporary product while the System Admin has that
// switched off (issue #152). A 409 `temporary-product-registration-disabled`
// without an extension.
export class TemporaryProductRegistrationOff extends DomainException {
  private constructor() {
    super('The registration of temporary products is switched off');
  }

  static create(): TemporaryProductRegistrationOff {
    return new TemporaryProductRegistrationOff();
  }
}
