/** Every standard BOM — of one MI when `manufacturingInstructionId` is given. */
export class ListStandardBomsQuery {
  constructor(public readonly manufacturingInstructionId?: string) {}
}
