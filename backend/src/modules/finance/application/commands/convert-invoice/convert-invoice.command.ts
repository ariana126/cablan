import { ConversionRequest } from '@finance/domain/value/conversion-proposal';
import { Identity } from '@framework/domain';

/**
 * A conversion of one invoice into firm obligations on a pro-forma (area 3),
 * by the signed-in user: the version and the invoice's amount the proposal
 * was made from, the reason (`null` when none was given) and the rows.
 */
export class ConvertInvoiceCommand {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
    public readonly expectedVersion: number,
    public readonly expectedInvoiceAmount: bigint,
    public readonly reason: string | null,
    public readonly request: ConversionRequest,
    public readonly actorId: Identity,
  ) {}
}
