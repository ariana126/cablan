import { DomainException } from '@framework/domain';

/** A return of the invoice is decided (design §5.6): its conversion or terms stand until that decision is undone. 409 `invoice-return-decided`. */
export class InvoiceReturnDecided extends DomainException {
  constructor(public readonly invoiceReference: string) {
    super(`A return of invoice ${invoiceReference} is decided`);
  }
}
