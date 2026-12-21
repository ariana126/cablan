import { DomainException } from '@framework/domain';

/** An obligation of the pro-forma has an active settlement from another customer account (design §5.6): it is never settled from two. 400 `proforma-settled-from-another-account`. */
export class ProformaSettledFromAnotherAccount extends DomainException {
  constructor(public readonly proformaReference: string) {
    super(
      `Pro-forma ${proformaReference} has settlements from another customer account`,
    );
  }
}
