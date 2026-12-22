import { DomainException } from '@framework/domain';

/** The terms do not add up to exactly the invoice’s unlinked amount (design I5). 400 `invoice-terms-total-mismatch`. */
export class InvoiceTermsTotalMismatch extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `The terms of invoice ${reference} do not add up to its unlinked amount`,
    );
  }
}
