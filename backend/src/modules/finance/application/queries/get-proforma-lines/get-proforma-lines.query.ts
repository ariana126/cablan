/** One pro-forma's line items, by the sales data's reference. */
export class GetProformaLinesQuery {
  constructor(public readonly reference: string) {}
}
