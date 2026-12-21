import { DomainException } from '@framework/domain';

/** Terms and deliveries of a void or closed pro-forma do not change until it is reopened (design §5.3). 409 `settlement-not-editable`. */
export class SettlementNotEditable extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `The settlement of pro-forma ${reference} cannot change while it is void or closed`,
    );
  }
}
