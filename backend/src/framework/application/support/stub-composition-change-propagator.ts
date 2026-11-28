import {
  CompositionChange,
  CompositionChangePropagator,
} from '../dependents/composition-change-propagator';
import { RecordReference } from '../dependents/record-reference';

/**
 * A `CompositionChangePropagator` for unit specs: notes every composition
 * change it was handed, in order. Not wired into any module.
 */
export class StubCompositionChangePropagator extends CompositionChangePropagator {
  readonly propagated: {
    reference: RecordReference;
    change: CompositionChange;
  }[] = [];

  propagate(
    reference: RecordReference,
    change: CompositionChange,
  ): Promise<void> {
    this.propagated.push({ reference, change });
    return Promise.resolve();
  }
}
