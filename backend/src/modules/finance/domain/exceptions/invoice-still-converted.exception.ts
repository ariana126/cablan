import { DomainException } from '@framework/domain';

/** The invoice’s active conversions and its unlinked part add up to more than the invoice (design §5.4): its terms would owe the same sale twice. 409 `invoice-still-converted`. */
export class InvoiceStillConverted extends DomainException {
  constructor(public readonly reference: string) {
    super(`Invoice ${reference} is still converted on a pro-forma`);
  }
}
