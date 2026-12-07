/**
 * A standard BOM just registered for an MI, as late pinning takes it.
 */
export interface RegisteredStandardBom {
  readonly manufacturingInstructionId: string;
  readonly standardBomId: string;
}

/**
 * The port through which the module holding daily BOMs pins the ones still
 * waiting for a standard BOM to the one just registered for their MI — late
 * pinning (manufacturing information, ADR 0011). The `CorrectionPropagator`'s
 * counterpart for a registration, for the same reason: the standard BOM
 * lives upstream of the daily BOMs that are compared against it, so its
 * owner cannot reach them without reversing the dependencies.
 *
 * A daily BOM registered while its MI had no standard BOM is pinned to the
 * **next** one registered for that MI, whatever its review status; a daily
 * BOM already pinned is never re-pinned. The implementation writes in the
 * registration's transaction, directly, never through an aggregate: no
 * domain event, no audit entry, nothing else of the daily BOM changes.
 * Unlike the other propagators there is exactly one, bound by the module
 * holding the daily BOMs.
 */
export abstract class StandardBomPinPropagator {
  abstract pinWaitingDailyBoms(
    registered: RegisteredStandardBom,
  ): Promise<void>;
}
