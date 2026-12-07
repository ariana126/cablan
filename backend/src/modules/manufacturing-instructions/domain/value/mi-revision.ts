import { Identity } from '@framework/domain';

import { MiCode } from './mi-code.vo';
import { MiCompositionCorrection } from './mi-composition-correction';
import { RevisedComponentLine } from './revised-component-line.vo';
import { StandardLength } from './standard-length.vo';

/**
 * An edit of an MI as asked: its fields as the edit leaves them, and its
 * composition when sent — `null` when it was sent but could not be resolved
 * (one of its components or materials is not registered), which is told
 * apart from "not sent" because it still changes the composition.
 */
export interface MiRevisionRequest {
  readonly miCode: MiCode;
  readonly standardLength: StandardLength;
  readonly productId: Identity;
  readonly components?: readonly RevisedComponentLine[] | null;
}

/**
 * What an edit does to an MI's composition:
 *
 * - `unchanged` — none sent, or its own lines resent in order;
 * - `reorder` — its own lines in another order (issue #122);
 * - `correction` — additions and replacements, no removal, granted to the
 *   System Admin as a correction (issue #136);
 * - `replacement` — anything else: replaced wholesale.
 */
export type MiCompositionRevisionKind =
  | 'unchanged'
  | 'reorder'
  | 'correction'
  | 'replacement';

/**
 * An edit of an MI told apart by the MI itself
 * (`ManufacturingInstruction.classifyRevision()`): what decides whether it
 * passes the lock on an MI in use, and what `revise()` then applies.
 */
export class MiRevision {
  private constructor(
    private readonly _request: MiRevisionRequest,
    private readonly _kind: MiCompositionRevisionKind,
    private readonly _changesOnlyCorrectableFields: boolean,
    private readonly _reorderedComponentIds: readonly string[] | undefined,
    private readonly _correction: MiCompositionCorrection | null,
  ) {}

  static of(
    request: MiRevisionRequest,
    kind: MiCompositionRevisionKind,
    changesOnlyCorrectableFields: boolean,
    reorderedComponentIds?: readonly string[],
    correction: MiCompositionCorrection | null = null,
  ): MiRevision {
    return new MiRevision(
      request,
      kind,
      changesOnlyCorrectableFields,
      reorderedComponentIds,
      correction,
    );
  }

  public request(): MiRevisionRequest {
    return this._request;
  }

  public kind(): MiCompositionRevisionKind {
    return this._kind;
  }

  /**
   * Whether it keeps what an MI in use must keep — its MI code and product —
   * and changes its composition, if at all, by a reordering or a granted
   * correction: what `RecordDependencies.editRecordInUse()` asks.
   */
  public changesOnlyCorrectableFields(): boolean {
    return this._changesOnlyCorrectableFields;
  }

  /** A reordering's new order of component ids; `undefined` for any other kind. */
  public reorderedComponentIds(): readonly string[] | undefined {
    return this._reorderedComponentIds;
  }

  /** A correction's additions and replacements; `null` for any other kind. */
  public correction(): MiCompositionCorrection | null {
    return this._correction;
  }
}
