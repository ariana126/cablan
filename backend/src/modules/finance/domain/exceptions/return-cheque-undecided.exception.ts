import { DomainException } from '@framework/domain';

/** An obligation of the returned invoice is paid by a bounced cheque nobody has decided on (design §5.2): the return would turn its money into credit. 409 `return-cheque-undecided`. */
export class ReturnChequeUndecided extends DomainException {
  constructor(public readonly invoiceReference: string) {
    super(`A bounced cheque on invoice ${invoiceReference} is undecided`);
  }
}
