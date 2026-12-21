/** The proposal for converting one invoice of a pro-forma (area 3). */
export class GetConversionProposalQuery {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
  ) {}
}
