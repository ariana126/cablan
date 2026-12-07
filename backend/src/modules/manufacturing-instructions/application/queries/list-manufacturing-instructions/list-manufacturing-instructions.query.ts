/** Every MI — of one product when `productId` is given — sorted by MI code. */
export class ListManufacturingInstructionsQuery {
  constructor(public readonly productId?: string) {}
}
