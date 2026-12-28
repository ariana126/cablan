import { Identity } from '@framework/domain';

/**
 * Undoes an opening obligation recorded by mistake, with a reason, by the
 * signed-in System Admin — the route admits no one else.
 */
export class UndoOpeningObligationCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly openingObligationId: string,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
