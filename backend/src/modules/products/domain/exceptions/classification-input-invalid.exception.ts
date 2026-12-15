import { DomainException } from '@framework/domain';

// What was asked contradicts itself or the record it names, and the fault is
// one field's: a name for an automatically named product, an order that isn't
// the family's attributes. A 400 `validation-error` on `field`, the shape the
// validation pipe gives.
export class ClassificationInputInvalid extends DomainException {
  private constructor(
    public readonly field: string,
    reason: string,
  ) {
    super(reason);
  }

  static on(field: string, reason: string): ClassificationInputInvalid {
    return new ClassificationInputInvalid(field, reason);
  }
}
