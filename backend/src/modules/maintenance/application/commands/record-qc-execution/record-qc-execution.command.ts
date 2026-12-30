import { Identity } from '@framework/domain';
import { QcResult } from '@maintenance/domain/value/qc-result';
import { QcTrackingNumber } from '@maintenance/domain/value/qc-tracking-number.vo';

// Always "done, now, by the signed-in user": `performedById` is the
// controller's `@CurrentUser()` and the time the clock's, never the body's.
// The tracking number and result are required; notes are optional, except
// that an issue needs them.
export class RecordQcExecutionCommand {
  constructor(
    public readonly equipmentId: Identity,
    public readonly activityId: Identity,
    public readonly performedById: Identity,
    public readonly trackingNumber: QcTrackingNumber,
    public readonly notes: string | undefined,
    public readonly result: QcResult,
  ) {}
}
