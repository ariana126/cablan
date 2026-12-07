import {
  RegisteredStandardBom,
  StandardBomPinPropagator,
} from '../dependents/standard-bom-pin-propagator';

/**
 * A `StandardBomPinPropagator` for unit specs: notes every registration it
 * was handed, in order. Not wired into any module.
 */
export class StubStandardBomPinPropagator extends StandardBomPinPropagator {
  readonly pinned: RegisteredStandardBom[] = [];

  pinWaitingDailyBoms(registered: RegisteredStandardBom): Promise<void> {
    this.pinned.push({ ...registered });
    return Promise.resolve();
  }
}
