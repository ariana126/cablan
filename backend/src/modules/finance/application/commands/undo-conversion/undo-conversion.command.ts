import { Identity } from '@framework/domain';

/** An undo of one invoice's conversion on a pro-forma (area 3), by the signed-in user, with a reason. */
export class UndoConversionCommand {
  constructor(
    public readonly reference: string,
    public readonly invoiceReference: string,
    public readonly expectedVersion: number,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
