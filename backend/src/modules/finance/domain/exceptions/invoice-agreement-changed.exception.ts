import { DomainException } from '@framework/domain';

/** The invoice’s agreement is no longer at the version the user saw: someone else changed it meanwhile, or won the race to it. 409 `invoice-agreement-changed`. */
export class InvoiceAgreementChanged extends DomainException {
  constructor(public readonly reference: string) {
    super(
      `The terms of invoice ${reference} have changed since they were read`,
    );
  }
}
