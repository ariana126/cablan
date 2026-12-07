/**
 * One standard BOM's weighed composition — what `boms` compares a daily BOM
 * pinned to it against (its dashboard, preview and export). Keyed by the
 * standard BOM's id as a plain string; `EntityNotFound` when it is gone.
 */
export class GetStandardBomDetailQuery {
  constructor(public readonly standardBomId: string) {}
}
