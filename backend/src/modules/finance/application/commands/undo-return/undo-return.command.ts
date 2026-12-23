import { Identity } from '@framework/domain';

/** A return decision undone whole («برگشت تصمیم مرجوعی», area 7), with a reason, by the signed-in user. */
export class UndoReturnCommand {
  constructor(
    public readonly detailCode: string,
    public readonly expectedVersion: number,
    public readonly decisionId: string,
    /** The pro-forma's version the user saw; needed when the decision put goods back into forecast. */
    public readonly expectedProformaVersion: number | null,
    public readonly reason: string | null,
    public readonly actorId: Identity,
  ) {}
}
