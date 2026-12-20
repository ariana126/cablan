import { DomainException } from '@framework/domain';

/** The move is not one the pro-forma's current status allows (design §5.1). 409 `proforma-move-not-allowed`. */
export class ProformaMoveNotAllowed extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `Pro-forma ${reference} does not allow this move in its current status`,
    );
  }
}
