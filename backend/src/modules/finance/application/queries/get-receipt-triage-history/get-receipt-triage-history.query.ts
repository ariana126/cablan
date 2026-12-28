/** The decisions made on one receipt, on the account of the customer with this detail code (receipt triage). */
export class GetReceiptTriageHistoryQuery {
  constructor(
    public readonly detailCode: string,
    public readonly receiptReference: string,
  ) {}
}
